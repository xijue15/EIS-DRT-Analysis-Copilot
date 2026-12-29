import React from 'react';
import {
  BarChart3,
  Bot,
  FileText,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Language, LLMConfig, ServerLLMStatus, ViewMode } from '../types';

interface HeaderProps {
  t: Translations;
  lang: Language;
  onLangChange: (lang: Language) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  hasReport: boolean;
  backendOnline: boolean;
  llmConfig: LLMConfig | null;
  serverLlm: ServerLLMStatus;
  onOpenLlmModal: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  hasData: boolean;
  onReset: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  t,
  lang,
  onLangChange,
  viewMode,
  onViewModeChange,
  hasReport,
  backendOnline,
  llmConfig,
  serverLlm,
  onOpenLlmModal,
  copilotOpen,
  onToggleCopilot,
  hasData,
  onReset,
}) => {
  const hasCustom = Boolean(llmConfig?.base_url && llmConfig?.model);
  const llmChipClass = hasCustom
    ? 'ok'
    : serverLlm.configured
    ? 'ok'
    : 'warn';
  const llmLabel = hasCustom
    ? llmConfig!.model
    : serverLlm.configured
    ? serverLlm.model || t.llmServerDefault
    : t.llmUnconfigured;

  return (
    <header className="app-header">
      <div className="header-left">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <BarChart3 size={17} />
          </div>
          <h1 className="brand-title">
            {t.brandTitle} <span>{t.brandAccent}</span>
          </h1>
        </div>

        <div className="segmented" role="tablist" aria-label="Workspace view">
          <button
            id="tab-workbench"
            type="button"
            role="tab"
            aria-selected={viewMode === 'workbench'}
            className={`segmented-btn ${viewMode === 'workbench' ? 'active' : ''}`}
            onClick={() => onViewModeChange('workbench')}
          >
            <BarChart3 size={13} />
            {t.workbenchTab}
          </button>
          <button
            id="tab-report"
            type="button"
            role="tab"
            aria-selected={viewMode === 'report'}
            className={`segmented-btn ${viewMode === 'report' ? 'active' : ''}`}
            onClick={() => onViewModeChange('report')}
          >
            <FileText size={13} />
            {t.reportTab}
            {hasReport && <span className="mini-badge">{t.reportReady}</span>}
          </button>
        </div>
      </div>

      <div className="header-right">
        <span
          className={`status-chip ${backendOnline ? 'ok' : 'err'}`}
          title={backendOnline ? t.backendOnline : t.backendOffline}
        >
          <span className="status-dot" />
          {backendOnline ? t.backendOnline : t.backendOffline}
        </span>

        <button
          id="btn-llm-settings"
          type="button"
          className={`btn btn-sm ${llmChipClass === 'warn' ? 'btn-outline-accent' : ''}`}
          onClick={onOpenLlmModal}
          title={t.llmModalTitle}
        >
          <Settings size={13} />
          <span className="mono" style={{ maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {llmLabel}
          </span>
        </button>

        <div className="segmented" role="group" aria-label="Language">
          <button
            id="btn-lang-zh"
            type="button"
            className={`segmented-btn ${lang === 'zh' ? 'active' : ''}`}
            onClick={() => onLangChange('zh')}
          >
            中
          </button>
          <button
            id="btn-lang-en"
            type="button"
            className={`segmented-btn ${lang === 'en' ? 'active' : ''}`}
            onClick={() => onLangChange('en')}
          >
            EN
          </button>
        </div>

        <button
          id="btn-toggle-copilot"
          type="button"
          className={`btn btn-sm ${copilotOpen ? 'btn-dark' : ''}`}
          onClick={onToggleCopilot}
        >
          <Bot size={13} />
          {t.copilotToggle}
        </button>

        {hasData && (
          <button
            id="btn-reset-session"
            type="button"
            className="btn btn-sm btn-danger-ghost"
            onClick={onReset}
            title={t.resetBtn}
          >
            <RotateCcw size={13} />
            {t.resetBtn}
          </button>
        )}
      </div>
    </header>
  );
};
