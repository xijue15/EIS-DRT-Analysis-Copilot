import os
import io
import sys
import types
import importlib.util
import time
import numpy as np
import pandas as pd
from flask import Flask, request, jsonify, send_file, Response
from scipy.optimize import curve_fit
from scipy.integrate import quad
from flask_cors import CORS
from openai import OpenAI
from werkzeug.utils import secure_filename
import datetime
import uuid
import threading
import math


def _load_pydrt_runs():
    """
    Load pyDRTtools.runs without importing pyDRTtools.__init__ (which imports GUI/PyQt).
    """
    try:
        from pyDRTtools.runs import EIS_object, simple_run

        return EIS_object, simple_run, None
    except Exception as direct_err:
        runs_path = None
        for p in sys.path:
            candidate = os.path.join(p, "pyDRTtools", "runs.py")
            if os.path.isfile(candidate):
                runs_path = candidate
                break

        if not runs_path:
            return None, None, f"Cannot find pyDRTtools/runs.py: {direct_err}"

        try:
            pkg_name = "pyDRTtools"
            if pkg_name not in sys.modules:
                pkg = types.ModuleType(pkg_name)
                pkg.__path__ = [os.path.dirname(runs_path)]
                sys.modules[pkg_name] = pkg

            spec = importlib.util.spec_from_file_location("pyDRTtools.runs", runs_path)
            if spec is None or spec.loader is None:
                raise ImportError(f"Cannot load spec from {runs_path}")

            module = importlib.util.module_from_spec(spec)
            sys.modules["pyDRTtools.runs"] = module
            spec.loader.exec_module(module)

            return module.EIS_object, module.simple_run, None
        except Exception as fallback_err:
            return None, None, f"Fallback import failed: {fallback_err}; direct import error: {direct_err}"


EIS_object, simple_run, PYDRT_IMPORT_ERROR = _load_pydrt_runs()

app = Flask(__name__)
# 限制CORS到已知前端来源
ALLOWED_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:8080").split(",")
CORS(app, origins=[o.strip() for o in ALLOWED_ORIGINS])

# 用于存储每个用户的数据，key为user_id（带TTL过期机制）
data_store = {}
data_store_lock = threading.Lock()
MAX_STORED_USERS = 200
USER_TTL_SECONDS = 3600  # 1小时过期


def _evict_expired():
    """清理过期和超限的用户数据"""
    now = time.time()
    expired = [uid for uid, d in data_store.items() if now - d.get("_ts", 0) > USER_TTL_SECONDS]
    for uid in expired:
        data_store.pop(uid, None)
    # 如果仍超限，删除最旧的
    while len(data_store) > MAX_STORED_USERS:
        oldest = min(data_store, key=lambda k: data_store[k].get("_ts", 0))
        data_store.pop(oldest, None)


def _touch_user(user_id):
    """更新用户数据时间戳"""
    if user_id in data_store:
        data_store[user_id]["_ts"] = time.time()


# LLM配置
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "")
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_MODEL = os.getenv("LLM_MODEL", "")

# 初始化OpenAI客户端（带错误处理）
if LLM_BASE_URL and LLM_API_KEY:
    try:
        llm_client = OpenAI(base_url=LLM_BASE_URL, api_key=LLM_API_KEY)
        print(
            f"[INFO] LLM client initialized successfully. Base URL: {LLM_BASE_URL}, Model: {LLM_MODEL}"
        )
    except Exception as e:
        print(f"[ERROR] Failed to initialize LLM client: {e}")
        llm_client = None
else:
    print("[WARNING] LLM client disabled. Please set LLM_BASE_URL and LLM_API_KEY.")
    llm_client = None


def sse_format(content: str) -> str:
    """格式化SSE流式响应数据，转义换行和回车"""
    if not content:
        return ""
    escaped = content.replace('\r\n', '\\n').replace('\r', '\\n').replace('\n', '\\n')
    return f"data: {escaped}\n\n"


# 多峰高斯函数
def multi_peak_function(x, *params):
    num_peaks = len(params) // 3
    y = np.zeros_like(x)
    for i in range(num_peaks):
        height, center, width = params[3 * i : 3 * i + 3]
        y += height * np.exp(-((x - center) ** 2) / (2 * width**2))
    return y


