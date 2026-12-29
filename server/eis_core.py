"""Core EIS parsing, diagnostics, headless pyDRTtools solving, sensitivity, and peak deconvolution."""

from __future__ import annotations

import importlib.util
import math
import os
import sys
import tempfile
import types
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from scipy.integrate import quad
from scipy.optimize import curve_fit
from scipy.signal import find_peaks

VALID_CV_TYPES = ("GCV", "mGCV", "rGCV", "LC", "re-im", "kf", "custom")
VALID_RBF_TYPES = (
    "Gaussian",
    "C0 Matern",
    "C2 Matern",
    "C4 Matern",
    "C6 Matern",
    "Inverse Quadratic",
    "Inverse Quadric",
    "Cauchy",
    "PWL",
)
VALID_DER_USED = ("1st order", "2nd order")
VALID_DATA_USED = ("Combined Re-Im Data", "Re Data", "Im Data")
VALID_SHAPE_CONTROL = ("FWHM Coefficient", "Shape Factor")


def _load_pydrt_modules():
    """Load pyDRTtools.runs and pyDRTtools.basics without triggering PyQt GUI imports."""
    try:
        from pyDRTtools import basics as drt_basics
        from pyDRTtools.runs import EIS_object as cls_eis
        from pyDRTtools.runs import simple_run as fn_simple

        return cls_eis, fn_simple, drt_basics, None
    except Exception as direct_err:
        runs_path = None
        for p in sys.path:
            candidate = os.path.join(p, "pyDRTtools", "runs.py")
            if os.path.isfile(candidate):
                runs_path = candidate
                break

        if not runs_path:
            return None, None, None, f"Cannot find pyDRTtools/runs.py: {direct_err}"

        try:
            pkg_name = "pyDRTtools"
            pkg_dir = os.path.dirname(runs_path)
            if pkg_name not in sys.modules:
                pkg = types.ModuleType(pkg_name)
                pkg.__path__ = [pkg_dir]
                sys.modules[pkg_name] = pkg

            spec = importlib.util.spec_from_file_location("pyDRTtools.runs", runs_path)
            if spec is None or spec.loader is None:
                raise ImportError(f"Cannot load spec from {runs_path}")

            module = importlib.util.module_from_spec(spec)
            sys.modules["pyDRTtools.runs"] = module
            spec.loader.exec_module(module)

            drt_basics = getattr(module, "basics", None)
            if drt_basics is None:
                basics_path = os.path.join(pkg_dir, "basics.py")
                b_spec = importlib.util.spec_from_file_location(
                    "pyDRTtools.basics", basics_path
                )
                if b_spec and b_spec.loader:
                    drt_basics = importlib.util.module_from_spec(b_spec)
                    sys.modules["pyDRTtools.basics"] = drt_basics
                    b_spec.loader.exec_module(drt_basics)

            return module.EIS_object, module.simple_run, drt_basics, None
        except Exception as fallback_err:
            return (
                None,
                None,
                None,
                f"Fallback import failed: {fallback_err}; direct import error: {direct_err}",
            )


EIS_object, simple_run, pydrt_basics, PYDRT_IMPORT_ERROR = _load_pydrt_modules()

try:
    from cvxopt import matrix as cvx_matrix
    from cvxopt import solvers as cvx_solvers

    cvx_solvers.options["show_progress"] = False
except Exception:
    cvx_matrix = None
    cvx_solvers = None


class DummyEIS:
    """Lightweight EIS object matching the interface expected by pyDRTtools.runs.simple_run."""

    def get_Z(self):
        return self.Z_exp


