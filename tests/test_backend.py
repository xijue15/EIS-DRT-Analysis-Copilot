"""Comprehensive unit & integration tests for EIS-DRT Analysis Copilot backend."""

from __future__ import annotations

import io
import json
import math
import os
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
import pytest

from server.app import create_app


def _make_synthetic_eis(
    r_inf: float = 10.0,
    r1: float = 30.0,
    tau1: float = 2e-3,
    r2: float = 60.0,
    tau2: float = 0.5,
    inductance: float = 0.0,
    n_points: int = 45,
    imag_sign: int = 1,
):
    freqs = np.logspace(5, -2, n_points)
    omega = 2.0 * np.pi * freqs
    z = (
        r_inf
        + 1j * omega * inductance
        + r1 / (1.0 + 1j * omega * tau1)
        + r2 / (1.0 + 1j * omega * tau2)
    )
    z_re = z.real
    z_im = z.imag * imag_sign
    return freqs, z_re, z_im


def _to_csv_text(freqs, z_re, z_im, header=True):
    lines = ["Freq,Z_re,Z_im"] if header else []
    for f, zr, zi in zip(freqs, z_re, z_im):
        lines.append(f"{f:.8g},{zr:.8f},{zi:.8f}")
    return "\n".join(lines)


def _parse_sse(raw: str):
    events = []
    for block in raw.split("\n\n"):
        block = block.strip()
        if not block:
            continue
        ev = "message"
        data_lines = []
        for line in block.splitlines():
            if line.startswith(":"):
                continue
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:"):
                data_lines.append(line[5:].strip())
        if data_lines:
            raw_data = "\n".join(data_lines)
            try:
                payload = json.loads(raw_data)
            except json.JSONDecodeError:
                payload = raw_data
            events.append((ev, payload))
    return events


@pytest.fixture()
def client():
    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


def test_health_and_pydrt_ready(client):
    res = client.get("/health")
    assert res.status_code == 200
    data = res.get_json()
    assert data["status"] == "ok"
    assert data["pydrt_ready"] is True


def test_upload_table_file_and_malformed_400(client):
    freqs, z_re, z_im = _make_synthetic_eis(inductance=2e-6)
    csv_text = _to_csv_text(freqs, z_re, z_im, header=True)

    # Table upload
    r1 = client.post(
        "/upload_data",
        data={"table_data": csv_text, "user_id": "test_table_u1", "imag_sign": "1"},
    )
    assert r1.status_code == 200
    d1 = r1.get_json()
    assert len(d1["freq"]) == len(freqs)
    assert d1["inspection"]["has_inductive_tail"] is True

    # File upload (with header — tests tolerant fallback)
    r2 = client.post(
        "/upload_data",
        data={
            "file": (io.BytesIO(csv_text.encode("utf-8")), "spectrum.csv"),
            "user_id": "test_file_u2",
            "imag_sign": "1",
        },
        content_type="multipart/form-data",
    )
    assert r2.status_code == 200
    assert not os.path.exists("uploads/spectrum.csv")

    # Malformed input must return 400 (never 500)
    r3 = client.post(
        "/upload_data",
        data={"table_data": "not,a,number\nabc,def,ghi", "user_id": "bad_u"},
    )
    assert r3.status_code == 400

    # Bad imag_sign returns 400
    r4 = client.post(
        "/upload_data",
        data={"table_data": csv_text, "imag_sign": "2"},
    )
    assert r4.status_code == 400


def test_inspect_detects_flipped_sign(client):
    # Pass inverted imaginary sign (capacitive arcs positive)
    freqs, z_re, z_im = _make_synthetic_eis(imag_sign=-1)
    res = client.post(
        "/upload_data",
        data={"table_data": _to_csv_text(freqs, z_re, z_im), "user_id": "flip_u", "imag_sign": "1"},
    )
    assert res.status_code == 200
    insp = res.get_json()["inspection"]
    assert insp["sign_warning"] is True
    assert insp["recommended_params"]["imag_sign"] == -1

    # Flip via /inspect_eis
    res2 = client.post("/inspect_eis", json={"user_id": "flip_u", "imag_sign": -1})
    assert res2.status_code == 200
    assert res2.get_json()["inspection"]["sign_warning"] is False


