import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { CopilotMessage, ToolStep } from '../types';

interface CopilotPanelProps {
  t: Translations;
  lang: 'zh' | 'en';
  messages: CopilotMessage[];
  streaming: boolean;
  llmReady: boolean;
  hasData: boolean;
  onOpenSettings: () => void;
  onSend: (text: string, mode?: 'auto' | 'workflow' | 'chat') => void;
  onStop: () => void;
  onClear: () => void;
}

const TOOL_LABELS: Record<string, { zh: string; en: string }> = {
  inspect_eis_data: { zh: '数据体检', en: 'Inspect EIS' },
  run_drt_analysis: { zh: '求解 DRT', en: 'Run DRT' },
  check_lambda_sensitivity: { zh: 'λ 稳定性', en: 'λ Stability' },
  fit_drt_peaks: { zh: '分峰拟合', en: 'Fit Peaks' },
  update_experiment_context: { zh: '同步工况', en: 'Sync Context' },
  publish_analysis_report: { zh: '发布报告', en: 'Publish Report' },
};

const ToolStepCard: React.FC<{ step: ToolStep; lang: 'zh' | 'en' }> = ({ step, lang }) => {
  const [expanded, setExpanded] = useState(false);
  const label = TOOL_LABELS[step.name]?.[lang] || step.name;

  return (
    <div className={`tool-card ${step.status}`}>
      <button
        type="button"
        className="tool-card-head"
        onClick={() => setExpanded((e) => !e)}
      >
        <span className="tool-card-left">
          {step.status === 'running' ? (
            <Loader2 size={13} className="spin" style={{ color: 'var(--accent)', flexShrink: 0 }} />
          ) : step.status === 'ok' ? (
            <CheckCircle2 size={13} style={{ color: 'var(--emerald)', flexShrink: 0 }} />
          ) : (
            <AlertCircle size={13} style={{ color: 'var(--rose)', flexShrink: 0 }} />
          )}
          <span className="tool-name">{label}</span>
          {step.summary && <span className="tool-summary-inline">{step.summary}</span>}
        </span>
        {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>

      {expanded && (
        <div className="tool-card-body">
          {Object.keys(step.arguments || {}).length > 0 && (
            <pre className="tool-pre">{JSON.stringify(step.arguments, null, 2)}</pre>
          )}
          {step.metrics && Object.keys(step.metrics).length > 0 && (
            <pre className="tool-pre">{JSON.stringify(step.metrics, null, 2)}</pre>
          )}
        </div>
      )}
    </div>
  );
};

export const CopilotPanel: React.FC<CopilotPanelProps> = ({
  t,
  lang,
  messages,
  streaming,
  llmReady,
  hasData,
  onOpenSettings,
  onSend,
  onStop,
  onClear,
}) => {
  const [input, setInput] = useState('');
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput('');
    onSend(trimmed, 'auto');
  };

  const starters = [
    {
      id: 'quick-full',
      label: t.starterFullWorkflow,
      primary: true,
      mode: 'workflow' as const,
      prompt:
        '请执行完整的 EIS-DRT 全流程分析：先体检数据并检查虚部符号与感抗尾，选择最优求解参数运行 DRT，执行 λ/10~10λ 稳定性审计，自动寻峰并迭代优化分峰拟合至高 R²，最后发布带完整证据链的机理分析报告并给出最小化验证实验建议。',
    },
    {
      id: 'quick-select',
      label: t.starterAutoDrt,
      primary: false,
      mode: 'auto' as const,
      prompt: '请先对当前 EIS 数据做体检诊断，根据噪声与感抗特征选择最优参数执行 DRT 求解，并简要说明选参依据。',
    },
    {
      id: 'quick-report',
      label: t.starterReport,
      primary: false,
      mode: 'auto' as const,
      prompt: '请基于当前工作台的真实计算结果，生成并发布完整的电化学机理分析报告（含证据对照表、不确定性边界与后续验证建议）。',
    },
  ];

  return (
    <aside className="copilot-panel" aria-label="DRT Copilot">
      <div className="copilot-header">
        <div className="copilot-title-wrap">
          <div className="copilot-icon">
            <Bot size={14} />
          </div>
          <h2>{t.copilotTitle}</h2>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            className="link-btn muted"
            onClick={onClear}
            disabled={streaming}
            title={t.clearChatBtn}
          >
            <Trash2 size={12} />
            {t.clearChatBtn}
          </button>
        )}
      </div>

      <div className="copilot-feed">
        {messages.length === 0 ? (
          <div className="copilot-empty">
            <div className="copilot-starters">
              {starters.map((item) => (
                <button
                  key={item.id}
                  id={item.id}
                  type="button"
                  className={`starter-btn ${item.primary ? 'primary' : ''}`}
                  disabled={streaming || !hasData || !llmReady}
                  onClick={() => onSend(item.prompt, item.mode)}
                >
                  <span>{item.label}</span>
                  <ArrowRight size={13} />
                </button>
              ))}
            </div>
            {!llmReady && (
              <button
                type="button"
                className="copilot-setup-link"
                onClick={onOpenSettings}
              >
                {t.setupLlmLink}
              </button>
            )}
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`chat-msg ${msg.role}`}>
              {msg.role === 'user' ? (
                <div className="user-bubble">{msg.content}</div>
              ) : (
                <div className="assistant-block">
                  {msg.tools && msg.tools.length > 0 && (
                    <div className="tool-steps">
                      {msg.tools.map((step) => (
                        <ToolStepCard key={step.id} step={step} lang={lang} />
                      ))}
                    </div>
                  )}

                  {msg.notices &&
                    msg.notices.map((n, idx) => (
                      <div key={idx} className="notice-line">
                        {n}
                      </div>
                    ))}

                  {msg.content && (
                    <div className="assistant-markdown">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                    </div>
                  )}

                  {msg.streaming && !msg.content && (!msg.tools || msg.tools.length === 0) && (
                    <div
                      className="assistant-markdown"
                      style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)' }}
                    >
                      <Loader2 size={13} className="spin" />
                      <span>...</span>
                    </div>
                  )}

                  {msg.error && (
                    <div className="error-banner" style={{ margin: 0, padding: '7px 10px', fontSize: 11.5 }}>
                      <span>{msg.error}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={feedEndRef} />
      </div>

      <form className="copilot-composer" onSubmit={handleSubmit}>
        <div className="composer-box">
          <textarea
            id="copilot-input"
            className="composer-input"
            rows={2}
            placeholder={t.copilotPlaceholder}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />
          {streaming ? (
            <button
              type="button"
              className="composer-send-btn stop"
              onClick={onStop}
              aria-label={t.stopBtn}
              title={t.stopBtn}
            >
              <Square size={12} />
            </button>
          ) : (
            <button
              id="btn-copilot-send"
              type="submit"
              className="composer-send-btn"
              disabled={!input.trim() || !llmReady}
              aria-label={t.sendBtn}
              title={t.sendBtn}
            >
              <Send size={13} />
            </button>
          )}
        </div>
      </form>
    </aside>
  );
};
