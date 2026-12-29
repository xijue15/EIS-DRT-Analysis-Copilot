"""Dynamic per-request OpenAI-compatible LLM client management without persisting user secrets."""

from __future__ import annotations

import os
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

from openai import OpenAI


def get_server_llm_status() -> Dict[str, Any]:
    """Return non-sensitive status of optional server-side default LLM configuration."""
    base_url = os.getenv("LLM_BASE_URL", "").strip()
    api_key = os.getenv("LLM_API_KEY", "").strip()
    model = os.getenv("LLM_MODEL", "").strip()
    configured = bool(base_url and model and (api_key or _is_local_url(base_url)))
    return {
        "configured": configured,
        "model": model if configured else None,
    }


def _is_local_url(url: str) -> bool:
    try:
        host = (urlparse(url).hostname or "").lower()
    except Exception:
        return False
    return host in ("localhost", "127.0.0.1", "0.0.0.0", "host.docker.internal", "ollama")


def _validate_base_url(url: str) -> str:
    cleaned = url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("LLM Base URL 必须以 http:// 或 https:// 开头并包含有效主机名。")
    return cleaned


def resolve_llm_config(user_cfg: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Merge per-request user LLM config with optional server .env defaults.

    Security: never log or persist the returned api_key.
    """
    u = user_cfg if isinstance(user_cfg, dict) else {}

    user_base_url = str(u.get("base_url") or "").strip()
    user_api_key = str(u.get("api_key") or "").strip()
    user_model = str(u.get("model") or "").strip()

    env_base_url = os.getenv("LLM_BASE_URL", "").strip()
    env_api_key = os.getenv("LLM_API_KEY", "").strip()
    env_model = os.getenv("LLM_MODEL", "").strip()

    base_url = user_base_url or env_base_url
    model = user_model or env_model
    # Only fall back to env api_key if using the env base_url (prevent accidental key forwarding to a different host)
    if user_api_key:
        api_key = user_api_key
    elif not user_base_url:
        api_key = env_api_key
    elif env_base_url and user_base_url.rstrip("/") == env_base_url.rstrip("/"):
        api_key = env_api_key
    else:
        api_key = "ollama" if _is_local_url(user_base_url) else ""

    if not base_url:
        raise ValueError("未配置 LLM Base URL。请在右上角「配置模型」中填写端点地址或设置服务端环境变量。")
    base_url = _validate_base_url(base_url)

    if not model:
        raise ValueError("未配置 LLM 模型名称 (Model)。请在右上角「配置模型」中填写模型名称。")

    if not api_key:
        if _is_local_url(base_url):
            api_key = "local-no-key"
        else:
            raise ValueError("未配置 LLM API Key。请在右上角「配置模型」中填写密钥。")

    # Parse optional numeric parameters safely
    try:
        temperature = float(u.get("temperature", 0.3))
    except (TypeError, ValueError):
        temperature = 0.3
    temperature = max(0.0, min(2.0, temperature))

    raw_max_tokens = u.get("max_tokens", None)
    max_tokens: Optional[int] = None
    if raw_max_tokens not in (None, "", 0, "0"):
        try:
            parsed_mt = int(raw_max_tokens)
            if parsed_mt > 0:
                max_tokens = parsed_mt
        except (TypeError, ValueError):
            raise ValueError("max_tokens 必须为正整数或留空。")

    enable_thinking = bool(u.get("enable_thinking", False))
    use_tools = bool(u.get("use_tools", True))

    return {
        "base_url": base_url,
        "api_key": api_key,
        "model": model,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "enable_thinking": enable_thinking,
        "use_tools": use_tools,
        "source": "custom" if (user_base_url or user_api_key or user_model) else "server",
    }


def build_openai_client(resolved_cfg: Dict[str, Any], timeout: float = 120.0) -> OpenAI:
    """Create a short-lived OpenAI-compatible client for a single request."""
    return OpenAI(
        base_url=resolved_cfg["base_url"],
        api_key=resolved_cfg["api_key"],
        timeout=timeout,
        max_retries=1,
    )


def create_chat_completion_with_fallback(
    client: OpenAI,
    resolved_cfg: Dict[str, Any],
    messages: List[Dict[str, Any]],
    stream: bool = True,
    tools: Optional[List[Dict[str, Any]]] = None,
    tool_choice: Optional[str] = None,
    timeout: float = 120.0,
) -> Tuple[Any, bool, Optional[str]]:
    """Call chat.completions.create with compatibility fallbacks.

    Returns (response, used_tools, notice_message).
    """
    params: Dict[str, Any] = {
        "model": resolved_cfg["model"],
        "messages": messages,
        "stream": stream,
        "temperature": resolved_cfg["temperature"],
    }
    if resolved_cfg.get("max_tokens"):
        params["max_tokens"] = resolved_cfg["max_tokens"]

    extra_body: Optional[Dict[str, Any]] = None
    if resolved_cfg.get("enable_thinking"):
        extra_body = {"chat_template_kwargs": {"enable_thinking": True}}

    with_tools = bool(tools and resolved_cfg.get("use_tools", True))
    if with_tools:
        params["tools"] = tools
        if tool_choice:
            params["tool_choice"] = tool_choice

    notice: Optional[str] = None

    try:
        kwargs = dict(params)
        if extra_body is not None:
            kwargs["extra_body"] = extra_body
        resp = client.chat.completions.create(**kwargs, timeout=timeout)
        return resp, with_tools, notice
    except Exception as first_err:
        # 1) Retry without extra_body if it was sent
        if extra_body is not None:
            try:
                resp = client.chat.completions.create(**params, timeout=timeout)
                return resp, with_tools, "当前端点不支持 thinking extra_body 参数，已自动回退标准请求。"
            except Exception as second_err:
                first_err = second_err

        # 2) Retry without max_tokens if the server rejected token limits
        if "max_tokens" in params:
            err_low = str(first_err).lower()
            if "max_tokens" in err_low or "token" in err_low or "400" in err_low:
                retry_params = {k: v for k, v in params.items() if k != "max_tokens"}
                try:
                    resp = client.chat.completions.create(**retry_params, timeout=timeout)
                    return resp, with_tools, "当前端点拒绝指定的 max_tokens，已自动移除该参数。"
                except Exception as third_err:
                    first_err = third_err

        # 3) Retry without tools if the model/provider does not support function calling
        if with_tools:
            retry_params = {
                k: v for k, v in params.items() if k not in ("tools", "tool_choice")
            }
            resp = client.chat.completions.create(**retry_params, timeout=timeout)
            return (
                resp,
                False,
                "当前模型/端点不支持 Function Calling 工具调用，已自动降级为基于当前工作台状态的对话分析模式。",
            )

        raise first_err


def test_llm_connection(user_cfg: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Perform a lightweight connectivity & auth probe against an OpenAI-compatible endpoint."""
    try:
        resolved = resolve_llm_config(user_cfg)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}

    t0 = time.perf_counter()
    try:
        client = build_openai_client(resolved, timeout=25.0)
        resp = client.chat.completions.create(
            model=resolved["model"],
            messages=[{"role": "user", "content": "Reply with OK"}],
            max_tokens=8,
            temperature=0.0,
            stream=False,
        )
        latency_ms = int(round((time.perf_counter() - t0) * 1000))
        reply = ""
        if resp and getattr(resp, "choices", None):
            msg = resp.choices[0].message
            reply = (getattr(msg, "content", None) or "").strip()
        return {
            "ok": True,
            "model": resolved["model"],
            "source": resolved["source"],
            "latency_ms": latency_ms,
            "message": f"连接成功 ({latency_ms} ms)" + (f" — {reply[:40]}" if reply else ""),
        }
    except Exception as exc:
        latency_ms = int(round((time.perf_counter() - t0) * 1000))
        # Ensure we never echo API keys if an upstream exception string somehow includes a token
        err_msg = str(exc)
        key = resolved.get("api_key", "")
        if key and len(key) >= 6 and key in err_msg:
            err_msg = err_msg.replace(key, "***")
        return {
            "ok": False,
            "model": resolved["model"],
            "latency_ms": latency_ms,
            "error": err_msg[:400],
        }