def test_full_solver_pipeline_and_peak_center_fix(client):
    tau1, tau2 = 2e-3, 0.5
    freqs, z_re, z_im = _make_synthetic_eis(r_inf=10.0, r1=30.0, tau1=tau1, r2=60.0, tau2=tau2)
    uid = "pipe_u"
    up = client.post(
        "/upload_data",
        data={"table_data": _to_csv_text(freqs, z_re, z_im), "user_id": uid, "imag_sign": "1"},
    )
    assert up.status_code == 200

    # 1) Custom fixed lambda MUST be respected
    drt_custom = client.post(
        "/drt_run",
        json={"user_id": uid, "cv_type": "custom", "reg_param": 5e-4, "induct_used": 0},
    )
    assert drt_custom.status_code == 200
    dc = drt_custom.get_json()
    assert math.isclose(dc["lambda_used"], 5e-4, rel_tol=1e-6)
    assert dc["rel_error"] < 0.05
    assert len(dc["z_fit_re"]) == len(freqs)

    # 2) Re Data mode must NOT crash on pyDRTtools 0.2 typo (entry.lambda_lambda)
    drt_re = client.post(
        "/drt_run",
        json={
            "user_id": uid,
            "cv_type": "custom",
            "reg_param": 1e-3,
            "data_used": "Re Data",
            "induct_used": 0,
        },
    )
    assert drt_re.status_code == 200
    assert len(drt_re.get_json()["gamma"]) > 10

    # 3) GCV automatic selection
    drt_gcv = client.post(
        "/drt_run",
        json={"user_id": uid, "cv_type": "GCV", "induct_used": 0},
    )
    assert drt_gcv.status_code == 200
    dg = drt_gcv.get_json()
    assert dg["rel_error"] < 0.05
    assert len(dg["auto_peaks"]) >= 2

    # 4) Lambda sensitivity audit
    sens_res = client.post("/lambda_sensitivity", json={"user_id": uid, "base_lambda": 1e-3})
    assert sens_res.status_code == 200
    sd = sens_res.get_json()
    assert len(sd["curves"]) == 3
    assert len(sd["peak_stability"]) >= 2

    # 5) Auto peak detection
    auto = client.post("/auto_peaks", json={"user_id": uid})
    assert auto.status_code == 200
    detected = auto.get_json()["peak_positions"]
    assert len(detected) >= 2
    assert abs(detected[0] - math.log10(tau1)) < 0.25
    assert abs(detected[-1] - math.log10(tau2)) < 0.25

    # 6) Peak fit with intentionally OFFSET guesses -> returned peak_positions MUST move to fitted centers
    offset_guesses = [math.log10(tau1) + 0.22, math.log10(tau2) - 0.22]
    fit = client.post(
        "/fit_peaks",
        json={"user_id": uid, "peak_positions": offset_guesses},
    )
    assert fit.status_code == 200
    fd = fit.get_json()
    assert fd["r2"] > 0.96
    # Verify fitted centers actually moved toward true peaks and do NOT just echo offset guesses
    assert abs(fd["peak_positions"][0] - offset_guesses[0]) > 0.05
    assert abs(fd["peak_positions"][0] - math.log10(tau1)) < 0.20
    assert abs(fd["peak_positions"][1] - math.log10(tau2)) < 0.20
    assert fd["initial_positions"] == sorted(offset_guesses)
    assert 20.0 < fd["areas"][0] < 40.0
    assert 45.0 < fd["areas"][1] < 75.0

    # Verify atomic persistence without calling /save_peak_data
    sess = client.get(f"/session/{uid}").get_json()
    assert sess["peaks"] is not None
    assert len(sess["peaks"]["peaks"]) == 2

    # 7) CSV exports
    exp_drt = client.post("/export_drt", json={"user_id": uid})
    assert exp_drt.status_code == 200
    assert "tau_s,log10_tau,gamma_ohm" in exp_drt.data.decode("utf-8-sig")

    exp_peaks = client.post("/export_peaks", json={"user_id": uid})
    assert exp_peaks.status_code == 200
    peaks_csv = exp_peaks.data.decode("utf-8-sig")
    assert "log10_tau" in peaks_csv and "fc_Hz" in peaks_csv and "Area_Ohm" in peaks_csv


