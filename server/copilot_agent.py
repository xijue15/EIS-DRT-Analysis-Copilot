"""Full-workflow streaming EIS-DRT Copilot agent powered by OpenAI tool calling."""

from __future__ import annotations

import json
import math
import time
import uuid
from typing import Any, Dict, Generator, List, Optional, Tuple

import numpy as np

from .eis_core import (
    VALID_CV_TYPES,
    VALID_DATA_USED,
    VALID_DER_USED,
    VALID_RBF_TYPES,
    detect_drt_peaks,
    fit_drt_peaks,
    inspect_eis_data,
    run_drt_solver,
    run_lambda_sensitivity,
)
from .llm_client import (
    build_openai_client,
    create_chat_completion_with_fallback,
    resolve_llm_config,
)
from .store import SessionStore, log_user_action

MAX_AGENT_STEPS = 8
KEEPALIVE_INTERVAL = 15.0

TOOL_SCHEMAS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "inspect_eis_data",
            "description": "体检当前上传的 EIS 阻抗数据：分析频段、密度、虚部符号方向、高频感抗尾和噪声水平，并推荐最优 DRT 求解参数。可选传入 imag_sign (1 或 -1) 翻转虚部符号。",
            "parameters": {
                "type": "object",
                "properties": {
                    "imag_sign": {
                        "type": "integer",
                        "enum": [1, -1],
                        "description": "可选：若需纠正虚部符号，传入 1 或 -1。",
                    }
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_drt_analysis",
            "description": "使用指定的求解器参数执行 pyDRTtools 正则化 DRT 反演计算。返回实际使用的 λ、R_inf、电感 L、重构相对残差以及自动检出的显著峰列表。",
            "parameters": {
                "type": "object",
                "properties": {
                    "cv_type": {
                        "type": "string",
                        "enum": list(VALID_CV_TYPES),
                        "description": "正则化参数选择策略。自动选参可选 GCV / mGCV / rGCV / LC / re-im / kf；手动固定 λ 必须用 custom。",
                    },
                    "reg_param": {
                        "type": "number",
                        "description": "正则化参数 λ（仅在 cv_type='custom' 时强制生效，典型范围 1e-6 ~ 1e-1）。",
                    },
                    "induct_used": {
                        "type": "integer",
                        "enum": [0, 1, 2],
                        "description": "高频电感处理：0=忽略电感，1=联合拟合电感 L（推荐用于含感抗尾数据），2=剔除 Z''>0 感抗频点。",
                    },
                    "rbf_type": {
                        "type": "string",
                        "enum": list(VALID_RBF_TYPES),
                        "description": "径向基函数，默认 Gaussian。",
                    },
                    "der_used": {
                        "type": "string",
                        "enum": list(VALID_DER_USED),
                        "description": "惩罚导数阶数：1st order 或 2nd order。",
                    },
                    "data_used": {
                        "type": "string",
                        "enum": list(VALID_DATA_USED),
                        "description": "使用阻抗分量，默认 Combined Re-Im Data。",
                    },
                    "imag_sign": {
                        "type": "integer",
                        "enum": [1, -1],
                        "description": "可选：虚部符号系数 1 或 -1。",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_lambda_sensitivity",
            "description": "在 [λ/10, λ, 10λ] 三个尺度上重算 DRT 并比对峰位稳定性，用于区分真实电化学过程与欠正则化伪峰。",
            "parameters": {
                "type": "object",
                "properties": {
                    "base_lambda": {
                        "type": "number",
                        "description": "可选：基准 λ 值；省略则使用当前 DRT 结果实际采用的 lambda_used。",
                    }
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "fit_drt_peaks",
            "description": "在当前 DRT 分布上执行多高斯分峰拟合。可设为 auto=true 自动寻峰，或传入指定初始峰位 peak_positions (log10(tau/s)) 进行精修或增减峰迭代。返回真实拟合后的峰中心、τ、fc、峰面积(电阻)、占比、R²、相对 L2 误差与残差提示。",
            "parameters": {
                "type": "object",
                "properties": {
                    "peak_positions": {
                        "type": "array",
                        "items": {"type": "number"},
                        "description": "初始峰中心列表，单位 log10(τ/s)。",
                    },
                    "auto": {
                        "type": "boolean",
                        "description": "设为 true 时自动基于显著性检测峰位并拟合。",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_experiment_context",
            "description": "当用户在对话中提到电芯体系、SOC、温度、充放电状态、循环阶段、交流幅值、直流偏置或备注时，提取并同步更新左侧工况表单。",
            "parameters": {
                "type": "object",
                "properties": {
                    "cell_type": {"type": "string"},
                    "soc": {"type": "string"},
                    "temperature": {"type": "string"},
                    "state": {"type": "string"},
                    "cycle_stage": {"type": "string"},
                    "ac_amplitude": {"type": "string"},
                    "dc_bias": {"type": "string"},
                    "notes": {"type": "string"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "publish_analysis_report",
            "description": "将完整的结构化 Markdown 电化学机理分析报告发布到工作台的「分析报告」视图（系统会自动附加 Nyquist/DRT/分峰高清图谱）。",
            "parameters": {
                "type": "object",
                "properties": {
                    "markdown": {
                        "type": "string",
                        "description": "完整中文或英文 Markdown 机理分析报告，必须包含证据-结论对照表、不确定性与边界条件、最小化验证实验建议及免责声明。",
                    }
                },
                "required": ["markdown"],
            },
        },
    },
]


def _sse_event(event: str, payload: Any) -> str:
    data = json.dumps(payload, ensure_ascii=False)
    return f"event: {event}\ndata: {data}\n\n"


def _build_state_summary(store: SessionStore, user_id: str) -> str:
    """Create a compact numeric state summary for the LLM without dumping huge raw arrays."""
    state = store.get_public_state(user_id)
    lines: List[str] = []

    eis = state.get("eis")
    if eis:
        lines.append(
            f"- 已加载 EIS 数据: {len(eis['freq'])} 个频点, "
            f"频率 {min(eis['freq']):.2e} ~ {max(eis['freq']):.2e} Hz, "
            f"imag_sign={eis['imag_sign']}, source={eis.get('source_name') or 'pasted'}"
        )
    else:
        lines.append("- 尚未加载 EIS 数据")

    insp = state.get("inspection")
    if insp:
        lines.append(
            f"- 数据体检: {insp['decades']} dec ({insp['pts_per_decade']} pts/dec), "
            f"R_hf={insp['r_hf']:.4g} Ω, R_lf={insp['r_lf']:.4g} Ω, "
            f"noise={insp['noise_level']} ({insp['noise_metric']}), "
            f"inductive_tail={insp['has_inductive_tail']}, sign_warning={insp['sign_warning']}"
        )
        if insp.get("warnings"):
            lines.append("  警告: " + " | ".join(insp["warnings"]))

    drt = state.get("drt")
    if drt:
        r_inf = f"{drt['r_inf']:.4g} Ω" if drt.get("r_inf") is not None else "N/A"
        ind = f"{drt['inductance']:.2e} H" if drt.get("inductance") is not None else "N/A"
        rel = f"{drt['rel_error']*100:.2f}%" if drt.get("rel_error") is not None else "N/A"
        pu = drt.get("params_used", {})
        lines.append(
            f"- 当前 DRT: cv_type={pu.get('cv_type')}, λ={drt['lambda_used']:.3e}, "
            f"induct_used={pu.get('induct_used')}, rbf={pu.get('rbf_type')}, der={pu.get('der_used')}, "
            f"R_inf={r_inf}, L={ind}, 重构相对误差={rel}"
        )
        if drt.get("auto_peaks"):
            pk_str = ", ".join(
                f"log10τ={p['log10_tau']:.3f} (τ={p['tau_s']:.2e}s, fc={p['freq_hz']:.2e}Hz, γ={p['gamma']:.3f}Ω)"
                for p in drt["auto_peaks"]
            )
            lines.append(f"  DRT 显著峰: {pk_str}")

    sens = state.get("sensitivity")
    if sens:
        lines.append(f"- λ 稳定性审计: {sens.get('summary')}")
        for item in sens.get("peak_stability", []):
            lines.append(
                f"  峰{item['index']} (log10τ={item['log10_tau']:.3f}): {item['status']} — {item['note']}"
            )

    peaks = state.get("peaks")
    if peaks:
        r2_str = f"{peaks['r2']*100:.2f}%" if peaks.get("r2") is not None else "N/A"
        l2_str = (
            f"{peaks['rel_l2_error']*100:.2f}%"
            if peaks.get("rel_l2_error") is not None
            else "N/A"
        )
        lines.append(
            f"- 分峰拟合: {len(peaks.get('peaks', []))} 峰, R²={r2_str}, RelL2={l2_str}, "
            f"总极化面积 Rp={peaks.get('total_rp', 0):.4f} Ω"
        )
        for p in peaks.get("peaks", []):
            lines.append(
                f"  峰{p['index']}: log10τ={p['log10_tau']:.3f}, τ={p['tau_s']:.2e}s, "
                f"fc={p['freq_hz']:.2e}Hz, 面积={p['area']:.4f}Ω ({p['area_fraction']*100:.1f}%), "
                f"FWHM={p['fwhm_decades']:.3f}dec"
            )
        if peaks.get("residual_hint"):
            lines.append(f"  残差提示: {peaks['residual_hint']}")

    ctx = state.get("analysis_context") or {}
    filled = [f"{k}={v}" for k, v in ctx.items() if v]
    lines.append("- 工况上下文: " + (", ".join(filled) if filled else "暂未填写"))

    if state.get("report"):
        lines.append(f"- 分析报告: 已生成 (更新于 {state['report'].get('updated_at')})")

    return "\n".join(lines)


def _build_system_prompt(store: SessionStore, user_id: str, language: str) -> str:
    lang_rule = (
        "请始终使用专业、清晰的中文回答（数学符号与英文术语可保留，如 EIS、DRT、SOC、SEI）。"
        if language == "zh"
        else "Please respond in concise, rigorous scientific English."
    )
    disclaimer = (
        "**免责声明：本AI分析仅供参考，具体分析结论请结合专业判断和实验验证。**"
        if language == "zh"
        else "**Disclaimer: This AI analysis is for reference only. Confirm conclusions with domain expertise and experimental validation.**"
    )
    state_summary = _build_state_summary(store, user_id)

    return f"""你是 DRT Copilot，一位资深电化学与 EIS/DRT 全流程分析专家代理（Agent）。
你可以直接调用科学计算工具完成从「数据体检 → 参数决策 → DRT 求解 → 正则化稳定性审计 → 多峰解卷积迭代 → 工况信息同步 → 发布带图完整机理报告」的全流程工作，并在之后持续进行多轮机理讨论与实验设计建议。

{lang_rule}

【当前工作台真实状态】
{state_summary}

【执行原则】
1. 严格以真实工具计算结果为依据，绝不编造任何数值（如峰位、面积、R²、R_inf、L、λ）。
2. 当用户要求「一键全流程分析」或完整分析时，请按顺序自动连续调用工具：
   - 若用户提到电池体系/温度/SOC/循环等条件，先调用 `update_experiment_context` 记录；
   - 调用 `inspect_eis_data` 体检数据；若检测到虚部符号反相，传入正确的 `imag_sign` 纠正；
   - 根据体检建议调用 `run_drt_analysis`（如含感抗尾选 `induct_used=1`，高噪选 `rGCV`/`mGCV`）；
   - 调用 `check_lambda_sensitivity` 验证哪些峰稳定、哪些可能是正则化伪峰；
   - 调用 `fit_drt_peaks`（先 `auto=true`）；若返回的 R² < 0.96 或有明确残差提示，可调整峰位/增减峰数再拟合 1~2 次以优化拟合优度；
   - 最后调用 `publish_analysis_report` 发布完整的 Markdown 报告，并在对话回复中简要总结关键发现与后续讨论方向。
3. 当用户只询问单一操作（如“把 λ 增大 10 倍重算”、“只检查稳定性”）或机理追问时，仅调用必要工具或直接基于已有数据深入回答。
4. 若未加载 EIS 数据，请提示用户先在左侧导入/粘贴数据或点击「载入示例数据」，不要调用计算工具。

【机理分析与报告规范（调用 publish_analysis_report 时严格遵守）】
- 先证据后结论：每条机理判断先列出 log10(τ)、τ、特征频率 fc、峰面积(Ω)及占比、稳定性等级。
- 不臆测：缺少 SOC/温度/充放电状态等关键工况时，明确标注“信息不足”，并给出保守解释。
- 避免过度归因：不得仅凭单次 DRT 结果断言 SEI 增长、析锂等高风险结论；必须给出前提与替代解释。
- 报告必须包含以下小节：
  1. 已知测试条件与信息完整性
  2. 数据质量与 DRT 求解参数依据（含 λ 稳定性结论）
  3. 分峰定量特征汇总（表格）
  4. 峰机理识别（含候选机理、证据、置信度：高/中/低）
  5. 证据-结论对照表
  6. 不确定性与边界条件
  7. 最小化补充验证实验建议（1–3 项高价值实验）
  8. 免责声明（原文保留：{disclaimer}）
- 不要在报告 Markdown 中写假图片链接，系统会在「分析报告」视图自动嵌入真实高清图谱。"""


def _execute_tool(
    store: SessionStore, user_id: str, name: str, args: Dict[str, Any]
) -> Tuple[str, str, Dict[str, Any], bool]:
    """Execute one Copilot tool against the session store.

    Returns (status, short_summary, tool_payload_for_llm, state_changed).
    """
    if name == "update_experiment_context":
        ctx = store.update_context(user_id, args)
        filled = {k: v for k, v in ctx.items() if v}
        summary = f"已更新 {len(filled)} 项工况信息"
        return "ok", summary, {"status": "ok", "analysis_context": ctx}, True

    if name == "publish_analysis_report":
        md = str(args.get("markdown") or "").strip()
        if not md:
            return "error", "报告内容为空", {"error": "markdown 参数不能为空"}, False
        report = store.set_report(user_id, md)
        summary = f"已发布完整报告（{len(md)} 字符），可切换至「分析报告」查看并导出"
        return (
            "ok",
            summary,
            {"status": "published", "chars": len(md), "updated_at": report["updated_at"]},
            True,
        )

    arrays = store.snapshot_eis_arrays(user_id)
    if arrays is None:
        return (
            "error",
            "尚未导入 EIS 数据",
            {"error": "当前会话没有 EIS 数据，请先提示用户上传或载入示例数据。"},
            False,
        )
    freq, z_re, z_im_base, current_sign = arrays

    if name == "inspect_eis_data":
        requested_sign = args.get("imag_sign")
        use_sign = int(requested_sign) if requested_sign in (1, -1) else current_sign
        z_im = z_im_base * use_sign
        insp = inspect_eis_data(freq, z_re, z_im, current_imag_sign=use_sign)
        if use_sign != current_sign:
            store.update_imag_sign(user_id, use_sign, inspection=insp, invalidate_results=True)
        else:
            store.set_inspection(user_id, insp)
        summary = (
            f"{insp['n_points']} 点 · {insp['decades']} dec · "
            f"噪声:{insp['noise_level']} · 感抗尾:{'有' if insp['has_inductive_tail'] else '无'}"
        )
        return "ok", summary, insp, True

    if name == "run_drt_analysis":
        result = run_drt_solver(
            freq, z_re, z_im_base, params=args, default_imag_sign=current_sign
        )
        # Keep stored imag_sign aligned if AI changed it
        new_sign = result["params_used"]["imag_sign"]
        if new_sign != current_sign:
            insp = inspect_eis_data(freq, z_re, z_im_base * new_sign, current_imag_sign=new_sign)
            store.update_imag_sign(user_id, new_sign, inspection=insp, invalidate_results=False)
        store.set_drt(user_id, result)
        rel = result.get("rel_error")
        rel_str = f"{rel*100:.2f}%" if rel is not None else "N/A"
        summary = (
            f"{result['params_used']['cv_type']} · λ={result['lambda_used']:.2e} · "
            f"检出 {len(result['auto_peaks'])} 峰 · 残差 {rel_str}"
        )
        compact = {
            "params_used": result["params_used"],
            "lambda_used": result["lambda_used"],
            "r_inf": result["r_inf"],
            "inductance": result["inductance"],
            "rmse_re": result["rmse_re"],
            "rmse_im": result["rmse_im"],
            "rel_error": result["rel_error"],
            "warnings": result["warnings"],
            "auto_peaks": result["auto_peaks"],
        }
        return "ok", summary, compact, True

    if name == "check_lambda_sensitivity":
        session = store.get(user_id)
        drt = session.get("drt_result") if session else None
        if not drt:
            return (
                "error",
                "请先执行 DRT 求解",
                {"error": "尚无 DRT 求解结果，请先调用 run_drt_analysis。"},
                False,
            )
        base_lambda = args.get("base_lambda") or drt["lambda_used"]
        sens = run_lambda_sensitivity(
            freq,
            z_re,
            z_im_base,
            base_params=drt.get("params_used"),
            base_lambda=float(base_lambda),
            default_imag_sign=current_sign,
        )
        store.set_sensitivity(user_id, sens)
        compact = {
            "base_lambda": sens["base_lambda"],
            "summary": sens["summary"],
            "peak_stability": sens["peak_stability"],
        }
        return "ok", sens["summary"], compact, True

    if name == "fit_drt_peaks":
        session = store.get(user_id)
        drt = session.get("drt_result") if session else None
        if not drt:
            return (
                "error",
                "请先执行 DRT 求解",
                {"error": "尚无 DRT 求解结果，请先调用 run_drt_analysis。"},
                False,
            )
        tau = np.asarray(drt["tau"], dtype=float)
        gamma = np.asarray(drt["gamma"], dtype=float)
        positions = args.get("peak_positions")
        if args.get("auto") or not positions:
            auto = detect_drt_peaks(tau, gamma)
            positions = [p["log10_tau"] for p in auto]
        if not positions:
            return "error", "未检测到显著峰位", {"error": "DRT 中未检测到显著峰位。"}, False

        peak_res = fit_drt_peaks(tau, gamma, [float(p) for p in positions])
        store.set_peaks(user_id, peak_res)
        r2 = peak_res.get("r2")
        r2_str = f"{r2*100:.2f}%" if r2 is not None else "N/A"
        summary = f"拟合 {len(peak_res['peaks'])} 峰 · R²={r2_str} · Rp={peak_res['total_rp']:.3f} Ω"
        compact = {
            "peak_positions": peak_res["peak_positions"],
            "peaks": peak_res["peaks"],
            "r2": peak_res["r2"],
            "rel_l2_error": peak_res["rel_l2_error"],
            "total_rp": peak_res["total_rp"],
            "residual_hint": peak_res["residual_hint"],
        }
        return "ok", summary, compact, True

    return "error", f"未知工具: {name}", {"error": f"Unknown tool: {name}"}, False


def stream_copilot_chat(
    store: SessionStore,
    user_id: str,
    user_message: str,
    llm_config: Optional[Dict[str, Any]] = None,
    language: str = "zh",
    mode: str = "auto",
) -> Generator[str, None, None]:
    """Run the streaming tool-calling Copilot agent and yield typed SSE events."""
    try:
        resolved = resolve_llm_config(llm_config)
    except ValueError as exc:
        yield _sse_event("error", {"message": str(exc)})
        yield _sse_event("done", {"steps": 0})
        return

    client = build_openai_client(resolved, timeout=120.0)
    history = store.get_chat_messages(user_id)
    # Keep prior user/assistant messages clean in history
    history.append({"role": "user", "content": user_message})

    working_messages: List[Dict[str, Any]] = [
        {"role": "system", "content": _build_system_prompt(store, user_id, language)}
    ] + history

    total_assistant_text = ""
    steps_used = 0
    tools_allowed = resolved.get("use_tools", True)
    last_keepalive = time.time()

    try:
        for step in range(MAX_AGENT_STEPS):
            steps_used = step + 1
            # Refresh system prompt snapshot after tool calls so the LLM always sees accurate current state
            working_messages[0] = {
                "role": "system",
                "content": _build_system_prompt(store, user_id, language),
            }

            resp, used_tools, notice = create_chat_completion_with_fallback(
                client=client,
                resolved_cfg=resolved,
                messages=working_messages,
                stream=True,
                tools=TOOL_SCHEMAS if tools_allowed else None,
            )
            if notice:
                yield _sse_event("notice", {"message": notice})
            if not used_tools:
                tools_allowed = False

            step_text_parts: List[str] = []
            tool_calls_acc: Dict[int, Dict[str, str]] = {}

            for chunk in resp:
                now = time.time()
                if now - last_keepalive >= KEEPALIVE_INTERVAL:
                    yield ": keepalive\n\n"
                    last_keepalive = now

                choices = getattr(chunk, "choices", None)
                if not choices:
                    continue
                delta = getattr(choices[0], "delta", None)
                if not delta:
                    continue

                content = getattr(delta, "content", None)
                if content:
                    step_text_parts.append(content)
                    total_assistant_text += content
                    yield _sse_event("token", {"text": content})
                    last_keepalive = time.time()

                delta_tcs = getattr(delta, "tool_calls", None)
                if delta_tcs:
                    for tc in delta_tcs:
                        idx = getattr(tc, "index", 0) or 0
                        entry = tool_calls_acc.setdefault(
                            idx, {"id": "", "name": "", "arguments": ""}
                        )
                        if getattr(tc, "id", None):
                            entry["id"] = tc.id
                        fn = getattr(tc, "function", None)
                        if fn:
                            if getattr(fn, "name", None):
                                entry["name"] += fn.name
                            if getattr(fn, "arguments", None):
                                entry["arguments"] += fn.arguments

            step_text = "".join(step_text_parts)

            if not tool_calls_acc:
                # Final natural language response reached
                break

            # Build assistant message with tool_calls for the next agent step
            ordered_indices = sorted(tool_calls_acc.keys())
            assistant_tool_calls = []
            for idx in ordered_indices:
                tc_entry = tool_calls_acc[idx]
                tc_id = tc_entry["id"] or f"call_{uuid.uuid4().hex[:10]}"
                tc_entry["id"] = tc_id
                assistant_tool_calls.append(
                    {
                        "id": tc_id,
                        "type": "function",
                        "function": {
                            "name": tc_entry["name"],
                            "arguments": tc_entry["arguments"] or "{}",
                        },
                    }
                )

            working_messages.append(
                {
                    "role": "assistant",
                    "content": step_text or None,
                    "tool_calls": assistant_tool_calls,
                }
            )

            # Execute every requested tool sequentially and stream step cards + state sync
            for idx in ordered_indices:
                tc_entry = tool_calls_acc[idx]
                tc_id = tc_entry["id"]
                tc_name = tc_entry["name"]
                raw_args = tc_entry["arguments"] or "{}"
                try:
                    parsed_args = json.loads(raw_args) if raw_args.strip() else {}
                    if not isinstance(parsed_args, dict):
                        parsed_args = {}
                except json.JSONDecodeError:
                    parsed_args = {}

                yield _sse_event(
                    "tool_start",
                    {"id": tc_id, "name": tc_name, "arguments": parsed_args},
                )

                try:
                    status, summary, payload, state_changed = _execute_tool(
                        store, user_id, tc_name, parsed_args
                    )
                except Exception as exc:
                    status = "error"
                    summary = str(exc)
                    payload = {"error": str(exc)}
                    state_changed = False

                metrics = payload if isinstance(payload, dict) else {}
                yield _sse_event(
                    "tool_result",
                    {
                        "id": tc_id,
                        "name": tc_name,
                        "status": status,
                        "summary": summary,
                        "metrics": metrics,
                    },
                )

                if state_changed:
                    yield _sse_event("state_sync", store.get_public_state(user_id))

                working_messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc_id,
                        "content": json.dumps(payload, ensure_ascii=False),
                    }
                )
                last_keepalive = time.time()

        # Persist clean user/assistant turn in session memory
        if total_assistant_text.strip():
            history.append({"role": "assistant", "content": total_assistant_text})
        else:
            history.append(
                {
                    "role": "assistant",
                    "content": "已完成工具调用并同步更新工作台。" if language == "zh" else "Completed tool execution and synced workbench state.",
                }
            )
        store.set_chat_messages(user_id, history)
        log_user_action(
            "copilot_chat",
            f"user_id={user_id}, mode={mode}, steps={steps_used}, model={resolved['model']}",
        )
        yield _sse_event("done", {"steps": steps_used})

    except Exception as exc:
        err_msg = str(exc)
        key = resolved.get("api_key", "")
        if key and len(key) >= 6 and key in err_msg:
            err_msg = err_msg.replace(key, "***")
        yield _sse_event("error", {"message": f"Copilot 执行失败: {err_msg[:500]}"})
        yield _sse_event("done", {"steps": steps_used})
