import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  captureChartSvgDataUri,
  detectAutoPeaks,
  downloadCsv,
  fetchHealthAndLlmStatus,
  fitPeaks,
  inspectEis,
  resetCopilotChat,
  runDrt,
  runSensitivity,
  saveCharts,
  saveContext,
  streamCopilotChat,
  uploadEisFile,
  uploadEisTable,
} from './api/client';
import { ChartsWorkspace } from './components/ChartsWorkspace';
import { CopilotPanel } from './components/CopilotPanel';
import { Header } from './components/Header';
import { LLMSettingsModal } from './components/LLMSettingsModal';
import { ReportView } from './components/ReportView';
import { SidebarControls } from './components/SidebarControls';
import { buildSampleEisCsv } from './data/sampleEis';
import { TRANSLATIONS } from './i18n/translations';
import {
  CopilotMessage,
  DRTResult,
  EISData,
  ExperimentContext,
  InspectionResult,
  Language,
  LLMConfig,
  PeakFitResult,
  SensitivityResult,
  ServerLLMStatus,
  SessionCharts,
  SessionState,
  SolverParams,
  ViewMode,
} from './types';

const LLM_STORAGE_KEY = 'drt_copilot_llm_config_v2';

const DEFAULT_SOLVER_PARAMS: SolverParams = {
  imag_sign: 1,
  cv_type: 'mGCV',
  reg_param: 1e-3,
  induct_used: 0,
  rbf_type: 'Gaussian',
  der_used: '1st order',
  data_used: 'Combined Re-Im Data',
  shape_control: 'FWHM Coefficient',
  coeff: 0.5,
};

const EMPTY_CONTEXT: ExperimentContext = {
  cell_type: '',
  soc: '',
  temperature: '',
  state: '',
  cycle_stage: '',
  ac_amplitude: '',
  dc_bias: '',
  notes: '',
};

function makeId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function loadStoredLlmConfig(): LLMConfig | null {
  try {
    const raw =
      sessionStorage.getItem(LLM_STORAGE_KEY) || localStorage.getItem(LLM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LLMConfig>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      base_url: parsed.base_url || '',
      api_key: parsed.api_key || '',
      model: parsed.model || '',
      temperature: typeof parsed.temperature === 'number' ? parsed.temperature : 0.3,
      max_tokens: parsed.max_tokens ?? null,
      enable_thinking: Boolean(parsed.enable_thinking),
      use_tools: parsed.use_tools !== false,
      storage_mode: parsed.storage_mode === 'session' ? 'session' : 'local',
    };
  } catch {
    return null;
  }
}