def test_llm_status_does_not_leak_secret_and_invalid_test(client, monkeypatch):
    monkeypatch.setenv("LLM_BASE_URL", "https://example.invalid/v1")
    monkeypatch.setenv("LLM_API_KEY", "sk-super-secret-do-not-leak")
    monkeypatch.setenv("LLM_MODEL", "demo-model")

    res = client.get("/llm/status")
    assert res.status_code == 200
    text = res.get_data(as_text=True)
    assert "sk-super-secret-do-not-leak" not in text
    assert res.get_json() == {"configured": True, "model": "demo-model"}

    bad = client.post(
        "/llm/test",
        json={"llm_config": {"base_url": "ftp://invalid-scheme", "model": "m", "api_key": "k"}},
    )
    assert bad.status_code == 200
    assert bad.get_json()["ok"] is False


def _chunk_tool_call(idx, call_id, name, args_str):
    tc = SimpleNamespace(
        index=idx,
        id=call_id,
        function=SimpleNamespace(name=name, arguments=args_str),
    )
    delta = SimpleNamespace(content=None, tool_calls=[tc])
    return SimpleNamespace(choices=[SimpleNamespace(delta=delta)])


def _chunk_text(text):
    delta = SimpleNamespace(content=text, tool_calls=None)
    return SimpleNamespace(choices=[SimpleNamespace(delta=delta)])


def test_copilot_multi_tool_full_workflow(client):
    freqs, z_re, z_im = _make_synthetic_eis(r_inf=10.0, r1=25.0, tau1=3e-3, r2=55.0, tau2=0.4)
    uid = "copilot_u"
    up = client.post(
        "/upload_data",
        data={"table_data": _to_csv_text(freqs, z_re, z_im), "user_id": uid, "imag_sign": "1"},
    )
    assert up.status_code == 200

    # Mock a 5-turn streaming OpenAI agent sequence:
    # Step 1: inspect_eis_data + update_experiment_context
    # Step 2: run_drt_analysis
    # Step 3: fit_drt_peaks (auto=True)
    # Step 4: publish_analysis_report
    # Step 5: final summary text
    report_md = "## 1. 已知测试条件\nNCM811 25°C\n\n## 2. 结论\n双主导弛豫过程。\n\n**免责声明：本AI分析仅供参考，具体分析结论请结合专业判断和实验验证。**"
    turns = [
        iter([
            _chunk_tool_call(0, "c1", "inspect_eis_data", "{}"),
            _chunk_tool_call(1, "c2", "update_experiment_context", '{"cell_type":"NCM811","temperature":"25°C"}'),
        ]),
        iter([
            _chunk_tool_call(0, "c3", "run_drt_analysis", '{"cv_type":"GCV","induct_used":0}'),
        ]),
        iter([
            _chunk_tool_call(0, "c4", "fit_drt_peaks", '{"auto":true}'),
        ]),
        iter([
            _chunk_tool_call(0, "c5", "publish_analysis_report", json.dumps({"markdown": report_md}, ensure_ascii=False)),
        ]),
        iter([
            _chunk_text("已完成全流程分析"),
            _chunk_text("并发布报告。"),
        ]),
    ]
    call_counter = {"n": 0}

    def fake_create(**kwargs):
        idx = call_counter["n"]
        call_counter["n"] += 1
        return turns[idx]

    fake_openai = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=fake_create))
    )

    with patch("server.llm_client.OpenAI", return_value=fake_openai):
        resp = client.post(
            "/copilot/chat",
            json={
                "user_id": uid,
                "message": "这是NCM811 25°C数据，请完成全流程分析",
                "llm_config": {
                    "base_url": "https://mock.local/v1",
                    "api_key": "sk-mock-key-123456",
                    "model": "mock-gpt",
                    "use_tools": True,
                },
                "language": "zh",
            },
        )
        assert resp.status_code == 200
        events = _parse_sse(resp.get_data(as_text=True))

    event_names = [e[0] for e in events]
    assert "tool_start" in event_names
    assert "tool_result" in event_names
    assert "state_sync" in event_names
    assert "token" in event_names
    assert event_names[-1] == "done"

    tool_results = [p for e, p in events if e == "tool_result"]
    assert [tr["name"] for tr in tool_results] == [
        "inspect_eis_data",
        "update_experiment_context",
        "run_drt_analysis",
        "fit_drt_peaks",
        "publish_analysis_report",
    ]
    assert all(tr["status"] == "ok" for tr in tool_results)

    # Confirm final session state synced properly
    sess = client.get(f"/session/{uid}").get_json()
    assert sess["analysis_context"]["cell_type"] == "NCM811"
    assert sess["drt"] is not None
    assert sess["peaks"] is not None and sess["peaks"]["r2"] > 0.95
    assert sess["report"]["markdown"] == report_md
