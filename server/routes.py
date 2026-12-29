"""Flask routes for legacy compatibility and full-workflow EIS-DRT Copilot APIs."""

from __future__ import annotations

import io
import math
import time
import uuid
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from flask import Blueprint, Response, jsonify, request, send_file

from .copilot_agent import _build_state_summary, stream_copilot_chat
from .eis_core import (
    PYDRT_IMPORT_ERROR,
    EIS_object,
    detect_drt_peaks,
    fit_drt_peaks,
    inspect_eis_data,
    parse_table_text,
    parse_uploaded_file,
    run_drt_solver,
    run_lambda_sensitivity,
    simple_run,
)
from .llm_client import (
    build_openai_client,
    create_chat_completion_with_fallback,
    get_server_llm_status,
    resolve_llm_config,
    test_llm_connection,
)
from .store import log_user_action, store

api_bp = Blueprint("api", __name__)


def _sse_legacy_format(content: str) -> str:
    if not content:
        return ""
    escaped = content.replace("\r\n", "\\n").replace("\r", "\\n").replace("\n", "\\n")
    return f"data: {escaped}\n\n"


def _parse_int(val: Any, default: int, name: str) -> int:
    if val is None or val == "":
        return default
    try:
        return int(val)
    except (TypeError, ValueError):
        raise ValueError(f"{name} 必须是整数。")


def _parse_float(val: Any, default: float, name: str) -> float:
    if val is None or val == "":
        return default
    try:
        out = float(val)
    except (TypeError, ValueError):
        raise ValueError(f"{name} 必须是有效数值。")
    if not math.isfinite(out):
        raise ValueError(f"{name} 必须是有限数值。")
    return out


@api_bp.route("/health", methods=["GET"])
def health():
    return jsonify(
        {
            "status": "ok",
            "pydrt_ready": EIS_object is not None and simple_run is not None,
            "pydrt_error": PYDRT_IMPORT_ERROR,
        }
    )


@api_bp.route("/llm/status", methods=["GET"])
def llm_status():
    return jsonify(get_server_llm_status())


@api_bp.route("/llm/test", methods=["POST"])
def llm_test():
    payload = request.get_json(silent=True) or {}
    user_cfg = payload.get("llm_config") if "llm_config" in payload else payload
    result = test_llm_connection(user_cfg)
    return jsonify(result), 200


@api_bp.route("/session/<user_id>", methods=["GET"])
def get_session(user_id: str):
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    state = store.get_public_state(user_id)
    state["charts"] = store.get_charts(user_id)
    return jsonify(state)


@api_bp.route("/upload_data", methods=["POST"])
def upload_data():
    user_id = (request.form.get("user_id") or "").strip() or str(uuid.uuid4())
    try:
        imag_sign = _parse_int(request.form.get("imag_sign"), 1, "imag_sign")
        if imag_sign not in (-1, 1):
            raise ValueError("imag_sign 必须是 1 或 -1。")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    try:
        if "table_data" in request.form:
            freq, z_prime, z_im_base = parse_table_text(request.form["table_data"])
            source_name = "pasted_table"
            action = "upload_data_table"
        else:
            file = request.files.get("file")
            if not file:
                return jsonify({"error": "未检测到文件或表格数据。"}), 400
            freq, z_prime, z_im_base, source_name = parse_uploaded_file(file)
            action = "upload_data"

        z_im = z_im_base * imag_sign
        inspection = inspect_eis_data(freq, z_prime, z_im, current_imag_sign=imag_sign)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"解析数据失败: {exc}"}), 400

    store.set_eis(
        user_id=user_id,
        freq=freq,
        z_prime=z_prime,
        z_double_prime_base=z_im_base,
        imag_sign=imag_sign,
        source_name=source_name,
        inspection=inspection,
    )
    log_user_action(action, f"user_id={user_id}, points={len(freq)}")
    return jsonify(
        {
            "user_id": user_id,
            "freq": freq.tolist(),
            "Z_prime": z_prime.tolist(),
            "Z_double_prime": z_im.tolist(),
            "tau": (1.0 / freq).tolist(),
            "imag_sign": imag_sign,
            "source_name": source_name,
            "inspection": inspection,
        }
    )


