import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Send,
  Settings,
  Sparkles,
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
  inspect_eis_data: { zh: '数据体检诊断', en: 'Inspect EIS Data' },
  run_drt_analysis: { zh: '求解 DRT 分布', en: 'Run DRT Analysis' },
  check_lambda_sensitivity: { zh: 'λ 稳定性审计', en: 'λ Sensitivity Audit' },
  fit_drt_peaks: { zh: '多高斯分峰拟合', en: 'Fit DRT Peaks' },
  update_experiment_context: { zh: '同步工况信息', en: 'Sync Context' },
  publish_analysis_report: { zh: '发布机理分析报告', en: 'Publish Report' },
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
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text-muted)', marginBottom: 2 }}>
                Arguments
              </div>
              <pre className="tool-pre">{JSON.stringify(step.arguments, null, 2)}</pre>
            </div>
          )}
          {step.metrics && Object.keys(step.metrics).length > 0 && (
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text-muted)', marginBottom: 2 }}>
                Result
              </div>
              <pre className="tool-pre">{JSON.stringify(step.metrics, null, 2)}</pre>
            </div>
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

  const quickChips = [
    {
      id: 'quick-full',
      label: t.quickFullWorkflow,
      primary: true,
      prompt:
        '请执行完整的 EIS-DRT 全流程分析：先体检数据并检查虚部符号与感抗尾，选择最优求解参数运行 DRT，执行 λ/10~10λ 稳定性审计，自动寻峰并迭代优化分峰拟合至高 R²，最后发布带完整证据链的机理分析报告并给出最小化验证实验建议。',
    },
    {
      id: 'quick-select',
      label: t.quickInspectAndSelect,
      prompt: '请先对当前 EIS 数据做体检诊断，根据噪声与感抗特征选择最优参数执行 DRT 求解，并解释你的选参依据。',
    },
    {
      id: 'quick-sens',
      label: t.quickSensitivity,
      prompt: '请执行 λ 稳定性审计（λ/10, λ, 10λ），告诉我哪些峰是稳定的真实过程、哪些峰可能受正则化伪峰影响。',
    },
    {
      id: 'quick-fit',
      label: t.quickAutoFit,
      prompt: '请自动检测 DRT 显著峰并执行多高斯分峰拟合；如果拟合优度不佳或残差明显，请迭代优化峰位再拟合一次。',
    },
    {
      id: 'quick-report',
      label: t.quickReport,
      prompt: '请基于当前工作台的真实计算结果，生成并发布完整的电化学机理分析报告（含证据对照表、不确定性边界与后续验证建议）。',
    },
  ];

  return (
    <aside className="copilot-panel" aria-label="DRT Copilot">
      <div className="copilot-header">
        <div className="copilot-title-wrap">
          <div className="copilot-icon">
            <Bot size={15} />
          </div>
          <div>
            <h2>{t.copilotTitle}</h2>
            <span>{t.copilotSubtitle}</span>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            className="btn btn-xs btn-danger-ghost"
            onClick={onClear}
            disabled={streaming}
            title={t.clearChatBtn}
          >
            <Trash2 size={12} />
            {t.clearChatBtn}
          </button>
        )}
      </div>

      <div className="quick-actions">
        {quickChips.map((chip) => (
          <button
            key={chip.id}
            id={chip.id}
            type="button"
            className={`chip-btn ${chip.primary ? 'primary' : ''}`}
            disabled={streaming || !hasData || !llmReady}
            onClick={() => onSend(chip.prompt, chip.primary ? 'workflow' : 'auto')}
          >
            {chip.primary && <Sparkles size={11} />}
            {chip.label}
          </button>
        ))}
      </div>

      {!llmReady && (
        <div className="copilot-banner">
          <span>{t.copilotNoLlmBanner}</span>
          <button
            type="button"
            className="btn btn-xs btn-primary"
            onClick={onOpenSettings}
          >
            <Settings size={11} />
            {t.openSettings}
          </button>
        </div>
      )}

      <div className="copilot-feed">
        {messages.length === 0 ? (
          <div className="copilot-empty">
            <div className="copilot-icon" style={{ width: 42, height: 42, borderRadius: 12 }}>
              <Sparkles size={20} />
            </div>
            <h3>{t.copilotEmptyTitle}</h3>
            <p>{t.copilotEmptyDesc}</p>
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
                      <Loader2 size={14} className="spin" />
                      <span>Thinking...</span>
                    </div>
                  )}

                  {msg.error && (
                    <div className="error-banner" style={{ padding: '7px 10px', fontSize: 11.5 }}>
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
        <textarea
          id="copilot-input"
          className="textarea"
          style={{ minHeight: 62, maxHeight: 150, fontSize: 12.5 }}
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
        <div className="composer-actions">
          <span style={{ fontSize: 10.5, color: 'var(--text-subtle)' }}>
            {lang === 'zh' ? 'Enter ↵ · Shift+Enter 换行' : 'Enter ↵ · Shift+Enter newline'}
          </span>
          {streaming ? (
            <button type="button" className="btn btn-sm btn-danger-ghost" onClick={onStop}>
              <Square size={11} />
              {t.stopBtn}
            </button>
          ) : (
            <button
              id="btn-copilot-send"
              type="submit"
              className="btn btn-sm btn-primary"
              disabled={!input.trim() || !llmReady}
            >
              <Send size={12} />
              {t.sendBtn}
            </button>
          )}
        </div>
      </form>
    </aside>
  );
};
