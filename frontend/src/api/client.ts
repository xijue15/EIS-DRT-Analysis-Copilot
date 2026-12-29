import {
  DRTResult,
  EISData,
  ExperimentContext,
  InspectionResult,
  LLMConfig,
  PeakFitResult,
  SensitivityResult,
  ServerLLMStatus,
  SessionCharts,
  SessionState,
  SolverParams,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

async function handleJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : text || `HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return parsed as T;
}

export async function fetchHealthAndLlmStatus(): Promise<ServerLLMStatus> {
  const [healthRes, llmRes] = await Promise.all([
    fetch(`${API_BASE}/health`),
    fetch(`${API_BASE}/llm/status`),
  ]);
  const health = await handleJsonResponse<{ pydrt_ready: boolean; pydrt_error?: string | null }>(healthRes);
  const llm = await handleJsonResponse<{ configured: boolean; model: string | null }>(llmRes);
  return {
    configured: llm.configured,
    model: llm.model,
    pydrt_ready: health.pydrt_ready,
    pydrt_error: health.pydrt_error,
  };
}

export async function testLlmConfig(
  llm_config: Partial<LLMConfig>
): Promise<{ ok: boolean; model?: string; latency_ms?: number; message?: string; error?: string }> {
  const res = await fetch(`${API_BASE}/llm/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ llm_config }),
  });
  return handleJsonResponse(res);
}

export async function uploadEisFile(
  file: File,
  userId: string,
  imagSign: number
): Promise<{ eis: EISData; inspection: InspectionResult; user_id: string }> {
  const form = new FormData();
  form.append('file', file);
  form.append('user_id', userId);
  form.append('imag_sign', String(imagSign));
  const res = await fetch(`${API_BASE}/upload_data`, { method: 'POST', body: form });
  const data = await handleJsonResponse<{
    user_id: string;
    Z_prime: number[];
    Z_double_prime: number[];
    tau: number[];
    freq: number[];
    imag_sign: number;
    source_name?: string;
    inspection: InspectionResult;
  }>(res);
  return {
    user_id: data.user_id,
    eis: {
      freq: data.freq,
      Z_prime: data.Z_prime,
      Z_double_prime: data.Z_double_prime,
      tau: data.tau,
      imag_sign: data.imag_sign,
      source_name: data.source_name,
    },
    inspection: data.inspection,
  };
}

export async function uploadEisTable(
  tableData: string,
  userId: string,
  imagSign: number
): Promise<{ eis: EISData; inspection: InspectionResult; user_id: string }> {
  const form = new FormData();
  form.append('table_data', tableData);
  form.append('user_id', userId);
  form.append('imag_sign', String(imagSign));
  const res = await fetch(`${API_BASE}/upload_data`, { method: 'POST', body: form });
  const data = await handleJsonResponse<{
    user_id: string;
    Z_prime: number[];
    Z_double_prime: number[];
    tau: number[];
    freq: number[];
    imag_sign: number;
    source_name?: string;
    inspection: InspectionResult;
  }>(res);
  return {
    user_id: data.user_id,
    eis: {
      freq: data.freq,
      Z_prime: data.Z_prime,
      Z_double_prime: data.Z_double_prime,
      tau: data.tau,
      imag_sign: data.imag_sign,
      source_name: data.source_name,
    },
    inspection: data.inspection,
  };
}

export async function inspectEis(
  userId: string,
  imagSign?: number
): Promise<{ inspection: InspectionResult; eis?: EISData }> {
  const res = await fetch(`${API_BASE}/inspect_eis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, imag_sign: imagSign }),
  });
  return handleJsonResponse(res);
}

export async function runDrt(userId: string, params: SolverParams): Promise<DRTResult> {
  const res = await fetch(`${API_BASE}/drt_run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, ...params }),
  });
  return handleJsonResponse<DRTResult>(res);
}

export async function runSensitivity(
  userId: string,
  params: SolverParams,
  baseLambda?: number
): Promise<SensitivityResult> {
  const res = await fetch(`${API_BASE}/lambda_sensitivity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, base_lambda: baseLambda, ...params }),
  });
  return handleJsonResponse<SensitivityResult>(res);
}

export async function detectAutoPeaks(
  userId: string
): Promise<{ peaks: { log10_tau: number }[]; peak_positions: number[] }> {
  const res = await fetch(`${API_BASE}/auto_peaks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId }),
  });
  return handleJsonResponse(res);
}

export async function fitPeaks(
  userId: string,
  peakPositions: number[],
  regParam: number
): Promise<PeakFitResult> {
  const res = await fetch(`${API_BASE}/fit_peaks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: userId,
      peak_positions: peakPositions,
      reg_param: regParam,
    }),
  });
  return handleJsonResponse<PeakFitResult>(res);
}

export async function saveContext(
  userId: string,
  analysisContext: ExperimentContext
): Promise<void> {
  const res = await fetch(`${API_BASE}/context`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, analysis_context: analysisContext }),
  });
  if (!res.ok) {
    throw new Error(await res.text());
  }
}

export async function saveCharts(userId: string, charts: SessionCharts): Promise<void> {
  await fetch(`${API_BASE}/save_charts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, ...charts }),
  });
}