@api_bp.route("/inspect_eis", methods=["POST"])
def inspect_eis():
    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400

    arrays = store.snapshot_eis_arrays(user_id)
    if arrays is None:
        return jsonify({"error": "No data"}), 400
    freq, z_re, z_im_base, current_sign = arrays

    try:
        req_sign = payload.get("imag_sign")
        use_sign = _parse_int(req_sign, current_sign, "imag_sign")
        if use_sign not in (-1, 1):
            raise ValueError("imag_sign 必须是 1 或 -1。")
        z_im = z_im_base * use_sign
        inspection = inspect_eis_data(freq, z_re, z_im, current_imag_sign=use_sign)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if use_sign != current_sign:
        store.update_imag_sign(user_id, use_sign, inspection=inspection, invalidate_results=True)
    else:
        store.set_inspection(user_id, inspection)

    state = store.get_public_state(user_id)
    return jsonify({"inspection": inspection, "eis": state["eis"]})


@api_bp.route("/drt_run", methods=["POST"])
def drt_run():
    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400

    arrays = store.snapshot_eis_arrays(user_id)
    if arrays is None:
        return jsonify({"error": "No data"}), 400
    freq, z_re, z_im_base, current_sign = arrays

    # Preserve legacy callers that pass only reg_param without cv_type:
    # if caller explicitly sends cv_type use it; otherwise default to 'GCV' only when omitted
    params = dict(payload)
    if "cv_type" not in params:
        params["cv_type"] = "custom" if "reg_param" in params else "mGCV"

    try:
        result = run_drt_solver(
            freq, z_re, z_im_base, params=params, default_imag_sign=current_sign
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 500

    new_sign = result["params_used"]["imag_sign"]
    if new_sign != current_sign:
        insp = inspect_eis_data(freq, z_re, z_im_base * new_sign, current_imag_sign=new_sign)
        store.update_imag_sign(user_id, new_sign, inspection=insp, invalidate_results=False)
    store.set_drt(user_id, result)

    log_user_action(
        "drt_run",
        f"user_id={user_id}, cv={result['params_used']['cv_type']}, "
        f"lambda={result['lambda_used']:.3e}, induct={result['params_used']['induct_used']}",
    )
    return jsonify(result)


@api_bp.route("/lambda_sensitivity", methods=["POST"])
def lambda_sensitivity():
    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400

    arrays = store.snapshot_eis_arrays(user_id)
    if arrays is None:
        return jsonify({"error": "No data"}), 400
    freq, z_re, z_im_base, current_sign = arrays

    session = store.get(user_id)
    drt = session.get("drt_result") if session else None

    base_params = drt.get("params_used") if drt else payload
    raw_base_lam = payload.get("base_lambda")
    if raw_base_lam in (None, ""):
        base_lambda = drt["lambda_used"] if drt else payload.get("reg_param", 1e-3)
    else:
        try:
            base_lambda = _parse_float(raw_base_lam, 1e-3, "base_lambda")
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

    try:
        sens = run_lambda_sensitivity(
            freq,
            z_re,
            z_im_base,
            base_params=base_params,
            base_lambda=base_lambda,
            default_imag_sign=current_sign,
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 500

    store.set_sensitivity(user_id, sens)
    log_user_action("lambda_sensitivity", f"user_id={user_id}, base_lambda={base_lambda:.3e}")
    return jsonify(sens)


@api_bp.route("/auto_peaks", methods=["POST"])
def auto_peaks():
    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400

    session = store.get(user_id)
    drt = session.get("drt_result") if session else None
    if not drt:
        return jsonify({"error": "No DRT data"}), 400

    try:
        prom_ratio = _parse_float(payload.get("min_prominence_ratio"), 0.05, "min_prominence_ratio")
        max_peaks = _parse_int(payload.get("max_peaks"), 8, "max_peaks")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    peaks = detect_drt_peaks(
        np.asarray(drt["tau"], dtype=float),
        np.asarray(drt["gamma"], dtype=float),
        min_prominence_ratio=max(0.01, min(0.5, prom_ratio)),
        max_peaks=max(1, min(12, max_peaks)),
    )
    return jsonify(
        {
            "peaks": peaks,
            "peak_positions": [p["log10_tau"] for p in peaks],
        }
    )


@api_bp.route("/fit_peaks", methods=["POST"])
def fit_peaks():
    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    peak_positions = payload.get("peak_positions", [])
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    if not peak_positions:
        return jsonify({"error": "请提供至少一个峰位置。"}), 400

    session = store.get(user_id)
    drt = session.get("drt_result") if session else None
    if not drt:
        return jsonify({"error": "No DRT data"}), 400

    try:
        result = fit_drt_peaks(
            np.asarray(drt["tau"], dtype=float),
            np.asarray(drt["gamma"], dtype=float),
            peak_positions,
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    # Atomically persist fitted peak results inside session store (eliminates frontend race)
    store.set_peaks(user_id, result)
    log_user_action(
        "fit_peaks",
        f"user_id={user_id}, n={len(result['peaks'])}, r2={result['r2']}",
    )
    return jsonify(result)


@api_bp.route("/save_peak_data", methods=["POST"])
def save_peak_data():
    """Legacy compatibility endpoint for persisting peak fitting results."""
    data = request.get_json(silent=True) or {}
    user_id = data.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    session = store.get(user_id)
    if not session:
        return jsonify({"error": "No data found"}), 400
    # Only overwrite if no authoritative server-side fit exists yet
    if session.get("peak_result") is None:
        positions = data.get("peak_positions", [])
        areas = data.get("peak_areas", [])
        fit_params = data.get("fit_params", [])
        total_rp = float(sum(areas)) if areas else 0.0
        peaks = []
        for i, pos in enumerate(positions):
            area = float(areas[i]) if i < len(areas) else 0.0
            tau_s = float(10.0 ** float(pos))
            peaks.append(
                {
                    "index": i + 1,
                    "log10_tau": float(pos),
                    "tau_s": tau_s,
                    "freq_hz": float(1.0 / (2.0 * math.pi * tau_s)),
                    "height": float(fit_params[3 * i]) if len(fit_params) > 3 * i else 0.0,
                    "sigma_log10": float(fit_params[3 * i + 2]) if len(fit_params) > 3 * i + 2 else 0.0,
                    "fwhm_decades": 0.0,
                    "area": area,
                    "area_fraction": float(area / total_rp) if total_rp > 1e-12 else 0.0,
                    "initial_log10_tau": float(pos),
                }
            )
        store.set_peaks(
            user_id,
            {
                "fit_params": fit_params,
                "areas": areas,
                "peak_positions": positions,
                "initial_positions": positions,
                "peaks": peaks,
                "r2": None,
                "rel_l2_error": None,
                "total_rp": total_rp,
                "residual_hint": None,
            },
        )
    return jsonify({"status": "saved"})


@api_bp.route("/context", methods=["POST"])
def update_context():
    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    ctx_in = payload.get("analysis_context")
    if not isinstance(ctx_in, dict):
        return jsonify({"error": "analysis_context must be an object"}), 400
    ctx = store.replace_context(user_id, ctx_in)
    return jsonify({"status": "saved", "analysis_context": ctx})


@api_bp.route("/export_drt", methods=["POST", "GET"])
def export_drt():
    if request.method == "POST":
        user_id = (request.get_json(silent=True) or {}).get("user_id")
    else:
        user_id = request.args.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400

    session = store.get(user_id)
    drt = session.get("drt_result") if session else None
    if not drt:
        return jsonify({"error": "No DRT data"}), 400

    tau = drt["tau"]
    df = pd.DataFrame(
        {
            "tau_s": tau,
            "log10_tau": [math.log10(t) for t in tau],
            "gamma_ohm": drt["gamma"],
        }
    )
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    log_user_action("export_drt", f"user_id={user_id}")
    return send_file(
        io.BytesIO(buf.getvalue().encode("utf-8-sig")),
        mimetype="text/csv",
        as_attachment=True,
        download_name="drt_result.csv",
    )


@api_bp.route("/export_peaks", methods=["POST", "GET"])
def export_peaks():
    payload = (
        request.get_json(silent=True)
        if request.method == "POST"
        else request.args.to_dict()
    ) or {}
    user_id = payload.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400

    session = store.get(user_id)
    peak_result = session.get("peak_result") if session else None

    if peak_result and peak_result.get("peaks"):
        rows: List[Dict[str, Any]] = []
        for p in peak_result["peaks"]:
            rows.append(
                {
                    "Peak": f"Peak {p['index']}",
                    "log10_tau": round(p["log10_tau"], 6),
                    "tau_s": p["tau_s"],
                    "fc_Hz": p["freq_hz"],
                    "Height_Ohm": round(p.get("height", 0.0), 6),
                    "FWHM_decades": round(p.get("fwhm_decades", 0.0), 6),
                    "Area_Ohm": round(p["area"], 6),
                    "Area_Share_Pct": round(p.get("area_fraction", 0.0) * 100.0, 2),
                    "Initial_log10_tau": round(p.get("initial_log10_tau", p["log10_tau"]), 6),
                }
            )
        df = pd.DataFrame(rows)
    else:
        areas = payload.get("areas", [])
        positions = payload.get("peak_positions", [])
        if isinstance(areas, str):
            areas = [float(x.strip()) for x in areas.split(",") if x.strip()]
        if isinstance(positions, str):
            positions = [float(x.strip()) for x in positions.split(",") if x.strip()]
        if not areas and not positions:
            return jsonify({"error": "No peak fitting data"}), 400
        n = max(len(areas), len(positions))
        df = pd.DataFrame(
            {
                "Peak": [f"Peak {i + 1}" for i in range(n)],
                "Position": [positions[i] if i < len(positions) else None for i in range(n)],
                "Area": [areas[i] if i < len(areas) else None for i in range(n)],
            }
        )

    buf = io.StringIO()
    df.to_csv(buf, index=False)
    log_user_action("export_peaks", f"user_id={user_id}, rows={len(df)}")
    return send_file(
        io.BytesIO(buf.getvalue().encode("utf-8-sig")),
        mimetype="text/csv",
        as_attachment=True,
        download_name="peak_areas.csv",
    )


@api_bp.route("/save_charts", methods=["POST"])
def save_charts():
    data = request.get_json(silent=True) or {}
    user_id = data.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    charts = store.set_charts(
        user_id,
        {
            "eis_chart": data.get("eis_chart"),
            "drt_chart": data.get("drt_chart"),
            "peaks_chart": data.get("peaks_chart"),
        },
    )
    count = sum(1 for v in charts.values() if v)
    return jsonify({"status": "saved", "charts_count": count})


@api_bp.route("/get_report_charts", methods=["POST"])
def get_report_charts():
    data = request.get_json(silent=True) or {}
    user_id = data.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    charts = store.get_charts(user_id)
    return jsonify({"status": "success", "charts": charts})


@api_bp.route("/copilot/chat", methods=["POST"])
def copilot_chat():
    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    message = str(payload.get("message") or "").strip()
    llm_config = payload.get("llm_config")
    language = "en" if str(payload.get("language", "zh")).lower().startswith("en") else "zh"
    mode = str(payload.get("mode") or "auto")

    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    if not message:
        return jsonify({"error": "请输入指令或问题。"}), 400

    # Pre-validate LLM config so missing credentials return a clean 400 before SSE opens
    try:
        resolve_llm_config(llm_config)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    store.ensure(user_id)
    return Response(
        stream_copilot_chat(
            store=store,
            user_id=user_id,
            user_message=message,
            llm_config=llm_config,
            language=language,
            mode=mode,
        ),
        content_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@api_bp.route("/copilot/reset", methods=["POST"])
def copilot_reset():
    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
    store.clear_chat(user_id)
    return jsonify({"status": "cleared"})


@api_bp.route("/ai_analyze", methods=["POST"])
def ai_analyze():
    """Legacy SSE analysis endpoint upgraded to use per-request LLM config and fixed peak_result."""
    data = request.get_json(silent=True) or {}
    user_id = data.get("user_id")
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400

    analysis_context = data.get("analysis_context")
    if isinstance(analysis_context, dict) and analysis_context:
        store.update_context(user_id, analysis_context)

    session = store.get(user_id)
    if not session or not session.get("eis_raw"):
        return jsonify({"error": "No data found"}), 400

    try:
        resolved = resolve_llm_config(data.get("llm_config"))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    state_summary = _build_state_summary(store, user_id)
    system_prompt = (
        "你是一位资深电化学与 EIS/DRT 分析专家。基于真实数值结果生成中文 Markdown 机理分析报告，"
        "包含：1.已知条件 2.DRT与分峰特征 3.峰机理识别(含置信度) 4.证据-结论对照表 "
        "5.不确定性与边界条件 6.最小化验证实验建议 7.免责声明。"
    )
    user_prompt = f"{state_summary}\n\n请基于以上真实计算结果生成完整的电化学机理分析报告。"

    def generate():
        total = []
        last_ka = time.time()
        try:
            client = build_openai_client(resolved, timeout=120.0)
            resp, _, _ = create_chat_completion_with_fallback(
                client=client,
                resolved_cfg=resolved,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                stream=True,
                tools=None,
            )
            for chunk in resp:
                now = time.time()
                if now - last_ka > 15:
                    yield ": keepalive\n\n"
                    last_ka = now
                if not getattr(chunk, "choices", None):
                    continue
                delta = getattr(chunk.choices[0], "delta", None)
                content = getattr(delta, "content", None) if delta else None
                if content:
                    total.append(content)
                    yield _sse_legacy_format(content)
                    last_ka = time.time()
            full_md = "".join(total).strip()
            if full_md:
                store.set_report(user_id, full_md)
            yield _sse_legacy_format("[DONE]")
        except Exception as exc:
            err = str(exc)
            key = resolved.get("api_key", "")
            if key and len(key) >= 6 and key in err:
                err = err.replace(key, "***")
            yield _sse_legacy_format(f"## 错误\n\n{err}\n")
            yield _sse_legacy_format("[DONE]")

    log_user_action("ai_analyze", f"user_id={user_id}, model={resolved['model']}")
    return Response(
        generate(),
        content_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