def fit_and_calculate_areas(x_data, y_data, num_peaks, peak_centers):
    initial_guess = []
    x_range = np.max(x_data) - np.min(x_data)
    if x_range == 0:
        x_range = 1.0  # 防止单点数据导致宽度为0
    for center in peak_centers:
        index = np.argmin(np.abs(x_data - center))
        height = y_data[index]
        width = x_range / 20
        initial_guess.extend([height, center, max(width, 1e-6)])
    lower_bounds = []
    upper_bounds = []
    for i in range(len(peak_centers)):
        center = peak_centers[i]
        # 使用绝对偏移而非比例偏移，避免center≈0时边界坍缩
        center_margin = max(0.2 * abs(center), 0.1)
        lower_bounds.extend([0, center - center_margin, 1e-6])
        upper_bounds.extend([np.inf, center + center_margin, x_range])
    try:
        popt, _ = curve_fit(
            multi_peak_function,
            x_data,
            y_data,
            p0=initial_guess,
            bounds=(lower_bounds, upper_bounds),
            maxfev=10000,
        )
    except (RuntimeError, ValueError) as e:
        raise ValueError(f"峰拟合未收敛，请调整峰位或正则化参数: {e}")
    areas = []
    for i in range(num_peaks):
        height, center, width = popt[3 * i : 3 * i + 3]

        def single_peak(x, h=height, c=center, w=width):
            return h * np.exp(-((x - c) ** 2) / (2 * w**2))

        area, _ = quad(single_peak, -np.inf, np.inf)
        area_v2 = height * width * np.sqrt(2 * np.pi)
        # 避免除零
        if area_v2 > 1e-12 and abs(area - area_v2) / area_v2 > 1e-6:
            print("警告，数值积分可能不准确，采用解析解")
            areas.append(math.log(10) * area_v2)
        else:
            areas.append(math.log(10) * area if area_v2 > 1e-12 else 0.0)
    return popt, areas


def log_user_action(action, detail=""):
    try:
        log_path = os.path.join(os.path.dirname(__file__), "user_log.txt")
        with open(log_path, "a", encoding="utf-8") as f:
            f.write(f"{datetime.datetime.now().isoformat()} | {action} | {detail}\n")
    except OSError:
        print(f"[WARNING] Failed to write log: {action} | {detail}")


class DummyEIS:
    """轻量EIS对象，实现pyDRTtools EIS_object可能需要的属性接口"""
    def get_Z(self):
        return self.Z_exp


def _validate_freq(freq):
    """校验频率数组：必须全为正数且为有限值"""
    if np.any(~np.isfinite(freq)):
        raise ValueError("频率数据包含 NaN 或 Inf，请检查输入")
    if np.any(freq <= 0):
        raise ValueError("频率数据包含零或负值，频率必须全部为正数")


def _build_eis_obj(freq, Z_prime, Z_double_prime, imag_sign):
    """构建DummyEIS对象，统一处理数据校验和tau计算"""
    _validate_freq(freq)
    tau = 1.0 / freq
    tau_fine = np.logspace(
        np.log10(tau.min()) - 0.5,
        np.log10(tau.max()) + 0.5,
        10 * freq.shape[0],
    )
    eis = DummyEIS()
    eis.freq = freq
    eis.Z_prime = Z_prime
    eis.Z_double_prime = Z_double_prime
    eis.Z_exp = Z_prime + Z_double_prime * 1j
    eis.tau = tau
    eis.tau_fine = tau_fine
    eis.method = "GCV"
    return eis