export async function downloadCsv(
  endpoint: '/export_drt' | '/export_peaks',
  filename: string,
  payload: Record<string, unknown>
): Promise<void> {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await res.text());
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function resetCopilotChat(userId: string): Promise<void> {
  await fetch(`${API_BASE}/copilot/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId }),
  });
}

export interface CopilotSSECallbacks {
  onToolStart?: (data: { id: string; name: string; arguments: Record<string, unknown> }) => void;
  onToolResult?: (data: {
    id: string;
    name: string;
    status: 'ok' | 'error';
    summary: string;
    metrics?: Record<string, unknown>;
  }) => void;
  onStateSync?: (state: SessionState) => void;
  onToken?: (text: string) => void;
  onNotice?: (message: string) => void;
  onError?: (message: string) => void;
  onDone?: (data: { steps: number }) => void;
}

export async function streamCopilotChat(
  params: {
    userId: string;
    message: string;
    llmConfig: Partial<LLMConfig> | null;
    language: 'zh' | 'en';
    mode?: 'auto' | 'workflow' | 'chat';
  },
  callbacks: CopilotSSECallbacks,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`${API_BASE}/copilot/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({
      user_id: params.userId,
      message: params.message,
      llm_config: params.llmConfig,
      language: params.language,
      mode: params.mode || 'auto',
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    let message = errText || `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed && parsed.error) message = String(parsed.error);
    } catch {
      /* keep raw */
    }
    throw new Error(message);
  }

  if (!res.body) {
    throw new Error('ReadableStream not supported in this browser.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchBlock = (block: string) => {
    if (!block.trim()) return;
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const rawLine of block.split(/\r?\n/)) {
      if (rawLine.startsWith(':')) continue; // keepalive comment
      if (rawLine.startsWith('event:')) {
        eventName = rawLine.slice(6).trim();
      } else if (rawLine.startsWith('data:')) {
        dataLines.push(rawLine.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let payload: unknown = rawData;
    try {
      payload = JSON.parse(rawData);
    } catch {
      /* string payload */
    }

    switch (eventName) {
      case 'tool_start':
        callbacks.onToolStart?.(payload as { id: string; name: string; arguments: Record<string, unknown> });
        break;
      case 'tool_result':
        callbacks.onToolResult?.(
          payload as {
            id: string;
            name: string;
            status: 'ok' | 'error';
            summary: string;
            metrics?: Record<string, unknown>;
          }
        );
        break;
      case 'state_sync':
        callbacks.onStateSync?.(payload as SessionState);
        break;
      case 'token':
        if (payload && typeof payload === 'object' && 'text' in payload) {
          callbacks.onToken?.(String((payload as { text: unknown }).text));
        } else {
          callbacks.onToken?.(String(payload));
        }
        break;
      case 'notice':
        if (payload && typeof payload === 'object' && 'message' in payload) {
          callbacks.onNotice?.(String((payload as { message: unknown }).message));
        }
        break;
      case 'error':
        if (payload && typeof payload === 'object' && 'message' in payload) {
          callbacks.onError?.(String((payload as { message: unknown }).message));
        } else {
          callbacks.onError?.(String(payload));
        }
        break;
      case 'done':
        callbacks.onDone?.((payload as { steps: number }) || { steps: 0 });
        break;
      default:
        break;
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      if (buffer.trim()) dispatchBlock(buffer);
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() || '';
    for (const part of parts) {
      dispatchBlock(part);
    }
  }
}

/**
 * Serialize a Recharts <svg class="recharts-surface"> inside a container element
 * into a self-contained SVG data URI suitable for embedding in Report View and HTML exports.
 */
export function captureChartSvgDataUri(container: HTMLElement | null): string | null {
  if (!container) return null;
  const svg = container.querySelector('svg.recharts-surface') as SVGSVGElement | null;
  if (!svg) return null;

  const rect = svg.getBoundingClientRect();
  const width = Math.max(Math.round(rect.width), 600);
  const height = Math.max(Math.round(rect.height), 320);

  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  if (!clone.getAttribute('viewBox')) {
    clone.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }

  // Insert solid white background rect so exported SVG/HTML looks crisp
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', '0');
  bg.setAttribute('y', '0');
  bg.setAttribute('width', String(width));
  bg.setAttribute('height', String(height));
  bg.setAttribute('fill', '#ffffff');
  clone.insertBefore(bg, clone.firstChild);

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(clone);
  const encoded = btoa(unescape(encodeURIComponent(svgString)));
  return `data:image/svg+xml;base64,${encoded}`;
}
