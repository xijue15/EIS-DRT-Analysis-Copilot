import React from 'react';
import { BarChart3, Bot, Settings } from 'lucide-react';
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
  const llmUnset = !hasCustom && !serverLlm.configured;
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

        <nav className="header-tabs" role="tablist" aria-label="Workspace view">
          <button
            id="tab-workbench"
            type="button"
            role="tab"
            aria-selected={viewMode === 'workbench'}
            className={`header-tab ${viewMode === 'workbench' ? 'active' : ''}`}
            onClick={() => onViewModeChange('workbench')}
          >
            {t.workbenchTab}
          </button>
          <button
            id="tab-report"
            type="button"
            role="tab"
            aria-selected={viewMode === 'report'}
            className={`header-tab ${viewMode === 'report' ? 'active' : ''}`}
            onClick={() => onViewModeChange('report')}
          >
            {t.reportTab}
            {hasReport && <span className="tab-ready-dot" title={t.reportReady} />}
          </button>
        </nav>
      </div>

      <div className="header-right">
        <div className="segmented" role="group" aria-label="Language">
          <button
            id="btn-lang-en"
            type="button"
            className={`segmented-btn ${lang === 'en' ? 'active' : ''}`}
            onClick={() => onLangChange('en')}
          >
            EN
          </button>
          <button
            id="btn-lang-zh"
            type="button"
            className={`segmented-btn ${lang === 'zh' ? 'active' : ''}`}
            onClick={() => onLangChange('zh')}
          >
            中
          </button>
        </div>

        <button
          id="btn-llm-settings"
          type="button"
          className={`llm-trigger ${llmUnset ? 'unset' : ''}`}
          onClick={onOpenLlmModal}
          title={t.llmModalTitle}
        >
          <Settings size={13} />
          <span className="llm-trigger-label mono">{llmLabel}</span>
        </button>

        <button
          id="btn-toggle-copilot"
          type="button"
          className={`btn btn-sm ${copilotOpen ? 'btn-soft-accent' : ''}`}
          onClick={onToggleCopilot}
        >
          <Bot size={13} />
          {t.copilotToggle}
        </button>

        {hasData && (
          <button
            id="btn-reset-session"
            type="button"
            className="btn btn-sm"
            onClick={onReset}
            title={t.resetBtn}
          >
            {t.resetBtn}
          </button>
        )}

        <span className="header-divider" aria-hidden="true" />

        <span
          className={`system-status ${backendOnline ? '' : 'err'}`}
          title={backendOnline ? t.backendOnline : t.backendOffline}
        >
          <span className="system-status-dot" />
          {backendOnline ? t.backendOnline : t.backendOffline}
        </span>
      </div>
    </header>
  );
};