@app.route("/upload_data", methods=["POST"])
def upload_data():
    user_id = request.form.get("user_id")
    if not user_id:
        user_id = str(uuid.uuid4())
    imag_sign = int(request.form.get("imag_sign", "1"))
    if imag_sign not in (-1, 1):
        return jsonify({"error": "imag_sign must be 1 or -1"}), 400
    # 支持表格粘贴导入
    if "table_data" in request.form:
        table_data = request.form["table_data"]
        lines = [l.strip() for l in table_data.splitlines() if l.strip()]
        arr = []
        for line in lines:
            parts = [p for p in line.replace(",", " ").replace("\t", " ").split() if p]
            if len(parts) < 3:
                continue
            try:
                vals = [float(parts[0]), float(parts[1]), float(parts[2])]
            except ValueError:
                continue
            if not all(math.isfinite(v) for v in vals):
                continue
            arr.append(vals)
        if len(arr) == 0:
            return jsonify({"error": "表格数据格式错误，需三列数值"}), 400
        arr = np.array(arr)
        freq = arr[:, 0]
        Z_prime = arr[:, 1]
        z_double_prime_base = arr[:, 2]
        Z_double_prime = z_double_prime_base * imag_sign

        try:
            eis = _build_eis_obj(freq, Z_prime, Z_double_prime, imag_sign)
        except ValueError as e:
            return jsonify({"error": str(e)}), 400

        with data_store_lock:
            _evict_expired()
            data_store[user_id] = {
                "_ts": time.time(),
                "eis": eis,
                "freq": freq,
                "Z_prime": Z_prime,
                "Z_double_prime_base": z_double_prime_base,
                "imag_sign": imag_sign,
            }
        log_user_action("upload_data_table", f"user_id={user_id}")
        return jsonify(
            {
                "Z_prime": eis.Z_prime.tolist(),
                "Z_double_prime": eis.Z_double_prime.tolist(),
                "tau": eis.tau.tolist(),
                "user_id": user_id,
                "imag_sign": imag_sign,
            }
        )
    # 文件上传方式
    file = request.files.get("file")
    if not file:
        return jsonify({"error": "未检测到文件或表格数据"}), 400
    if EIS_object is None:
        return jsonify({"error": f"pyDRTtools unavailable: {PYDRT_IMPORT_ERROR}"}), 500
    filename = secure_filename(file.filename)
    if not filename:
        return jsonify({"error": "文件名无效"}), 400
    file_path = os.path.join("uploads", filename)
    os.makedirs("uploads", exist_ok=True)
    file.save(file_path)
    eis = EIS_object.from_file(file_path)
    z_double_prime_base = eis.Z_double_prime
    Z_double_prime = z_double_prime_base * imag_sign
    freq = eis.freq
    Z_prime = eis.Z_prime
    min_len = min(len(freq), len(Z_prime), len(Z_double_prime))
    if min_len == 0:
        return jsonify({"error": "文件中未解析到有效数据"}), 400
    freq = freq[:min_len]
    Z_prime = Z_prime[:min_len]
    Z_double_prime = Z_double_prime[:min_len]

    try:
        eis_obj = _build_eis_obj(freq, Z_prime, Z_double_prime, imag_sign)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    with data_store_lock:
        _evict_expired()
        data_store[user_id] = {
            "_ts": time.time(),
            "eis": eis_obj,
            "freq": freq,
            "Z_prime": Z_prime,
            "Z_double_prime_base": z_double_prime_base[:min_len],
            "imag_sign": imag_sign,
        }
    log_user_action("upload_data", f"filename={filename}, user_id={user_id}")
    return jsonify(
        {
            "Z_prime": eis_obj.Z_prime.tolist(),
            "Z_double_prime": eis_obj.Z_double_prime.tolist(),
            "tau": eis_obj.tau.tolist(),
            "user_id": user_id,
            "imag_sign": imag_sign,
        }
    )


@app.route("/drt_run", methods=["POST"])
def drt_run():
    payload = request.json or {}
    user_id = payload.get("user_id")
    reg_param = float(payload.get("reg_param", 1e-7))
    with data_store_lock:
        user_data = data_store.get(user_id)
    if not user_data or "eis" not in user_data:
        return jsonify({"error": "No data"}), 400
    _touch_user(user_id)
    imag_sign = int(payload.get("imag_sign", user_data.get("imag_sign", 1)))
    if imag_sign not in (-1, 1):
        return jsonify({"error": "imag_sign must be 1 or -1"}), 400
    if simple_run is None:
        return jsonify({"error": f"pyDRTtools unavailable: {PYDRT_IMPORT_ERROR}"}), 500
    eis = user_data["eis"]
    z_double_prime_base = user_data.get("Z_double_prime_base")
    if z_double_prime_base is not None:
        eis.Z_double_prime = np.array(z_double_prime_base) * imag_sign
        eis.Z_exp = eis.Z_prime + eis.Z_double_prime * 1j
        user_data["imag_sign"] = imag_sign
    eis = simple_run(
        eis,
        "Gaussian",
        "Combined Re-Im Data",
        2,
        "1st order",
        "GCV",
        reg_param,
        "FWHM Coefficient",
        0.5,
    )
    with data_store_lock:
        data_store[user_id]["eis"] = eis
    tau = getattr(eis, "out_tau_vec", None)
    gamma = getattr(eis, "gamma", None)
    if tau is None or gamma is None:
        return jsonify({"error": "No DRT data"}), 400
    log_user_action(
        "drt_run", f"reg_param={reg_param}, imag_sign={imag_sign}, user_id={user_id}"
    )
    return jsonify({"tau": tau.tolist(), "gamma": gamma.tolist()})