export const App: React.FC = () => {
  const [lang, setLang] = useState<Language>('zh');
  const t = TRANSLATIONS[lang];

  const [userId, setUserId] = useState<string>(() => makeId('user'));
  const [viewMode, setViewMode] = useState<ViewMode>('workbench');
  const [copilotOpen, setCopilotOpen] = useState(true);
  const [llmModalOpen, setLlmModalOpen] = useState(false);

  const [backendOnline, setBackendOnline] = useState(false);
  const [serverLlm, setServerLlm] = useState<ServerLLMStatus>({
    configured: false,
    model: null,
  });
  const [llmConfig, setLlmConfig] = useState<LLMConfig | null>(() => loadStoredLlmConfig());

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [eis, setEis] = useState<EISData | null>(null);
  const [inspection, setInspection] = useState<InspectionResult | null>(null);
  const [solverParams, setSolverParams] = useState<SolverParams>(DEFAULT_SOLVER_PARAMS);
  const [drt, setDrt] = useState<DRTResult | null>(null);
  const [sensitivity, setSensitivity] = useState<SensitivityResult | null>(null);
  const [peaks, setPeaks] = useState<PeakFitResult | null>(null);
  const [peakInput, setPeakInput] = useState('');
  const [context, setContext] = useState<ExperimentContext>(EMPTY_CONTEXT);
  const [report, setReport] = useState<{ markdown: string; updated_at: string } | null>(null);
  const [charts, setCharts] = useState<SessionCharts>({
    eis_chart: null,
    drt_chart: null,
    peaks_chart: null,
  });

  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const contextTimerRef = useRef<number | null>(null);

  const nyquistRef = useRef<HTMLDivElement | null>(null);
  const drtRef = useRef<HTMLDivElement | null>(null);

  const llmReady = Boolean(
    (llmConfig?.base_url && llmConfig?.model) || serverLlm.configured
  );

  // Probe backend health and optional server LLM availability on mount
  useEffect(() => {
    let active = true;
    const probe = async () => {
      try {
        const status = await fetchHealthAndLlmStatus();
        if (!active) return;
        setBackendOnline(true);
        setServerLlm(status);
      } catch {
        if (!active) return;
        setBackendOnline(false);
      }
    };
    probe();
    return () => {
      active = false;
    };
  }, []);

  // Capture crisp SVG snapshots whenever plots update in workbench view
  const captureCurrentCharts = useCallback((): SessionCharts | null => {
    if (viewMode !== 'workbench') return null;
    const eisSvg = captureChartSvgDataUri(nyquistRef.current);
    const drtSvg = captureChartSvgDataUri(drtRef.current);
    if (!eisSvg && !drtSvg) return null;
    const next: SessionCharts = {
      eis_chart: eisSvg || charts.eis_chart,
      drt_chart: drtSvg || charts.drt_chart,
      peaks_chart: drtSvg || charts.peaks_chart,
    };
    setCharts(next);
    return next;
  }, [viewMode, charts]);

  useEffect(() => {
    if (viewMode !== 'workbench' || !eis) return;
    const timer = window.setTimeout(() => {
      const captured = captureCurrentCharts();
      if (captured && (captured.eis_chart || captured.drt_chart)) {
        saveCharts(userId, captured).catch(() => {});
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [viewMode, eis, drt, peaks, sensitivity, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleViewModeChange = (mode: ViewMode) => {
    if (mode === 'report' && viewMode === 'workbench') {
      const captured = captureCurrentCharts();
      if (captured && (captured.eis_chart || captured.drt_chart)) {
        saveCharts(userId, captured).catch(() => {});
      }
    }
    setViewMode(mode);
  };

  // Persist custom LLM config per user choice (localStorage or sessionStorage)
  const handleSaveLlmConfig = (cfg: LLMConfig) => {
    setLlmConfig(cfg);
    try {
      localStorage.removeItem(LLM_STORAGE_KEY);
      sessionStorage.removeItem(LLM_STORAGE_KEY);
      const target = cfg.storage_mode === 'session' ? sessionStorage : localStorage;
      target.setItem(LLM_STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      /* ignore storage quota issues */
    }
  };

  const handleClearLlmConfig = () => {
    setLlmConfig(null);
    try {
      localStorage.removeItem(LLM_STORAGE_KEY);
      sessionStorage.removeItem(LLM_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  };

  // Sync full session snapshot pushed by Copilot Agent
  const applySessionState = useCallback((state: SessionState) => {
    if (state.eis) setEis(state.eis);
    if (state.inspection !== undefined) setInspection(state.inspection);
    if (state.drt !== undefined) {
      setDrt(state.drt);
      if (state.drt?.params_used) {
        setSolverParams((prev) => ({
          ...prev,
          ...state.drt!.params_used,
          reg_param: state.drt!.lambda_used || prev.reg_param,
        }));
      }
    }
    if (state.sensitivity !== undefined) setSensitivity(state.sensitivity);
    if (state.peaks !== undefined) {
      setPeaks(state.peaks);
      if (state.peaks?.peak_positions?.length) {
        setPeakInput(state.peaks.peak_positions.map((v) => v.toFixed(3)).join(', '));
      }
    }
    if (state.analysis_context) {
      setContext(state.analysis_context);
    }
    if (state.report) {
      setReport(state.report);
    }
  }, []);

  // Re-inspect when user flips imag_sign
  const handleSolverParamsChange = async (next: SolverParams) => {
    const signChanged = eis && next.imag_sign !== solverParams.imag_sign;
    setSolverParams(next);
    if (signChanged) {
      try {
        const res = await inspectEis(userId, next.imag_sign);
        setInspection(res.inspection);
        if (res.eis) setEis(res.eis);
        setDrt(null);
        setSensitivity(null);
        setPeaks(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleUploadFile = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const res = await uploadEisFile(file, userId, solverParams.imag_sign);
      setEis(res.eis);
      setInspection(res.inspection);
      setDrt(null);
      setSensitivity(null);
      setPeaks(null);
      setPeakInput('');
      setReport(null);
    } catch (err) {
      setError(`${t.errUpload}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePasteTable = async (text: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await uploadEisTable(text, userId, solverParams.imag_sign);
      setEis(res.eis);
      setInspection(res.inspection);
      setDrt(null);
      setSensitivity(null);
      setPeaks(null);
      setPeakInput('');
      setReport(null);
    } catch (err) {
      setError(`${t.errUpload}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSample = async () => {
    const csv = buildSampleEisCsv();
    await handlePasteTable(csv);
  };

  const handleApplyRecommended = async () => {
    if (!inspection?.recommended_params) return;
    const rec = inspection.recommended_params;
    const nextParams: SolverParams = { ...solverParams, ...rec };
    setSolverParams(nextParams);
    if (eis && rec.imag_sign !== undefined && rec.imag_sign !== eis.imag_sign) {
      try {
        const res = await inspectEis(userId, rec.imag_sign);
        setInspection(res.inspection);
        if (res.eis) setEis(res.eis);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleRunDrt = async () => {
    if (!eis) {
      setError(t.errNeedData);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runDrt(userId, solverParams);
      setDrt(res);
      setSensitivity(null);
      setPeaks(null);
      if (res.auto_peaks?.length) {
        setPeakInput(res.auto_peaks.map((p) => p.log10_tau.toFixed(3)).join(', '));
      }
    } catch (err) {
      setError(`${t.errDrt}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCheckSensitivity = async () => {
    if (!drt) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runSensitivity(userId, solverParams, drt.lambda_used);
      setSensitivity(res);
    } catch (err) {
      setError(`${t.errSens}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAutoPeaks = async () => {
    if (!drt) return;
    setBusy(true);
    setError(null);
    try {
      const res = await detectAutoPeaks(userId);
      if (res.peak_positions.length > 0) {
        setPeakInput(res.peak_positions.map((v) => v.toFixed(3)).join(', '));
      }
    } catch (err) {
      setError(`${t.errAutoPeak}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleFitPeaks = async () => {
    if (!drt) return;
    const positions = peakInput
      .split(',')
      .map((s) => parseFloat(s.trim()))
      .filter((v) => Number.isFinite(v));
    if (positions.length === 0) {
      setError(t.errPeakInput);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fitPeaks(userId, positions, drt.lambda_used);
      setPeaks(res);
      // Sync input with true fitted centers returned by backend
      setPeakInput(res.peak_positions.map((v) => v.toFixed(3)).join(', '));
    } catch (err) {
      setError(`${t.errPeakFit}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAddPeakGuess = (logTau: number) => {
    const formatted = logTau.toFixed(2);
    setPeakInput((prev) => {
      const items = prev
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (items.includes(formatted)) return prev;
      return [...items, formatted].join(', ');
    });
  };

  const handleContextChange = (next: ExperimentContext) => {
    setContext(next);
    if (contextTimerRef.current) window.clearTimeout(contextTimerRef.current);
    contextTimerRef.current = window.setTimeout(() => {
      saveContext(userId, next).catch(() => {});
    }, 350);
  };

  const handleExportDrt = async () => {
    try {
      await downloadCsv('/export_drt', 'drt_result.csv', { user_id: userId });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportPeaks = async () => {
    try {
      await downloadCsv('/export_peaks', 'peak_areas.csv', {
        user_id: userId,
        peak_positions: peaks?.peak_positions || [],
        areas: peaks?.areas || [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // Copilot Streaming Handler
  const handleCopilotSend = async (text: string, mode: 'auto' | 'workflow' | 'chat' = 'auto') => {
    if (!llmReady) {
      setLlmModalOpen(true);
      return;
    }
    if (!copilotOpen) setCopilotOpen(true);

    // Sync latest context immediately before invoking agent
    if (eis) {
      saveContext(userId, context).catch(() => {});
    }

    const userMsg: CopilotMessage = {
      id: makeId('msg'),
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    const assistantId = makeId('msg');
    const assistantMsg: CopilotMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tools: [],
      notices: [],
      timestamp: new Date().toISOString(),
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    const patchAssistant = (updater: (m: CopilotMessage) => CopilotMessage) => {
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? updater(m) : m)));
    };

    try {
      await streamCopilotChat(
        {
          userId,
          message: text,
          llmConfig: llmConfig?.base_url || llmConfig?.model ? llmConfig : null,
          language: lang,
          mode,
        },
        {
          onToolStart: (data) => {
            patchAssistant((m) => ({
              ...m,
              tools: [
                ...(m.tools || []),
                {
                  id: data.id,
                  name: data.name,
                  arguments: data.arguments || {},
                  status: 'running',
                },
              ],
            }));
          },
          onToolResult: (data) => {
            patchAssistant((m) => ({
              ...m,
              tools: (m.tools || []).map((step) =>
                step.id === data.id
                  ? {
                      ...step,
                      status: data.status,
                      summary: data.summary,
                      metrics: data.metrics,
                    }
                  : step
              ),
            }));
          },
          onStateSync: (state) => {
            applySessionState(state);
          },
          onToken: (tok) => {
            patchAssistant((m) => ({ ...m, content: m.content + tok }));
          },
          onNotice: (notice) => {
            patchAssistant((m) => ({
              ...m,
              notices: [...(m.notices || []), notice],
            }));
          },
          onError: (errMsg) => {
            patchAssistant((m) => ({ ...m, error: errMsg }));
          },
          onDone: () => {
            patchAssistant((m) => ({ ...m, streaming: false }));
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : String(err);
        patchAssistant((m) => ({ ...m, error: msg, streaming: false }));
      } else {
        patchAssistant((m) => ({ ...m, streaming: false }));
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
      patchAssistant((m) => ({ ...m, streaming: false }));
    }
  };

  const handleCopilotStop = () => {
    abortRef.current?.abort();
  };

  const handleCopilotClear = () => {
    setMessages([]);
    resetCopilotChat(userId).catch(() => {});
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setUserId(makeId('user'));
    setEis(null);
    setInspection(null);
    setSolverParams(DEFAULT_SOLVER_PARAMS);
    setDrt(null);
    setSensitivity(null);
    setPeaks(null);
    setPeakInput('');
    setContext(EMPTY_CONTEXT);
    setReport(null);
    setCharts({ eis_chart: null, drt_chart: null, peaks_chart: null });
    setMessages([]);
    setError(null);
    setViewMode('workbench');
  };

  return (
    <div className="app-shell">
      <Header
        t={t}
        lang={lang}
        onLangChange={setLang}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        hasReport={Boolean(report)}
        backendOnline={backendOnline}
        llmConfig={llmConfig}
        serverLlm={serverLlm}
        onOpenLlmModal={() => setLlmModalOpen(true)}
        copilotOpen={copilotOpen}
        onToggleCopilot={() => setCopilotOpen((o) => !o)}
        hasData={Boolean(eis)}
        onReset={handleReset}
      />

      <div className="app-body">
        <SidebarControls
          t={t}
          busy={busy || streaming}
          hasData={Boolean(eis)}
          hasDrt={Boolean(drt)}
          hasPeaks={Boolean(peaks)}
          inspection={inspection}
          solverParams={solverParams}
          onSolverParamsChange={handleSolverParamsChange}
          peakInput={peakInput}
          onPeakInputChange={setPeakInput}
          context={context}
          onContextChange={handleContextChange}
          onUploadFile={handleUploadFile}
          onPasteTable={handlePasteTable}
          onLoadSample={handleLoadSample}
          onApplyRecommended={handleApplyRecommended}
          onRunDrt={handleRunDrt}
          onCheckSensitivity={handleCheckSensitivity}
          onAutoPeaks={handleAutoPeaks}
          onFitPeaks={handleFitPeaks}
        />

        <main className="workspace">
          {viewMode === 'workbench' ? (
            <ChartsWorkspace
              t={t}
              eis={eis}
              drt={drt}
              sensitivity={sensitivity}
              peaks={peaks}
              error={error}
              onDismissError={() => setError(null)}
              onAddPeakGuess={handleAddPeakGuess}
              onExportDrt={handleExportDrt}
              onExportPeaks={handleExportPeaks}
              onLoadSample={handleLoadSample}
              nyquistContainerRef={nyquistRef}
              drtContainerRef={drtRef}
            />
          ) : (
            <ReportView
              t={t}
              report={report}
              charts={charts}
              peaks={peaks}
              hasData={Boolean(eis)}
              llmReady={llmReady}
              onGenerateReport={() => {
                setCopilotOpen(true);
                handleCopilotSend(
                  '请基于当前工作台的真实计算结果，生成并发布完整的电化学机理分析报告（含证据对照表、不确定性边界与最小化验证建议）。',
                  'auto'
                );
              }}
            />
          )}
        </main>

        {copilotOpen && (
          <CopilotPanel
            t={t}
            lang={lang}
            messages={messages}
            streaming={streaming}
            llmReady={llmReady}
            hasData={Boolean(eis)}
            onOpenSettings={() => setLlmModalOpen(true)}
            onSend={handleCopilotSend}
            onStop={handleCopilotStop}
            onClear={handleCopilotClear}
          />
        )}
      </div>

      <LLMSettingsModal
        open={llmModalOpen}
        t={t}
        currentConfig={llmConfig}
        onClose={() => setLlmModalOpen(false)}
        onSave={handleSaveLlmConfig}
        onClear={handleClearLlmConfig}
      />
    </div>
  );
};

export default App;
