import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  X,
} from 'lucide-react';
import { testLlmConfig } from '../api/client';
import { Translations } from '../i18n/translations';
import { LLMConfig, StorageMode } from '../types';

interface LLMSettingsModalProps {
  open: boolean;
  t: Translations;
  currentConfig: LLMConfig | null;
  onClose: () => void;
  onSave: (cfg: LLMConfig) => void;
  onClear: () => void;
}

interface Preset {
  label: string;
  base_url: string;
  model: string;
  enable_thinking?: boolean;
  use_tools?: boolean;
}

const PRESETS: Preset[] = [
  { label: 'OpenAI', base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini', use_tools: true },
  { label: 'DeepSeek', base_url: 'https://api.deepseek.com/v1', model: 'deepseek-chat', use_tools: true },
  { label: 'Qwen (DashScope)', base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', use_tools: true },
  { label: 'OpenRouter', base_url: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', use_tools: true },
  { label: 'Ollama (Local)', base_url: 'http://localhost:11434/v1', model: 'qwen2.5:14b', use_tools: true },
  { label: 'vLLM (Local)', base_url: 'http://localhost:8000/v1', model: 'default', use_tools: true },
];

const DEFAULT_FORM: LLMConfig = {
  base_url: '',
  api_key: '',
  model: '',
  temperature: 0.3,
  max_tokens: null,
  enable_thinking: false,
  use_tools: true,
  storage_mode: 'local',
};

export const LLMSettingsModal: React.FC<LLMSettingsModalProps> = ({
  open,
  t,
  currentConfig,
  onClose,
  onSave,
  onClear,
}) => {
  const [form, setForm] = useState<LLMConfig>(currentConfig || DEFAULT_FORM);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setForm(currentConfig || DEFAULT_FORM);
      setTestResult(null);
      setShowKey(false);
    }
  }, [open, currentConfig]);

  if (!open) return null;

  const applyPreset = (p: Preset) => {
    setForm((prev) => ({
      ...prev,
      base_url: p.base_url,
      model: p.model,
      enable_thinking: p.enable_thinking ?? false,
      use_tools: p.use_tools ?? true,
    }));
    setTestResult(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testLlmConfig(form);
      if (res.ok) {
        setTestResult({ ok: true, text: res.message || `OK (${res.latency_ms} ms)` });
      } else {
        setTestResult({ ok: false, text: res.error || 'Connection failed' });
      }
    } catch (err) {
      setTestResult({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...form,
      base_url: form.base_url.trim(),
      api_key: form.api_key.trim(),
      model: form.model.trim(),
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="llm-modal-title">
      <div className="modal">
        <div className="modal-header">
          <div>
            <h2 id="llm-modal-title">{t.llmModalTitle}</h2>
            <p>{t.llmModalSub}</p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-danger-ghost"
            onClick={onClose}
            aria-label={t.cancelBtn}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div className="modal-body">
            <div className="field">
              <span className="field-label">{t.presetsLabel}</span>
              <div className="preset-row">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="chip-btn"
                    onClick={() => applyPreset(p)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="llm-base-url">{t.baseUrlLabel}</label>
              <input
                id="llm-base-url"
                type="url"
                className="input mono"
                placeholder="https://api.openai.com/v1"
                value={form.base_url}
                onChange={(e) => setForm((f) => ({ ...f, base_url: e.target.value }))}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="llm-api-key">{t.apiKeyLabel}</label>
              <div className="password-wrap">
                <input
                  id="llm-api-key"
                  type={showKey ? 'text' : 'password'}
                  className="input mono"
                  placeholder="sk-..."
                  value={form.api_key}
                  autoComplete="off"
                  onChange={(e) => setForm((f) => ({ ...f, api_key: e.target.value }))}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label="Toggle API key visibility"
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="llm-model">{t.modelLabel}</label>
              <input
                id="llm-model"
                type="text"
                className="input mono"
                placeholder="gpt-4o-mini / deepseek-chat / qwen-plus"
                value={form.model}
                onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
              />
            </div>

            <div className="grid-2">
              <div className="field">
                <label className="field-label" htmlFor="llm-temp">{t.temperatureLabel}</label>
                <input
                  id="llm-temp"
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  className="input mono"
                  value={form.temperature}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, temperature: Number(e.target.value) || 0 }))
                  }
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="llm-max-tokens">{t.maxTokensLabel}</label>
                <input
                  id="llm-max-tokens"
                  type="number"
                  min={64}
                  step={256}
                  className="input mono"
                  placeholder={t.maxTokensPlaceholder}
                  value={form.max_tokens ?? ''}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    setForm((f) => ({
                      ...f,
                      max_tokens: val ? Math.max(64, parseInt(val, 10) || 0) : null,
                    }));
                  }}
                />
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="llm-storage">{t.storageModeLabel}</label>
              <select
                id="llm-storage"
                className="select"
                value={form.storage_mode}
                onChange={(e) =>
                  setForm((f) => ({ ...f, storage_mode: e.target.value as StorageMode }))
                }
              >
                <option value="local">{t.storageLocal}</option>
                <option value="session">{t.storageSession}</option>
              </select>
            </div>

            <label className="toggle-label">
              <input
                type="checkbox"
                checked={form.use_tools}
                onChange={(e) => setForm((f) => ({ ...f, use_tools: e.target.checked }))}
              />
              {t.useToolsLabel}
            </label>

            <label className="toggle-label">
              <input
                type="checkbox"
                checked={form.enable_thinking}
                onChange={(e) => setForm((f) => ({ ...f, enable_thinking: e.target.checked }))}
              />
              {t.enableThinkingLabel}
            </label>

            {testResult && (
              <div className={`test-result ${testResult.ok ? 'ok' : 'err'}`}>
                {testResult.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                <span>{testResult.text}</span>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                id="btn-test-llm"
                type="button"
                className="btn btn-outline-accent"
                onClick={handleTest}
                disabled={testing}
              >
                {testing ? <Loader2 size={13} className="spin" /> : <PlugZap size={13} />}
                {testing ? t.testingConnection : t.testConnection}
              </button>
              <button
                type="button"
                className="btn btn-danger-ghost"
                onClick={() => {
                  onClear();
                  onClose();
                }}
              >
                {t.clearSettings}
              </button>
            </div>

            <div className="modal-footer-right">
              <button type="button" className="btn" onClick={onClose}>
                {t.cancelBtn}
              </button>
              <button id="btn-save-llm" type="submit" className="btn btn-primary">
                {t.saveSettings}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