@app.route("/fit_peaks", methods=["POST"])
def fit_peaks():
    payload = request.json or {}
    user_id = payload.get("user_id")
    peak_positions = payload.get("peak_positions", [])
    reg_param = float(payload.get("reg_param", 1e-7))
    if not peak_positions:
        return jsonify({"error": "请提供峰位置"}), 400
    with data_store_lock:
        user_data = data_store.get(user_id)
    if not user_data or "eis" not in user_data:
        return jsonify({"error": "No data"}), 400
    _touch_user(user_id)
    eis = user_data["eis"]
    tau = getattr(eis, "out_tau_vec", None)
    gamma = getattr(eis, "gamma", None)
    if tau is None or gamma is None:
        return jsonify({"error": "No DRT data"}), 400
    x = np.log10(tau)
    y = gamma
    try:
        popt, areas = fit_and_calculate_areas(x, y, len(peak_positions), peak_positions)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    # 计算R2
    y_fit = multi_peak_function(x, *popt)
    ss_res = np.sum((y - y_fit) ** 2)
    ss_tot = np.sum((y - np.mean(y)) ** 2)
    r2 = 1 - ss_res / ss_tot if ss_tot > 0 else None
    # 持久化峰位置，确保 /export_peaks 可用
    with data_store_lock:
        if user_id in data_store:
            data_store[user_id]["last_peak_positions"] = peak_positions
    log_user_action(
        "fit_peaks",
        f"peak_positions={peak_positions}, reg_param={reg_param}, user_id={user_id}, r2={r2}",
    )
    return jsonify(
        {
            "fit_params": popt.tolist(),
            "areas": areas,
            "peak_positions": peak_positions,
            "r2": r2,
        }
    )


@app.route("/export_drt", methods=["POST", "GET"])
def export_drt():
    if request.method == "POST":
        user_id = (request.json or {}).get("user_id")
    else:
        user_id = request.args.get("user_id")

    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400

    with data_store_lock:
        user_data = data_store.get(user_id)
    if not user_data or "eis" not in user_data:
        return jsonify({"error": "No DRT data"}), 400
    eis = user_data["eis"]
    if not hasattr(eis, "out_tau_vec") or not hasattr(eis, "gamma"):
        return jsonify({"error": "No DRT data"}), 400
    df = pd.DataFrame({"tau": eis.out_tau_vec, "gamma": eis.gamma})
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    buf.seek(0)
    log_user_action("export_drt", f"user_id={user_id}")
    return send_file(
        io.BytesIO(buf.getvalue().encode()),
        mimetype="text/csv",
        as_attachment=True,
        download_name="drt_result.csv",
    )


@app.route("/export_peaks", methods=["POST", "GET"])
def export_peaks():
    payload = request.json if request.method == "POST" else request.args
    payload = payload or {}

    areas = payload.get("areas", [])
    user_id = payload.get("user_id")
    peak_positions = payload.get("peak_positions", [])

    if isinstance(areas, str):
        areas = [float(x.strip()) for x in areas.split(",") if x.strip()]
    if isinstance(peak_positions, str):
        peak_positions = [float(x.strip()) for x in peak_positions.split(",") if x.strip()]

    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    # 若前端未传递峰位置，则尝试从data_store中获取
    if not peak_positions:
        with data_store_lock:
            user_data = data_store.get(user_id)
        if user_data and "last_peak_positions" in user_data:
            peak_positions = user_data["last_peak_positions"]
        else:
            peak_positions = [None] * len(areas)
    df = pd.DataFrame(
        {
            "Peak": [f"Peak {i + 1}" for i in range(len(areas))],
            "Position": peak_positions,
            "Area": areas,
        }
    )
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    buf.seek(0)
    log_user_action(
        "export_peaks", f"areas={areas}, user_id={user_id}, positions={peak_positions}"
    )
    return send_file(
        io.BytesIO(buf.getvalue().encode()),
        mimetype="text/csv",
        as_attachment=True,
        download_name="peak_areas.csv",
    )


