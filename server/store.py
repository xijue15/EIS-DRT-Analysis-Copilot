"""Thread-safe in-memory session storage for EIS-DRT Analysis Copilot."""

from __future__ import annotations

import copy
import datetime
import threading
import time
from typing import Any, Dict, List, Optional

DEFAULT_CONTEXT: Dict[str, str] = {
    "cell_type": "",
    "soc": "",
    "temperature": "",
    "state": "",
    "cycle_stage": "",
    "ac_amplitude": "",
    "dc_bias": "",
    "notes": "",
}


def log_user_action(action: str, detail: str = "") -> None:
    """Append a non-sensitive action log entry."""
    import os

    try:
        root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        log_path = os.path.join(root_dir, "user_log.txt")
        with open(log_path, "a", encoding="utf-8") as f:
            f.write(f"{datetime.datetime.now().isoformat()} | {action} | {detail}\n")
    except OSError:
        print(f"[WARNING] Failed to write log: {action} | {detail}")


class SessionStore:
    """Thread-safe per-user session store with TTL expiration and LRU bound."""

    def __init__(self, max_users: int = 200, ttl_seconds: int = 3600) -> None:
        self._data: Dict[str, Dict[str, Any]] = {}
        self._lock = threading.RLock()
        self.max_users = max_users
        self.ttl_seconds = ttl_seconds

    def _evict_locked(self) -> None:
        now = time.time()
        expired = [
            uid
            for uid, entry in self._data.items()
            if now - entry.get("_ts", 0) > self.ttl_seconds
        ]
        for uid in expired:
            self._data.pop(uid, None)
        while len(self._data) > self.max_users:
            oldest = min(self._data, key=lambda k: self._data[k].get("_ts", 0))
            self._data.pop(oldest, None)

    def ensure(self, user_id: str) -> Dict[str, Any]:
        with self._lock:
            self._evict_locked()
            if user_id not in self._data:
                self._data[user_id] = {
                    "_ts": time.time(),
                    "eis_raw": None,
                    "inspection": None,
                    "drt_result": None,
                    "drt_history": [],
                    "sensitivity_result": None,
                    "peak_result": None,
                    "analysis_context": dict(DEFAULT_CONTEXT),
                    "charts": {
                        "eis_chart": None,
                        "drt_chart": None,
                        "peaks_chart": None,
                    },
                    "report": None,
                    "chat_messages": [],
                }
            else:
                self._data[user_id]["_ts"] = time.time()
            return self._data[user_id]

    def get(self, user_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            self._evict_locked()
            entry = self._data.get(user_id)
            if entry is not None:
                entry["_ts"] = time.time()
            return entry

    def set_eis(
        self,
        user_id: str,
        freq: Any,
        z_prime: Any,
        z_double_prime_base: Any,
        imag_sign: int,
        source_name: str = "",
        inspection: Optional[Dict[str, Any]] = None,
    ) -> None:
        with self._lock:
            session = self.ensure(user_id)
            session["eis_raw"] = {
                "freq": freq,
                "Z_prime": z_prime,
                "Z_double_prime_base": z_double_prime_base,
                "imag_sign": int(imag_sign),
                "source_name": source_name,
            }
            session["inspection"] = copy.deepcopy(inspection)
            session["drt_result"] = None
            session["drt_history"] = []
            session["sensitivity_result"] = None
            session["peak_result"] = None
            session["report"] = None
            session["_ts"] = time.time()

    def update_imag_sign(
        self,
        user_id: str,
        imag_sign: int,
        inspection: Optional[Dict[str, Any]] = None,
        invalidate_results: bool = True,
    ) -> None:
        with self._lock:
            session = self._data.get(user_id)
            if not session or not session.get("eis_raw"):
                raise KeyError("No EIS data for user")
            prev = session["eis_raw"]["imag_sign"]
            session["eis_raw"]["imag_sign"] = int(imag_sign)
            if inspection is not None:
                session["inspection"] = copy.deepcopy(inspection)
            if invalidate_results and int(imag_sign) != prev:
                session["drt_result"] = None
                session["sensitivity_result"] = None
                session["peak_result"] = None
            session["_ts"] = time.time()

    def set_inspection(self, user_id: str, inspection: Dict[str, Any]) -> None:
        with self._lock:
            session = self._data.get(user_id)
            if not session:
                raise KeyError("No session for user")
            session["inspection"] = copy.deepcopy(inspection)
            session["_ts"] = time.time()

    def set_drt(self, user_id: str, drt_result: Dict[str, Any]) -> None:
        with self._lock:
            session = self._data.get(user_id)
            if not session:
                raise KeyError("No session for user")
            session["drt_result"] = copy.deepcopy(drt_result)
            # Track compact history (last 10 solves)
            hist: List[Dict[str, Any]] = session.setdefault("drt_history", [])
            hist.append(
                {
                    "ts": datetime.datetime.now().isoformat(),
                    "params": copy.deepcopy(drt_result.get("params_used", {})),
                    "lambda_used": drt_result.get("lambda_used"),
                    "r_inf": drt_result.get("r_inf"),
                    "inductance": drt_result.get("inductance"),
                    "rel_error": drt_result.get("rel_error"),
                    "n_peaks": len(drt_result.get("auto_peaks", [])),
                }
            )
            if len(hist) > 10:
                del hist[:-10]
            # New DRT invalidates previous sensitivity and peak fit
            session["sensitivity_result"] = None
            session["peak_result"] = None
            session["_ts"] = time.time()

    def set_sensitivity(self, user_id: str, sensitivity_result: Dict[str, Any]) -> None:
        with self._lock:
            session = self._data.get(user_id)
            if not session:
                raise KeyError("No session for user")
            session["sensitivity_result"] = copy.deepcopy(sensitivity_result)
            session["_ts"] = time.time()

    def set_peaks(self, user_id: str, peak_result: Dict[str, Any]) -> None:
        with self._lock:
            session = self._data.get(user_id)
            if not session:
                raise KeyError("No session for user")
            session["peak_result"] = copy.deepcopy(peak_result)
            session["_ts"] = time.time()

    def update_context(self, user_id: str, updates: Dict[str, Any]) -> Dict[str, str]:
        with self._lock:
            session = self.ensure(user_id)
            ctx: Dict[str, str] = session.setdefault(
                "analysis_context", dict(DEFAULT_CONTEXT)
            )
            for key in DEFAULT_CONTEXT:
                if key in updates and updates[key] is not None:
                    val = str(updates[key]).strip()
                    if val != "":
                        ctx[key] = val
            session["_ts"] = time.time()
            return dict(ctx)

    def replace_context(self, user_id: str, context: Dict[str, Any]) -> Dict[str, str]:
        with self._lock:
            session = self.ensure(user_id)
            new_ctx = dict(DEFAULT_CONTEXT)
            for key in DEFAULT_CONTEXT:
                if key in context and context[key] is not None:
                    new_ctx[key] = str(context[key]).strip()
            session["analysis_context"] = new_ctx
            session["_ts"] = time.time()
            return dict(new_ctx)

    def set_charts(self, user_id: str, charts: Dict[str, Optional[str]]) -> Dict[str, Optional[str]]:
        with self._lock:
            session = self.ensure(user_id)
            existing = session.setdefault(
                "charts",
                {"eis_chart": None, "drt_chart": None, "peaks_chart": None},
            )
            for k in ("eis_chart", "drt_chart", "peaks_chart"):
                if charts.get(k):
                    existing[k] = charts[k]
            session["_ts"] = time.time()
            return dict(existing)

    def get_charts(self, user_id: str) -> Dict[str, Optional[str]]:
        with self._lock:
            session = self._data.get(user_id)
            if not session:
                return {"eis_chart": None, "drt_chart": None, "peaks_chart": None}
            return dict(
                session.get("charts")
                or {"eis_chart": None, "drt_chart": None, "peaks_chart": None}
            )

    def set_report(self, user_id: str, markdown: str) -> Dict[str, str]:
        with self._lock:
            session = self.ensure(user_id)
            report = {
                "markdown": markdown,
                "updated_at": datetime.datetime.now().isoformat(),
            }
            session["report"] = report
            session["_ts"] = time.time()
            return dict(report)

    def get_chat_messages(self, user_id: str) -> List[Dict[str, Any]]:
        with self._lock:
            session = self.ensure(user_id)
            return copy.deepcopy(session.get("chat_messages", []))

    def set_chat_messages(
        self, user_id: str, messages: List[Dict[str, Any]], max_messages: int = 40
    ) -> None:
        with self._lock:
            session = self.ensure(user_id)
            if len(messages) > max_messages:
                messages = messages[-max_messages:]
            session["chat_messages"] = copy.deepcopy(messages)
            session["_ts"] = time.time()

    def clear_chat(self, user_id: str) -> None:
        with self._lock:
            session = self._data.get(user_id)
            if session is not None:
                session["chat_messages"] = []
                session["_ts"] = time.time()

    def get_public_state(self, user_id: str) -> Dict[str, Any]:
        """Return a JSON-serializable snapshot of the session state for frontend sync."""
        with self._lock:
            session = self._data.get(user_id)
            if not session:
                return {
                    "user_id": user_id,
                    "eis": None,
                    "inspection": None,
                    "drt": None,
                    "sensitivity": None,
                    "peaks": None,
                    "analysis_context": dict(DEFAULT_CONTEXT),
                    "report": None,
                }
            eis_raw = session.get("eis_raw")
            eis_pub = None
            if eis_raw is not None:
                freq = eis_raw["freq"]
                z_re = eis_raw["Z_prime"]
                z_im = eis_raw["Z_double_prime_base"] * eis_raw["imag_sign"]
                tau = 1.0 / freq
                eis_pub = {
                    "freq": freq.tolist(),
                    "Z_prime": z_re.tolist(),
                    "Z_double_prime": z_im.tolist(),
                    "tau": tau.tolist(),
                    "imag_sign": eis_raw["imag_sign"],
                    "source_name": eis_raw.get("source_name", ""),
                }
            return {
                "user_id": user_id,
                "eis": eis_pub,
                "inspection": copy.deepcopy(session.get("inspection")),
                "drt": copy.deepcopy(session.get("drt_result")),
                "sensitivity": copy.deepcopy(session.get("sensitivity_result")),
                "peaks": copy.deepcopy(session.get("peak_result")),
                "analysis_context": copy.deepcopy(
                    session.get("analysis_context") or dict(DEFAULT_CONTEXT)
                ),
                "report": copy.deepcopy(session.get("report")),
            }

    def snapshot_eis_arrays(self, user_id: str):
        """Return copied numpy arrays (freq, z_re, z_im_base, imag_sign) or None."""
        with self._lock:
            session = self._data.get(user_id)
            if not session or not session.get("eis_raw"):
                return None
            raw = session["eis_raw"]
            return (
                raw["freq"].copy(),
                raw["Z_prime"].copy(),
                raw["Z_double_prime_base"].copy(),
                int(raw["imag_sign"]),
            )


store = SessionStore()