def validate_and_normalize_arrays(
    freq: np.ndarray, z_prime: np.ndarray, z_double_prime: np.ndarray
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Validate finite positive frequencies and sort descending while keeping columns aligned."""
    freq = np.asarray(freq, dtype=float).flatten()
    z_prime = np.asarray(z_prime, dtype=float).flatten()
    z_double_prime = np.asarray(z_double_prime, dtype=float).flatten()

    n = min(len(freq), len(z_prime), len(z_double_prime))
    if n < 5:
        raise ValueError("有效 EIS 数据点不足 5 个，请检查输入数据（需至少包含 5 个频点）。")
    freq, z_prime, z_double_prime = freq[:n], z_prime[:n], z_double_prime[:n]

    if not (
        np.all(np.isfinite(freq))
        and np.all(np.isfinite(z_prime))
        and np.all(np.isfinite(z_double_prime))
    ):
        raise ValueError("数据包含 NaN 或 Inf，请检查输入。")
    if np.any(freq <= 0):
        raise ValueError("频率数据包含零或负值，频率必须全部为正数。")

    # Sort descending by frequency (standard EIS convention)
    order = np.argsort(freq)[::-1]
    freq = freq[order]
    z_prime = z_prime[order]
    z_double_prime = z_double_prime[order]

    # Reject duplicate frequencies to prevent singular collocation matrices
    if np.any(np.diff(freq) == 0):
        raise ValueError("频率数据存在重复频点，请先去重或平均后再导入。")

    return freq, z_prime, z_double_prime


def build_eis_obj(
    freq: np.ndarray, z_prime: np.ndarray, z_double_prime: np.ndarray
) -> DummyEIS:
    """Build a fresh DummyEIS instance from validated arrays so upstream calls never mutate stored data."""
    freq = np.asarray(freq, dtype=float).copy()
    z_prime = np.asarray(z_prime, dtype=float).copy()
    z_double_prime = np.asarray(z_double_prime, dtype=float).copy()
    tau = 1.0 / freq
    n_fine = min(max(10 * freq.shape[0], 120), 600)
    tau_fine = np.logspace(
        np.log10(tau.min()) - 0.5,
        np.log10(tau.max()) + 0.5,
        n_fine,
    )
    eis = DummyEIS()
    eis.freq = freq
    eis.Z_prime = z_prime
    eis.Z_double_prime = z_double_prime
    eis.Z_exp = z_prime + z_double_prime * 1j
    eis.freq_0 = freq.copy()
    eis.Z_prime_0 = z_prime.copy()
    eis.Z_double_prime_0 = z_double_prime.copy()
    eis.Z_exp_0 = eis.Z_exp.copy()
    eis.tau = tau
    eis.tau_fine = tau_fine
    eis.method = "none"
    return eis


def parse_table_text(text: str) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Parse 3-column EIS text (CSV, semicolon, TSV, or whitespace), skipping headers/comments."""
    if not text or not text.strip():
        raise ValueError("表格数据为空，请粘贴三列数值 (Freq, Z', Z'')。")
    rows: List[List[float]] = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith(("#", "%", "//")):
            continue
        # Handle inline comments
        for marker in ("#", "//"):
            if marker in line:
                line = line.split(marker, 1)[0].strip()
        if not line:
            continue
        normalized = line.replace(";", " ").replace(",", " ").replace("\t", " ")
        parts = [p for p in normalized.split() if p]
        if len(parts) < 3:
            continue
        try:
            vals = [float(parts[0]), float(parts[1]), float(parts[2])]
        except ValueError:
            # Skip header line or malformed text row
            continue
        if not all(math.isfinite(v) for v in vals):
            continue
        rows.append(vals)

    if len(rows) < 5:
        raise ValueError("未能解析出至少 5 行有效的三列数值 (Freq, Z', Z'')，请检查分隔符和格式。")

    arr = np.asarray(rows, dtype=float)
    return validate_and_normalize_arrays(arr[:, 0], arr[:, 1], arr[:, 2])


def parse_uploaded_file(file_storage) -> Tuple[np.ndarray, np.ndarray, np.ndarray, str]:
    """Safely parse an uploaded EIS file using an isolated temporary file that is always cleaned up."""
    original_name = getattr(file_storage, "filename", "") or "upload.csv"
    _, ext = os.path.splitext(original_name)
    ext = ext.lower() if ext.lower() in (".csv", ".txt", ".z", ".dat") else ".txt"

    raw_bytes = file_storage.read()
    if not raw_bytes:
        raise ValueError("上传的文件为空。")

    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
            tmp.write(raw_bytes)
            tmp_path = tmp.name

        if EIS_object is not None and ext in (".csv", ".txt"):
            try:
                eis = EIS_object.from_file(tmp_path)
                return validate_and_normalize_arrays(
                    eis.freq, eis.Z_prime, eis.Z_double_prime
                ) + (original_name,)
            except Exception:
                # Fall back to tolerant parser (handles headers, semicolons, comments, etc.)
                pass

        # Tolerant text fallback
        decoded = None
        for enc in ("utf-8-sig", "utf-8", "gb18030", "latin-1"):
            try:
                decoded = raw_bytes.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if decoded is None:
            raise ValueError("无法识别文件编码，请使用 UTF-8 编码的 CSV/TXT 文件。")

        freq, z_re, z_im = parse_table_text(decoded)
        return freq, z_re, z_im, original_name
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


def inspect_eis_data(
    freq: np.ndarray,
    z_prime: np.ndarray,
    z_double_prime: np.ndarray,
    current_imag_sign: int = 1,
) -> Dict[str, Any]:
    """Run quantitative EIS diagnostics and propose recommended DRT solver parameters."""
    freq, z_prime, z_double_prime = validate_and_normalize_arrays(
        freq, z_prime, z_double_prime
    )
    n_points = int(len(freq))
    f_min = float(freq.min())
    f_max = float(freq.max())
    decades = float(max(np.log10(f_max) - np.log10(f_min), 1e-6))
    pts_per_decade = float(n_points / decades)

    # Frequencies are sorted descending -> index 0 is highest frequency
    r_hf = float(z_prime[0])
    r_lf = float(z_prime[-1])
    delta_r = float(r_lf - r_hf)

    # Sign convention check: on mid/low frequencies (bottom 70%), capacitive arcs should have Z'' < 0
    low_start = max(int(round(n_points * 0.3)), 1)
    mid_low_im = z_double_prime[low_start:]
    positive_imag_fraction = float(np.mean(mid_low_im > 0)) if len(mid_low_im) else 0.0
    sign_warning = bool(positive_imag_fraction > 0.65)

    # Evaluate inductive tail in the expected capacitive orientation
    effective_im = -z_double_prime if sign_warning else z_double_prime
    hf_count = max(min(int(round(n_points * 0.2)), 10), 3)
    hf_im = effective_im[:hf_count]
    inductive_points = int(np.sum(hf_im > 0))
    # Only flag genuine high-frequency inductive tail (at least 1 of the top 3 points positive)
    has_inductive_tail = bool(
        np.any(effective_im[: min(3, n_points)] > 0) and inductive_points >= 1
    )

    # Smoothness-based noise estimate using normalized second differences vs log10(f)
    scale = max(float(np.ptp(z_prime)), float(np.ptp(effective_im)), 1e-9)
    if n_points >= 6:
        d2_re = np.diff(z_prime, n=2)
        d2_im = np.diff(effective_im, n=2)
        # Use median absolute second diff for robustness against sharp transitions
        noise_metric = float(
            np.hypot(np.median(np.abs(d2_re)), np.median(np.abs(d2_im))) / scale
        )
    else:
        noise_metric = 0.0

    if noise_metric < 0.015:
        noise_level = "low"
    elif noise_metric < 0.045:
        noise_level = "moderate"
    else:
        noise_level = "high"

    warnings: List[str] = []
    rationales: List[str] = []

    recommended_sign = -current_imag_sign if sign_warning else current_imag_sign
    if sign_warning:
        warnings.append(
            f"中低频段有 {positive_imag_fraction * 100:.0f}% 的点虚部 Z'' > 0，可能使用了 -Z'' 导入格式，建议翻转虚部符号。"
        )
        rationales.append("翻转 imag_sign 以满足 pyDRTtools 容抗 Z'' < 0 的约定。")

    if has_inductive_tail:
        warnings.append(
            f"高频段检测到 {inductive_points} 个感抗特征点 (Z'' > 0)，建议使用 induct_used=1 联合拟合串联电感 L。"
        )
        recommended_induct = 1
        rationales.append("高频存在感抗尾，推荐 induct_used=1 拟合串联电感以避免高频伪峰。")
    else:
        recommended_induct = 0
        rationales.append("未检测到明显高频感抗尾，可使用 induct_used=0。")

    if noise_level == "high":
        warnings.append(
            f"数据光滑度噪声指标偏高 ({noise_metric:.4f})，建议采用 mGCV/rGCV 或适当增大正则化 λ。"
        )
        recommended_cv = "rGCV"
        recommended_lambda = 1e-2
        recommended_der = "2nd order"
        rationales.append("噪声偏高，推荐 rGCV + 2nd order 抑制欠正则化抖动伪峰。")
    elif noise_level == "moderate":
        recommended_cv = "mGCV"
        recommended_lambda = 1e-3
        recommended_der = "1st order"
        rationales.append("噪声水平适中，推荐 mGCV + 1st order 自动平衡拟合精度与平滑度。")
    else:
        recommended_cv = "GCV"
        recommended_lambda = 1e-3
        recommended_der = "1st order"
        rationales.append("信噪比良好，推荐 GCV（或 custom λ=1e-3 对比检验）进行反演。")

    if pts_per_decade < 5:
        warnings.append(
            f"频率密度偏低 ({pts_per_decade:.1f} 点/十倍频)，DRT 对相近时间常数的分辨能力受限。"
        )

    if decades < 2:
        warnings.append(
            f"总频率跨度较窄 ({decades:.2f} 个十倍频)，高低频边界附近峰位可靠性较低。"
        )

    return {
        "n_points": n_points,
        "f_min": f_min,
        "f_max": f_max,
        "decades": round(decades, 3),
        "pts_per_decade": round(pts_per_decade, 2),
        "r_hf": round(r_hf, 6),
        "r_lf": round(r_lf, 6),
        "delta_r": round(delta_r, 6),
        "positive_imag_fraction": round(positive_imag_fraction, 4),
        "sign_warning": sign_warning,
        "has_inductive_tail": has_inductive_tail,
        "inductive_points": inductive_points,
        "noise_metric": round(noise_metric, 5),
        "noise_level": noise_level,
        "warnings": warnings,
        "rationales": rationales,
        "recommended_params": {
            "imag_sign": recommended_sign,
            "cv_type": recommended_cv,
            "reg_param": recommended_lambda,
            "induct_used": recommended_induct,
            "rbf_type": "Gaussian",
            "der_used": recommended_der,
            "data_used": "Combined Re-Im Data",
            "shape_control": "FWHM Coefficient",
            "coeff": 0.5,
        },
    }


def detect_drt_peaks(
    tau: np.ndarray,
    gamma: np.ndarray,
    min_prominence_ratio: float = 0.05,
    max_peaks: int = 8,
) -> List[Dict[str, Any]]:
    """Automatically detect significant DRT peaks in log10(tau) space."""
    tau = np.asarray(tau, dtype=float)
    gamma = np.asarray(gamma, dtype=float)
    if len(tau) < 5 or len(gamma) < 5:
        return []
    g_max = float(np.max(gamma))
    if g_max <= 1e-12:
        return []

    log_tau = np.log10(tau)
    order = np.argsort(log_tau)
    log_tau_s = log_tau[order]
    tau_s = tau[order]
    gamma_s = gamma[order]

    # Minimum spacing ≈ 0.2 decades
    avg_step = float(np.median(np.diff(log_tau_s))) if len(log_tau_s) > 1 else 0.05
    min_dist = max(int(round(0.2 / max(avg_step, 1e-6))), 3)

    indices, props = find_peaks(
        gamma_s,
        prominence=max(min_prominence_ratio * g_max, 1e-9),
        height=max(0.03 * g_max, 1e-9),
        distance=min_dist,
    )
    if len(indices) == 0:
        # Fallback to global maximum
        idx = int(np.argmax(gamma_s))
        return [
            {
                "log10_tau": round(float(log_tau_s[idx]), 4),
                "tau_s": float(tau_s[idx]),
                "freq_hz": float(1.0 / (2.0 * math.pi * tau_s[idx])),
                "gamma": float(gamma_s[idx]),
                "prominence": float(gamma_s[idx]),
            }
        ]

    prominences = props.get("prominences", gamma_s[indices])
    # Keep top max_peaks by prominence, then sort ascending by log10(tau)
    keep_order = np.argsort(prominences)[::-1][:max_peaks]
    selected = sorted(
        [(int(indices[i]), float(prominences[i])) for i in keep_order],
        key=lambda item: log_tau_s[item[0]],
    )
    return [
        {
            "log10_tau": round(float(log_tau_s[idx]), 4),
            "tau_s": float(tau_s[idx]),
            "freq_hz": float(1.0 / (2.0 * math.pi * tau_s[idx])),
            "gamma": float(gamma_s[idx]),
            "prominence": float(prom),
        }
        for idx, prom in selected
    ]


def _run_re_data_fixed(eis: DummyEIS, rbf_type: str, der_used: str, cv_type: str, reg_param: float, shape_control: str, coeff: float):
    """Work around upstream pyDRTtools==0.2 typo (entry.lambda_lambda) in simple_run for 'Re Data'."""
    if pydrt_basics is None or cvx_matrix is None or cvx_solvers is None:
        raise RuntimeError("pyDRTtools.basics or cvxopt unavailable for 'Re Data' mode")

    n_freqs = eis.freq.shape[0]
    n_taus = eis.tau.shape[0]
    eis.b_re = eis.Z_exp.real
    eis.b_im = eis.Z_exp.imag
    eis.epsilon = pydrt_basics.compute_epsilon(eis.freq, coeff, rbf_type, shape_control)
    a_re_temp = pydrt_basics.assemble_A_re(eis.freq, eis.tau, eis.epsilon, rbf_type)
    a_im_temp = pydrt_basics.assemble_A_im(eis.freq, eis.tau, eis.epsilon, rbf_type)
    m_temp = (
        pydrt_basics.assemble_M_1(eis.tau, eis.epsilon, rbf_type)
        if der_used == "1st order"
        else pydrt_basics.assemble_M_2(eis.tau, eis.epsilon, rbf_type)
    )

    n_rl = 1
    eis.A_re = np.zeros((n_freqs, n_taus + n_rl))
    eis.A_re[:, n_rl:] = a_re_temp
    eis.A_re[:, 0] = 1.0
    eis.A_im = np.zeros((n_freqs, n_taus + n_rl))
    eis.A_im[:, n_rl:] = a_im_temp
    eis.M = np.zeros((n_taus + n_rl, n_taus + n_rl))
    eis.M[n_rl:, n_rl:] = m_temp

    if cv_type == "custom":
        eis.lambda_value = float(reg_param)
    else:
        eis.lambda_value = float(
            pydrt_basics.optimal_lambda(
                eis.A_re,
                eis.A_im,
                eis.b_re,
                eis.b_im,
                eis.M,
                "Re Data",
                0,
                math.log(max(reg_param, 1e-12)),
                cv_type,
            )
        )

    h_re, c_re = pydrt_basics.quad_format_separate(
        eis.A_re, eis.b_re, eis.M, eis.lambda_value
    )
    g_mat = cvx_matrix(-np.identity(n_taus + n_rl))
    h_vec = cvx_matrix(np.zeros(n_taus + n_rl))
    sol = cvx_solvers.qp(cvx_matrix(h_re), cvx_matrix(c_re), g_mat, h_vec)
    x = np.array(sol["x"]).flatten()

    eis.mu_Z_re = eis.A_re @ x
    eis.mu_Z_im = eis.A_im @ x
    eis.res_re = eis.mu_Z_re - eis.b_re
    eis.res_im = eis.mu_Z_im - eis.b_im
    eis.L = 0.0
    eis.R = float(x[0])
    eis.x = x[n_rl:]
    eis.out_tau_vec, eis.gamma = pydrt_basics.x_to_gamma(
        eis.x, eis.tau_fine, eis.tau, eis.epsilon, rbf_type
    )
    eis.N_RL = n_rl
    eis.method = "simple"
    return eis


def normalize_solver_params(raw: Optional[Dict[str, Any]], default_imag_sign: int = 1) -> Dict[str, Any]:
    """Validate and normalize DRT solver parameters."""
    p = raw or {}
    cv_type = str(p.get("cv_type") or "mGCV")
    if cv_type not in VALID_CV_TYPES:
        raise ValueError(f"不支持的正则化策略 cv_type={cv_type}，可选: {', '.join(VALID_CV_TYPES)}")

    rbf_type = str(p.get("rbf_type") or "Gaussian")
    if rbf_type not in VALID_RBF_TYPES:
        raise ValueError(f"不支持的基函数 rbf_type={rbf_type}，可选: {', '.join(VALID_RBF_TYPES)}")

    der_used = str(p.get("der_used") or "1st order")
    if der_used not in VALID_DER_USED:
        raise ValueError(f"不支持的导数阶数 der_used={der_used}，可选: {', '.join(VALID_DER_USED)}")

    data_used = str(p.get("data_used") or "Combined Re-Im Data")
    if data_used not in VALID_DATA_USED:
        raise ValueError(f"不支持的数据分量 data_used={data_used}，可选: {', '.join(VALID_DATA_USED)}")

    shape_control = str(p.get("shape_control") or "FWHM Coefficient")
    if shape_control not in VALID_SHAPE_CONTROL:
        raise ValueError(f"不支持的形状控制 shape_control={shape_control}")

    try:
        reg_param = float(p.get("reg_param", 1e-3))
    except (TypeError, ValueError):
        raise ValueError("reg_param 必须是有效的正数。")
    if not math.isfinite(reg_param) or reg_param <= 0:
        raise ValueError("reg_param 必须为大于 0 的有限数值。")

    try:
        induct_used = int(p.get("induct_used", 0))
    except (TypeError, ValueError):
        raise ValueError("induct_used 必须是 0、1 或 2。")
    if induct_used not in (0, 1, 2):
        raise ValueError("induct_used 必须是 0（忽略）、1（拟合电感）或 2（剔除感抗点）。")

    try:
        imag_sign = int(p.get("imag_sign", default_imag_sign))
    except (TypeError, ValueError):
        raise ValueError("imag_sign 必须是 1 或 -1。")
    if imag_sign not in (-1, 1):
        raise ValueError("imag_sign 必须是 1 或 -1。")

    try:
        coeff = float(p.get("coeff", 0.5))
    except (TypeError, ValueError):
        raise ValueError("coeff 必须是有效的正数。")
    if not math.isfinite(coeff) or coeff <= 0:
        raise ValueError("coeff 必须为大于 0 的有限数值。")

    return {
        "cv_type": cv_type,
        "reg_param": reg_param,
        "induct_used": induct_used,
        "rbf_type": rbf_type,
        "der_used": der_used,
        "data_used": data_used,
        "shape_control": shape_control,
        "coeff": coeff,
        "imag_sign": imag_sign,
    }


def run_drt_solver(
    freq: np.ndarray,
    z_prime: np.ndarray,
    z_double_prime_base: np.ndarray,
    params: Optional[Dict[str, Any]] = None,
    default_imag_sign: int = 1,
) -> Dict[str, Any]:
    """Run headless pyDRTtools ridge regression on a fresh EIS copy and return complete diagnostics."""
    if simple_run is None:
        raise RuntimeError(f"pyDRTtools unavailable: {PYDRT_IMPORT_ERROR}")

    cfg = normalize_solver_params(params, default_imag_sign=default_imag_sign)
    z_im = np.asarray(z_double_prime_base, dtype=float) * cfg["imag_sign"]
    freq_arr = np.asarray(freq, dtype=float).copy()
    z_re_arr = np.asarray(z_prime, dtype=float).copy()

    solver_warnings: List[str] = []

    # Handle induct_used == 2 by discarding inductive points (Z'' > 0) on a fresh copy only
    if cfg["induct_used"] == 2:
        mask = z_im <= 0
        removed = int(np.sum(~mask))
        if int(np.sum(mask)) >= 5:
            freq_arr = freq_arr[mask]
            z_re_arr = z_re_arr[mask]
            z_im = z_im[mask]
            if removed > 0:
                solver_warnings.append(f"已剔除 {removed} 个高频感抗点 (Z'' > 0) 后执行求解。")
        else:
            solver_warnings.append("剔除感抗点后剩余频点不足 5 个，已改用 induct_used=1 拟合电感。")
            cfg["induct_used"] = 1

    eis = build_eis_obj(freq_arr, z_re_arr, z_im)

    try:
        if cfg["data_used"] == "Re Data":
            eis = _run_re_data_fixed(
                eis,
                rbf_type=cfg["rbf_type"],
                der_used=cfg["der_used"],
                cv_type=cfg["cv_type"],
                reg_param=cfg["reg_param"],
                shape_control=cfg["shape_control"],
                coeff=cfg["coeff"],
            )
        else:
            eis = simple_run(
                eis,
                cfg["rbf_type"],
                cfg["data_used"],
                cfg["induct_used"],
                cfg["der_used"],
                cfg["cv_type"],
                cfg["reg_param"],
                cfg["shape_control"],
                cfg["coeff"],
            )
    except Exception as exc:
        raise ValueError(f"DRT 求解失败: {exc}")

    tau = getattr(eis, "out_tau_vec", None)
    gamma = getattr(eis, "gamma", None)
    if tau is None or gamma is None:
        raise ValueError("DRT 求解未返回有效的 tau / gamma 分布。")

    tau = np.asarray(tau, dtype=float)
    gamma = np.asarray(gamma, dtype=float)
    if not (np.all(np.isfinite(tau)) and np.all(np.isfinite(gamma))):
        raise ValueError("DRT 求解结果包含 NaN 或 Inf，请调整正则化参数 λ 或基函数设置。")

    def _to_scalar(val: Any) -> Optional[float]:
        if val is None:
            return None
        arr = np.asarray(val, dtype=float).ravel()
        if arr.size == 0 or not math.isfinite(float(arr[0])):
            return None
        return float(arr[0])

    lambda_used = _to_scalar(getattr(eis, "lambda_value", cfg["reg_param"])) or cfg["reg_param"]
    r_inf = _to_scalar(getattr(eis, "R", None))
    inductance = _to_scalar(getattr(eis, "L", None))
    mu_z_re = np.asarray(getattr(eis, "mu_Z_re", z_re_arr), dtype=float)
    mu_z_im = np.asarray(getattr(eis, "mu_Z_im", z_im), dtype=float)
    res_re = np.asarray(getattr(eis, "res_re", mu_z_re - z_re_arr), dtype=float)
    res_im = np.asarray(getattr(eis, "res_im", mu_z_im - z_im), dtype=float)

    rmse_re = float(np.sqrt(np.mean(res_re ** 2))) if len(res_re) else None
    rmse_im = float(np.sqrt(np.mean(res_im ** 2))) if len(res_im) else None
    z_norm = float(np.sqrt(np.sum(z_re_arr ** 2 + z_im ** 2)))
    res_norm = float(np.sqrt(np.sum(res_re ** 2 + res_im ** 2)))
    rel_error = float(res_norm / z_norm) if z_norm > 1e-12 else None

    if lambda_used <= 1e-10:
        solver_warnings.append(
            f"实际生效的 λ={lambda_used:.2e} 极小，可能存在欠正则化噪声伪峰，建议用 λ 稳定性审计确认。"
        )
    elif lambda_used >= 1e1:
        solver_warnings.append(
            f"实际生效的 λ={lambda_used:.2e} 偏大，DRT 分布可能过度平滑。"
        )
    if rel_error is not None and rel_error > 0.05:
        solver_warnings.append(
            f"阻抗重构相对残差为 {rel_error * 100:.2f}% (>5%)，请检查虚部符号、电感模式或 λ 设置。"
        )

    auto_peaks = detect_drt_peaks(tau, gamma)

    return {
        "tau": tau.tolist(),
        "gamma": gamma.tolist(),
        "lambda_used": lambda_used,
        "r_inf": float(r_inf) if r_inf is not None and math.isfinite(float(r_inf)) else None,
        "inductance": float(inductance) if inductance is not None and math.isfinite(float(inductance)) else None,
        "freq_used": freq_arr.tolist(),
        "z_exp_re": z_re_arr.tolist(),
        "z_exp_im": z_im.tolist(),
        "z_fit_re": mu_z_re.tolist(),
        "z_fit_im": mu_z_im.tolist(),
        "res_re": res_re.tolist(),
        "res_im": res_im.tolist(),
        "rmse_re": rmse_re,
        "rmse_im": rmse_im,
        "rel_error": rel_error,
        "warnings": solver_warnings,
        "params_used": cfg,
        "auto_peaks": auto_peaks,
    }


def _match_peak(log_tau_ref: float, peaks: List[Dict[str, Any]], max_dist: float = 0.35) -> Optional[float]:
    if not peaks:
        return None
    best = min(peaks, key=lambda p: abs(p["log10_tau"] - log_tau_ref))
    if abs(best["log10_tau"] - log_tau_ref) <= max_dist:
        return float(best["log10_tau"])
    return None


def run_lambda_sensitivity(
    freq: np.ndarray,
    z_prime: np.ndarray,
    z_double_prime_base: np.ndarray,
    base_params: Optional[Dict[str, Any]] = None,
    base_lambda: Optional[float] = None,
    default_imag_sign: int = 1,
) -> Dict[str, Any]:
    """Audit peak stability across [lambda/10, lambda, 10*lambda] using fixed custom regularization."""
    cfg = normalize_solver_params(base_params, default_imag_sign=default_imag_sign)
    lam = float(base_lambda if base_lambda is not None and base_lambda > 0 else cfg["reg_param"])
    if not math.isfinite(lam) or lam <= 0:
        lam = 1e-3

    scales = [("λ/10", lam / 10.0), ("λ", lam), ("10λ", lam * 10.0)]
    curves: List[Dict[str, Any]] = []
    for label, scale_lam in scales:
        run_cfg = dict(cfg)
        run_cfg["cv_type"] = "custom"
        run_cfg["reg_param"] = scale_lam
        res = run_drt_solver(freq, z_prime, z_double_prime_base, run_cfg, default_imag_sign)
        curves.append(
            {
                "scale": label,
                "reg_param": scale_lam,
                "tau": res["tau"],
                "gamma": res["gamma"],
                "peaks": res["auto_peaks"],
            }
        )

    low_peaks = curves[0]["peaks"]
    mid_peaks = curves[1]["peaks"]
    high_peaks = curves[2]["peaks"]

    stability_items: List[Dict[str, Any]] = []
    n_stable = 0
    n_unstable = 0
    for idx, p in enumerate(mid_peaks):
        ref_x = float(p["log10_tau"])
        low_match = _match_peak(ref_x, low_peaks)
        high_match = _match_peak(ref_x, high_peaks)
        shifts = []
        if low_match is not None:
            shifts.append(abs(low_match - ref_x))
        if high_match is not None:
            shifts.append(abs(high_match - ref_x))
        max_shift = max(shifts) if shifts else None

        present_low = low_match is not None
        present_high = high_match is not None
        if present_low and present_high and max_shift is not None and max_shift <= 0.15:
            status = "stable"
            note = f"在 λ/10~10λ 范围内稳定存在，最大峰位漂移 {max_shift:.3f} dec。"
            n_stable += 1
        elif present_low and present_high and max_shift is not None and max_shift <= 0.30:
            status = "moderate"
            note = f"三尺度均出现，但存在一定漂移 ({max_shift:.3f} dec)，解读峰位时需标注不确定性。"
        else:
            status = "unstable"
            missing = []
            if not present_low:
                missing.append("λ/10")
            if not present_high:
                missing.append("10λ")
            if missing:
                note = f"在 {', '.join(missing)} 尺度消失或漂移超过 0.35 dec，需警惕正则化伪峰或弱肩峰。"
            else:
                note = f"峰位漂移较大 ({max_shift:.3f} dec)，受正则化强度影响显著。"
            n_unstable += 1

        stability_items.append(
            {
                "index": idx + 1,
                "log10_tau": ref_x,
                "tau_s": float(p["tau_s"]),
                "status": status,
                "max_shift_decades": round(max_shift, 4) if max_shift is not None else None,
                "present_in_low": present_low,
                "present_in_high": present_high,
                "low_log10_tau": round(low_match, 4) if low_match is not None else None,
                "high_log10_tau": round(high_match, 4) if high_match is not None else None,
                "note": note,
            }
        )

    summary = (
        f"基准 λ={lam:.2e} 下检出 {len(mid_peaks)} 个峰 "
        f"(λ/10: {len(low_peaks)} 峰, 10λ: {len(high_peaks)} 峰)；"
        f"稳定峰 {n_stable} 个，敏感/不稳定峰 {n_unstable} 个。"
    )

    return {
        "base_lambda": lam,
        "curves": curves,
        "peak_stability": stability_items,
        "summary": summary,
    }


def multi_peak_function(x: np.ndarray, *params: float) -> np.ndarray:
    """Sum of Gaussian peaks parameterized by (height, center, width_sigma) per peak."""
    num_peaks = len(params) // 3
    y = np.zeros_like(x, dtype=float)
    for i in range(num_peaks):
        height, center, width = params[3 * i : 3 * i + 3]
        y += height * np.exp(-((x - center) ** 2) / (2.0 * width ** 2))
    return y


def fit_drt_peaks(
    tau: np.ndarray, gamma: np.ndarray, peak_positions: List[float]
) -> Dict[str, Any]:
    """Fit multiple Gaussians in log10(tau) space and return true fitted centers, areas, and metrics."""
    tau_arr = np.asarray(tau, dtype=float)
    gamma_arr = np.asarray(gamma, dtype=float)
    if len(tau_arr) < 5 or len(gamma_arr) < 5:
        raise ValueError("DRT 数据点不足，无法进行分峰拟合。")

    if not peak_positions:
        raise ValueError("请提供至少一个初始峰位 (log₁₀ τ)。")

    init_centers: List[float] = []
    for p in peak_positions:
        try:
            v = float(p)
        except (TypeError, ValueError):
            raise ValueError(f"无效的峰位数值: {p}")
        if not math.isfinite(v):
            raise ValueError(f"峰位必须为有限数值: {p}")
        init_centers.append(v)

    x_data = np.log10(tau_arr)
    y_data = gamma_arr
    x_min = float(np.min(x_data))
    x_max = float(np.max(x_data))
    x_range = max(x_max - x_min, 1.0)
    y_max = max(float(np.max(y_data)), 1e-6)

    initial_guess: List[float] = []
    lower_bounds: List[float] = []
    upper_bounds: List[float] = []

    for center in init_centers:
        clamped_c = min(max(center, x_min), x_max)
        idx = int(np.argmin(np.abs(x_data - clamped_c)))
        height = max(float(y_data[idx]), y_max * 0.05)
        width = max(x_range / (6.0 * max(len(init_centers), 1) + 4.0), 0.15)
        initial_guess.extend([height, clamped_c, width])
        # Allow generous margin around initial guess so optimizer converges to the true peak center
        center_margin = max(0.35 * abs(clamped_c), 0.45)
        lb_c = max(x_min, clamped_c - center_margin)
        ub_c = min(x_max, clamped_c + center_margin)
        if ub_c <= lb_c:
            lb_c, ub_c = x_min, x_max
        lower_bounds.extend([0.0, lb_c, 0.01])
        upper_bounds.extend([y_max * 5.0, ub_c, x_range])

    try:
        popt, _ = curve_fit(
            multi_peak_function,
            x_data,
            y_data,
            p0=initial_guess,
            bounds=(lower_bounds, upper_bounds),
            maxfev=20000,
        )
    except (RuntimeError, ValueError) as exc:
        raise ValueError(f"峰拟合未收敛，请调整初始峰位或正则化参数: {exc}")

    # Pair each fitted peak with its original initial guess, then sort by fitted center ascending
    num_peaks = len(init_centers)
    raw_peaks: List[Tuple[float, float, float, float]] = []
    for i in range(num_peaks):
        h, c, w = float(popt[3 * i]), float(popt[3 * i + 1]), float(abs(popt[3 * i + 2]))
        raw_peaks.append((h, c, w, float(init_centers[i])))
    raw_peaks.sort(key=lambda item: item[1])

    sorted_popt: List[float] = []
    areas: List[float] = []
    heights: List[float] = []
    centers: List[float] = []
    widths: List[float] = []
    sorted_inits: List[float] = []

    for h, c, w, init_c in raw_peaks:
        sorted_popt.extend([h, c, w])
        heights.append(h)
        centers.append(c)
        widths.append(w)
        sorted_inits.append(init_c)

        area_analytic = h * w * math.sqrt(2.0 * math.pi)
        try:
            area_num, _ = quad(
                lambda x, hh=h, cc=c, ww=w: hh * np.exp(-((x - cc) ** 2) / (2.0 * ww ** 2)),
                -np.inf,
                np.inf,
            )
        except Exception:
            area_num = area_analytic

        if area_analytic > 1e-12 and abs(area_num - area_analytic) / area_analytic > 1e-5:
            area_log10 = area_analytic
        else:
            area_log10 = area_num if area_analytic > 1e-12 else 0.0
        # Convert integral over log10(tau) to integral over ln(tau): d(ln tau) = ln(10) * d(log10 tau)
        areas.append(float(math.log(10.0) * area_log10))

    total_rp = float(sum(areas))
    fwhm_factor = 2.0 * math.sqrt(2.0 * math.log(2.0))

    peak_details: List[Dict[str, Any]] = []
    for i in range(num_peaks):
        tau_s = float(10.0 ** centers[i])
        freq_hz = float(1.0 / (2.0 * math.pi * tau_s))
        area_val = areas[i]
        share = float(area_val / total_rp) if total_rp > 1e-12 else 0.0
        peak_details.append(
            {
                "index": i + 1,
                "log10_tau": centers[i],
                "tau_s": tau_s,
                "freq_hz": freq_hz,
                "height": heights[i],
                "sigma_log10": widths[i],
                "fwhm_decades": float(fwhm_factor * widths[i]),
                "area": area_val,
                "area_fraction": share,
                "initial_log10_tau": sorted_inits[i],
            }
        )

    y_fit = multi_peak_function(x_data, *sorted_popt)
    residual = y_data - y_fit
    ss_res = float(np.sum(residual ** 2))
    ss_tot = float(np.sum((y_data - np.mean(y_data)) ** 2))
    r2 = float(1.0 - ss_res / ss_tot) if ss_tot > 0 else None
    y_norm = float(np.linalg.norm(y_data))
    rel_l2 = float(np.linalg.norm(residual) / y_norm) if y_norm > 1e-12 else None

    # Hint where an additional peak could improve the fit
    residual_hint: Optional[str] = None
    if (r2 is not None and r2 < 0.96) or (rel_l2 is not None and rel_l2 > 0.18):
        pos_res = np.maximum(residual, 0.0)
        max_res_idx = int(np.argmax(pos_res))
        if pos_res[max_res_idx] > 0.08 * y_max:
            hint_x = float(x_data[max_res_idx])
            residual_hint = (
                f"残差峰值位于 log₁₀(τ) ≈ {hint_x:.3f} (幅值 {pos_res[max_res_idx]:.3f} Ω)，"
                "建议在该位置附近补充一个峰后重新拟合。"
            )

    return {
        "fit_params": sorted_popt,
        "areas": areas,
        # BUGFIX: return fitted peak centers instead of echoing initial guesses
        "peak_positions": centers,
        "initial_positions": sorted_inits,
        "peaks": peak_details,
        "r2": r2,
        "rel_l2_error": rel_l2,
        "total_rp": total_rp,
        "residual_hint": residual_hint,
    }