@app.route("/save_charts", methods=["POST"])
def save_charts():
    """保存图表base64数据，供后续AI分析使用"""
    data = request.json or {}
    user_id = data.get("user_id")
    
    # 验证参数
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    
    # 获取图表数据
    eis_chart = data.get("eis_chart")  # EIS图 (Nyquist图或Bode图)
    drt_chart = data.get("drt_chart")  # DRT谱图
    peaks_chart = data.get("peaks_chart")  # 分峰拟合图
    
    with data_store_lock:
        user_data = data_store.get(user_id)
        if not user_data:
            return jsonify({"error": "No data found"}), 400
        
        # 保存图表数据
        user_data["charts"] = {
            "eis_chart": eis_chart,
            "drt_chart": drt_chart,
            "peaks_chart": peaks_chart,
        }
    
    log_user_action("save_charts", f"user_id={user_id}, eis={bool(eis_chart)}, drt={bool(drt_chart)}, peaks={bool(peaks_chart)}")
    return jsonify({
        "status": "saved",
        "message": "图表数据已保存",
        "charts_count": sum([bool(eis_chart), bool(drt_chart), bool(peaks_chart)])
    })


@app.route("/ai_analyze", methods=["POST"])
def ai_analyze():
    """LLM智能分析端点 - 流式响应"""
    data = request.json or {}
    user_id = data.get("user_id")
    questions = data.get("questions", [])
    answers = data.get("answers", [])
    analysis_context = data.get("analysis_context", {})
    
    # 也可以从前端直接接收图表数据（覆盖已保存的）
    eis_chart = data.get("eis_chart")
    drt_chart = data.get("drt_chart")
    peaks_chart = data.get("peaks_chart")

    # 验证参数
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    
    # 检查LLM客户端是否初始化成功
    if llm_client is None:
        return jsonify({"error": "LLM client not initialized. Please check LLM configuration."}), 500

    # 获取用户数据
    with data_store_lock:
        user_data = data_store.get(user_id)

    if not user_data or "eis" not in user_data:
        return jsonify({"error": "No data found"}), 400

    eis = user_data["eis"]

    # 提取DRT数据
    tau = getattr(eis, "out_tau_vec", None)
    gamma = getattr(eis, "gamma", None)

    # 获取分峰数据（从请求中或存储中）
    peak_data = user_data.get("last_peak_data", {})
    
    # 获取图表数据（仅用于后续返回给前端嵌入报告，不传给LLM）
    saved_charts = user_data.get("charts", {})
    eis_chart = eis_chart or saved_charts.get("eis_chart")
    drt_chart = drt_chart or saved_charts.get("drt_chart")
    peaks_chart = peaks_chart or saved_charts.get("peaks_chart")
    
    # 将图表数据存入user_data供后续前端获取（复制一份以确保可用）
    with data_store_lock:
        if user_id in data_store:
            # 合并已有数据和新的数据
            existing = data_store[user_id].get("charts_for_report", {})
            data_store[user_id]["charts_for_report"] = {
                "eis_chart": eis_chart or existing.get("eis_chart"),
                "drt_chart": drt_chart or existing.get("drt_chart"),
                "peaks_chart": peaks_chart or existing.get("peaks_chart"),
            }
            print(f"[INFO] Charts saved for report: eis={bool(eis_chart)}, drt={bool(drt_chart)}")

    # 构建用户信息字符串（兼容旧版问答与新版结构化上下文）
    user_info = ""
    if isinstance(analysis_context, dict) and analysis_context:
        context_lines = []
        cell_type = analysis_context.get("cell_type")
        soc = analysis_context.get("soc")
        temperature = analysis_context.get("temperature")
        state = analysis_context.get("state")
        cycle_stage = analysis_context.get("cycle_stage")
        ac_amplitude = analysis_context.get("ac_amplitude")
        dc_bias = analysis_context.get("dc_bias")
        notes = analysis_context.get("notes")

        context_lines.append(f"- 电芯体系: {cell_type or '未提供'}")
        context_lines.append(f"- SOC区间: {soc or '未提供'}")
        context_lines.append(f"- 温度条件: {temperature or '未提供'}")
        context_lines.append(f"- 测试状态(充/放/静置): {state or '未提供'}")
        context_lines.append(f"- 循环阶段: {cycle_stage or '未提供'}")
        context_lines.append(f"- 交流扰动幅值: {ac_amplitude or '未提供'}")
        context_lines.append(f"- 直流偏置: {dc_bias or '未提供'}")
        context_lines.append(f"- 备注: {notes or '无'}")
        user_info = "\n".join(context_lines)
    else:
        for q, a in zip(questions, answers):
            user_info += f"**Q: {q}**\n\nA: {a}\n\n"

    # 构建DRT数据摘要
    drt_summary = ""
    if tau is not None and gamma is not None:
        drt_summary = f"- DRT数据点数: {len(tau)}\n"
        drt_summary += f"- Tau范围: {tau.min():.2e} - {tau.max():.2e} s\n"
        drt_summary += f"- Gamma范围: {gamma.min():.4f} - {gamma.max():.4f}\n"

    # 构建分峰数据摘要
    peak_summary = ""
    if peak_data:
        positions = peak_data.get("positions", [])
        areas = peak_data.get("areas", [])
        peak_summary = f"- 分峰数量: {len(positions)}\n"
        for i, (pos, area) in enumerate(zip(positions, areas)):
            peak_summary += f"- 峰{i + 1}: 位置={pos:.4f}, 面积={area:.4f}\n"

    # 构建系统提示词（强调机理可靠性、证据链与不确定性管理）
    system_prompt = """你是一位资深电化学与EIS/DRT分析专家。你必须基于给定数据进行机理分析，严格区分“数据支持的结论”和“推测”。

【核心原则】
1. 先证据后结论：每个关键结论都要先给出对应数据依据（峰位、峰面积、Tau范围、Gamma变化）。
2. 不臆测：缺少关键工况（如SOC/温度/充放电状态）时，必须明确写“信息不足”，并给出保守解释。
3. 机理映射要可审查：将每个峰的时间常数区间、相对面积、可能过程与置信度写清楚。
4. 避免过度归因：不得仅凭单次DRT结果断言SEI增长、锂析出等高风险机理；需要标注前提条件。
5. 先解释限制再给建议：给出当前分析边界与后续验证实验建议（如多SOC、多温度、倍率、循环前后对比）。

【峰机理识别的通用参考（仅作候选，不可强行套用）】
- 高频区（较小tau）常见于欧姆/接触与部分膜过程；
- 中频区常见于电荷转移相关过程；
- 低频区（较大tau）常见于扩散/传质相关过程；
- 具体归属必须结合材料体系、SOC、温度与测试状态综合判断。

【输出格式 - 必须严格遵守】
1. 使用中文Markdown，标题使用 ## 与 ###。
2. 段落间空一行。
3. 必须包含“证据-结论对照表”（表格）。
4. 必须包含“不确定性与边界条件”小节。
5. 不嵌入图片（图由系统附加）。
6. 报告末尾必须保留以下声明原文：
**免责声明：本AI分析仅供参考，具体分析结论请结合专业判断和实验验证。**

【报告结构】
## 1. 已知测试条件与信息完整性
## 2. DRT谱图与分峰定量特征
## 3. 峰机理识别（含置信度）
## 4. 证据-结论对照表
## 5. 不确定性与边界条件
## 6. 结论与后续验证建议
## 7. 免责声明"""

    # 构建用户提示词（不包含图表，只包含数值数据）
    user_prompt = f"""## 电芯基本信息

{user_info}

---

## DRT解析结果

{drt_summary}

---

## 分峰拟合结果

{peak_summary}

---

请根据以上信息生成完整的电化学机理分析报告。
要求：
1. 对每个峰分别给出“可能机理候选 + 证据 + 置信度（高/中/低）”。
2. 对信息缺失项明确写出其对结论可靠性的影响。
3. 如果某信息对当前结论影响有限，请直接说明“当前阶段非关键输入，无需强制补充”。
4. 给出最小化补充测试建议（优先列出最能提升结论可靠性的1-3项）。

注意：相关图表（EIS阻抗谱图、DRT分布图、分峰拟合结果图）将由系统在报告末尾自动附加。"""

    def generate():
        """生成SSE流式响应（带keepalive心跳）"""
        try:
            print(f"[INFO] Starting AI analysis for user_id={user_id}")
            print(f"[INFO] LLM Model: {LLM_MODEL}")

            if llm_client is None:
                error_msg = "LLM客户端未初始化，请检查服务配置"
                print(f"[ERROR] {error_msg}")
                yield sse_format(f"## 错误\n\n{error_msg}\n")
                yield sse_format("[DONE]")
                return

            try:
                request_params = {
                    "model": LLM_MODEL,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    "stream": True,
                    "temperature": 0.3,
                    "max_tokens": 65536,
                }

                try:
                    response = llm_client.chat.completions.create(
                        **request_params,
                        extra_body={"chat_template_kwargs": {"enable_thinking": False}},
                        timeout=120,
                    )
                except Exception as e1:
                    print(f"[WARNING] First attempt failed with extra_body, trying standard params: {e1}")
                    response = llm_client.chat.completions.create(
                        **request_params,
                        timeout=120,
                    )

                print(f"[INFO] LLM API called successfully, streaming response...")
            except Exception as api_error:
                error_msg = f"LLM API调用失败: {str(api_error)}"
                print(f"[ERROR] {error_msg}")
                yield sse_format(f"## 错误\n\n{error_msg}\n\n请检查LLM服务是否正常运行。")
                yield sse_format("[DONE]")
                return

            chunk_count = 0
            total_content = ""
            last_yield_time = time.time()
            keepalive_interval = 15  # 每15秒发送一次keepalive

            for chunk in response:
                # 发送SSE注释保活，防止代理超时断连
                now = time.time()
                if now - last_yield_time > keepalive_interval:
                    yield ": keepalive\n\n"
                    last_yield_time = now

                chunk_count += 1
                if not chunk.choices:
                    continue
                delta = chunk.choices[0].delta
                if not delta:
                    continue
                content = delta.content
                if content:
                    total_content += content
                    yield sse_format(content)
                    last_yield_time = time.time()

            print(f"[INFO] Received {chunk_count} chunks, total content: {len(total_content)} chars")
            yield sse_format("[DONE]")
            print(f"[INFO] AI analysis completed for user_id={user_id}")

        except Exception as e:
            error_msg = f"AI分析过程中发生错误: {str(e)}"
            print(f"[ERROR] {error_msg}")
            import traceback
            print(f"[ERROR] Traceback: {traceback.format_exc()}")
            yield sse_format(f"## 错误\n\n{error_msg}\n\n请稍后重试或联系管理员。")
            yield sse_format("[DONE]")

    log_user_action("ai_analyze", f"user_id={user_id}, questions={len(questions)}")
    return Response(
        generate(), 
        content_type="text/event-stream",
        headers={
            'Cache-Control': 'no-cache',
            'X-Accel-Buffering': 'no',  # 禁用Nginx缓冲
        }
    )


@app.route("/get_report_charts", methods=["POST"])
def get_report_charts():
    """获取报告所需的图表数据"""
    data = request.json or {}
    user_id = data.get("user_id")
    
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    
    with data_store_lock:
        user_data = data_store.get(user_id)
        if not user_data:
            return jsonify({"error": "No data found"}), 400
        
        # 优先使用 charts_for_report，如果不存在则使用 charts
        charts = user_data.get("charts_for_report") or user_data.get("charts", {})
        
        # 记录日志帮助调试
        print(f"[INFO] get_report_charts for {user_id}: eis={bool(charts.get('eis_chart'))}, drt={bool(charts.get('drt_chart'))}")
    
    return jsonify({
        "status": "success",
        "charts": charts
    })


@app.route("/save_peak_data", methods=["POST"])
def save_peak_data():
    """保存分峰数据供AI分析使用"""
    data = request.json or {}
    user_id = data.get("user_id")
    peak_positions = data.get("peak_positions", [])
    peak_areas = data.get("peak_areas", [])
    fit_params = data.get("fit_params", [])

    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400

    with data_store_lock:
        user_data = data_store.get(user_id)
        if not user_data:
            return jsonify({"error": "No data found"}), 400

        # 保存分峰数据
        user_data["last_peak_data"] = {
            "positions": peak_positions,
            "areas": peak_areas,
            "fit_params": fit_params,
        }
        user_data["last_peak_positions"] = peak_positions

    log_user_action("save_peak_data", f"user_id={user_id}, peaks={len(peak_positions)}")
    return jsonify({"status": "saved"})


@app.route("/health", methods=["GET"])
def health():
    return jsonify(
        {
            "status": "ok",
            "pydrt_ready": EIS_object is not None and simple_run is not None,
            "pydrt_error": PYDRT_IMPORT_ERROR,
        }
    )


if __name__ == "__main__":
    debug_mode = os.getenv("FLASK_DEBUG", "0").lower() in ("1", "true", "yes")
    app.run(host="0.0.0.0", port=4999, debug=debug_mode)
