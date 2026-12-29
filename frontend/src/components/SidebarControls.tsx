import React, { useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  Play,
  Upload,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  CvType,
  DataUsed,
  DerUsed,
  ExperimentContext,
  InspectionResult,
  RbfType,
  ShapeControl,
  SolverParams,
} from '../types';

interface SidebarControlsProps {
  t: Translations;
  busy: boolean;
  hasData: boolean;
  hasDrt: boolean;
  hasPeaks: boolean;
  inspection: InspectionResult | null;
  solverParams: SolverParams;
  onSolverParamsChange: (next: SolverParams) => void;
  peakInput: string;
  onPeakInputChange: (val: string) => void;
  context: ExperimentContext;
  onContextChange: (next: ExperimentContext) => void;
  onUploadFile: (file: File) => void;
  onPasteTable: (text: string) => void;
  onLoadSample: () => void;
  onApplyRecommended: () => void;
  onRunDrt: () => void;
  onCheckSensitivity: () => void;
  onAutoPeaks: () => void;
  onFitPeaks: () => void;
}

const RBF_OPTIONS: RbfType[] = [
  'Gaussian',
  'C0 Matern',
  'C2 Matern',
  'C4 Matern',
  'C6 Matern',
  'Inverse Quadratic',
  'Inverse Quadric',
  'Cauchy',
  'PWL',
];

export const SidebarControls: React.FC<SidebarControlsProps> = ({
  t,
  busy,
  hasData,
  hasDrt,
  hasPeaks,
  inspection,
  solverParams,
  onSolverParamsChange,
  peakInput,
  onPeakInputChange,
  context,
  onContextChange,
  onUploadFile,
  onPasteTable,
  onLoadSample,
  onApplyRecommended,
  onRunDrt,
  onCheckSensitivity,
  onAutoPeaks,
  onFitPeaks,
}) => {
  const [dragging, setDragging] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showMoreContext, setShowMoreContext] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  // Show compact diagnostics bar only when there is an actionable suggestion/warning
  const hasActionableFinding = Boolean(
    inspection &&
      (inspection.sign_warning ||
        inspection.has_inductive_tail ||
        inspection.noise_level === 'high')
  );

  const findingSummary = inspection
    ? [
        inspection.sign_warning ? t.signFlipSuggested : null,
        inspection.has_inductive_tail ? t.inductiveTailLabel : null,
        inspection.noise_level === 'high' ? `${t.noiseLabel}${t.noiseHigh}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <aside className="sidebar">
      {/* Step 1: Data Acquisition */}
      <section className="step-section">
        <div className="step-header">
          <h3 className="step-title">
            <span className={`step-num ${hasData ? 'done' : 'active'}`}>1</span>
            {t.step1Title}
          </h3>
          <button
            id="btn-load-sample"
            type="button"
            className="link-btn"
            onClick={onLoadSample}
            disabled={busy}
          >
            {t.loadSample}
          </button>
        </div>

        <textarea
          id="input-paste-eis"
          className="textarea mono"
          style={{ minHeight: 58, fontSize: 10.5 }}
          placeholder={t.pastePlaceholder}
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          onPaste={(e) => {
            const clip = e.clipboardData.getData('text');
            if (clip && clip.trim()) {
              e.preventDefault();
              setPasteText(clip);
              onPasteTable(clip);
            }
          }}
        />

        <label
          className={`dropzone ${dragging ? 'dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <Upload size={15} />
          <span>{t.dropFileLabel}</span>
          <input
            id="input-file-eis"
            type="file"
            accept=".csv,.txt,.z,.dat"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />
        </label>

        <div className="field-label">
          <span style={{ color: 'var(--text-secondary)' }}>{t.imagSignLabel}</span>
          <select
            id="select-imag-sign"
            className="select mono"
            style={{ width: 64, height: 26, padding: '2px 6px' }}
            value={solverParams.imag_sign}
            onChange={(e) =>
              onSolverParamsChange({ ...solverParams, imag_sign: Number(e.target.value) })
            }
          >
            <option value={1}>+1</option>
            <option value={-1}>-1</option>
          </select>
        </div>

        {hasActionableFinding && (
          <div className="inspect-strip">
            <div className="inspect-strip-row">
              <span className="inspect-strip-summary">
                <span className="inspect-warn-dot" />
                <span>{findingSummary}</span>
              </span>
              <button
                id="btn-apply-recommended"
                type="button"
                className="link-btn"
                style={{ flexShrink: 0 }}
                onClick={onApplyRecommended}
                disabled={busy}
              >
                {t.applyRecommended}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Step 2: Solver Params */}
      <section className={`step-section ${hasData ? '' : 'disabled'}`}>
        <div className="step-header">
          <h3 className="step-title">
            <span className={`step-num ${hasDrt ? 'done' : hasData ? 'active' : ''}`}>2</span>
            {t.step2Title}
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {hasDrt && (
              <button
                id="btn-check-sensitivity"
                type="button"
                className="link-btn"
                onClick={onCheckSensitivity}
                disabled={busy}
              >
                {t.checkSensitivity}
              </button>
            )}
            <button
              type="button"
              className="link-btn muted"
              onClick={() => setShowAdvanced((s) => !s)}
            >
              {t.advancedParams}
              {showAdvanced ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            </button>
          </div>
        </div>

        {solverParams.cv_type === 'custom' ? (
          <div className="grid-2">
            <select
              id="select-cv-type"
              aria-label={t.cvTypeLabel}
              className="select mono"
              value={solverParams.cv_type}
              onChange={(e) =>
                onSolverParamsChange({ ...solverParams, cv_type: e.target.value as CvType })
              }
            >
              <optgroup label={t.cvAutoGroup}>
                <option value="mGCV">mGCV</option>
                <option value="GCV">GCV</option>
                <option value="rGCV">rGCV</option>
                <option value="LC">LC</option>
                <option value="re-im">re-im</option>
                <option value="kf">kf</option>
              </optgroup>
              <option value="custom">custom</option>
            </select>

            <input
              id="input-reg-param"
              aria-label={t.regParamLabel}
              type="number"
              className="input mono"
              step="any"
              min="1e-12"
              placeholder="λ"
              value={solverParams.reg_param}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!isNaN(v) && v > 0) {
                  onSolverParamsChange({ ...solverParams, reg_param: v });
                }
              }}
            />
          </div>
        ) : (
          <select
            id="select-cv-type"
            aria-label={t.cvTypeLabel}
            className="select mono"
            value={solverParams.cv_type}
            onChange={(e) =>
              onSolverParamsChange({ ...solverParams, cv_type: e.target.value as CvType })
            }
          >
            <optgroup label={t.cvAutoGroup}>
              <option value="mGCV">mGCV</option>
              <option value="GCV">GCV</option>
              <option value="rGCV">rGCV</option>
              <option value="LC">LC</option>
              <option value="re-im">re-im</option>
              <option value="kf">kf</option>
            </optgroup>
            <option value="custom">custom (λ)</option>
          </select>
        )}

        {showAdvanced && (
          <div className="advanced-panel">
            <div className="field">
              <label className="field-label" htmlFor="select-induct">{t.inductUsedLabel}</label>
              <select
                id="select-induct"
                className="select"
                value={solverParams.induct_used}
                onChange={(e) =>
                  onSolverParamsChange({ ...solverParams, induct_used: Number(e.target.value) })
                }
              >
                <option value={0}>{t.induct0}</option>
                <option value={1}>{t.induct1}</option>
                <option value={2}>{t.induct2}</option>
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="select-rbf">{t.rbfTypeLabel}</label>
              <select
                id="select-rbf"
                className="select"
                value={solverParams.rbf_type}
                onChange={(e) =>
                  onSolverParamsChange({ ...solverParams, rbf_type: e.target.value as RbfType })
                }
              >
                {RBF_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div className="grid-2">
              <div className="field">
                <label className="field-label" htmlFor="select-der">{t.derUsedLabel}</label>
                <select
                  id="select-der"
                  className="select"
                  value={solverParams.der_used}
                  onChange={(e) =>
                    onSolverParamsChange({ ...solverParams, der_used: e.target.value as DerUsed })
                  }
                >
                  <option value="1st order">1st order</option>
                  <option value="2nd order">2nd order</option>
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="select-data">{t.dataUsedLabel}</label>
                <select
                  id="select-data"
                  className="select"
                  value={solverParams.data_used}
                  onChange={(e) =>
                    onSolverParamsChange({ ...solverParams, data_used: e.target.value as DataUsed })
                  }
                >
                  <option value="Combined Re-Im Data">Re + Im</option>
                  <option value="Re Data">Re Data</option>
                  <option value="Im Data">Im Data</option>
                </select>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label className="field-label" htmlFor="select-shape">{t.shapeControlLabel}</label>
                <select
                  id="select-shape"
                  className="select"
                  value={solverParams.shape_control}
                  onChange={(e) =>
                    onSolverParamsChange({
                      ...solverParams,
                      shape_control: e.target.value as ShapeControl,
                    })
                  }
                >
                  <option value="FWHM Coefficient">FWHM</option>
                  <option value="Shape Factor">Shape</option>
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="input-coeff">{t.coeffLabel}</label>
                <input
                  id="input-coeff"
                  type="number"
                  className="input mono"
                  step="0.1"
                  min="0.05"
                  value={solverParams.coeff}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!isNaN(v) && v > 0) {
                      onSolverParamsChange({ ...solverParams, coeff: v });
                    }
                  }}
                />
              </div>
            </div>
          </div>
        )}

        <button
          id="btn-run-drt"
          type="button"
          className="btn btn-primary btn-block"
          onClick={onRunDrt}
          disabled={busy || !hasData}
        >
          <Play size={12} />
          {t.computeDRT}
        </button>
      </section>

      {/* Step 3: Peak Deconvolution */}
      <section className={`step-section ${hasDrt ? '' : 'disabled'}`}>
        <div className="step-header">
          <h3 className="step-title">
            <span className={`step-num ${hasPeaks ? 'done' : hasDrt ? 'active' : ''}`}>3</span>
            {t.step3Title}
          </h3>
          <button
            id="btn-auto-peaks"
            type="button"
            className="link-btn"
            onClick={onAutoPeaks}
            disabled={busy || !hasDrt}
          >
            {t.autoPeaks}
          </button>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="input-peak-centers">
            <span>{t.centersGuessLabel}</span>
            <span className="field-hint">{t.clickToAddHint}</span>
          </label>
          <input
            id="input-peak-centers"
            type="text"
            className="input mono"
            placeholder="-3.5, -1.2, 0.5"
            value={peakInput}
            onChange={(e) => onPeakInputChange(e.target.value)}
          />
        </div>

        <button
          id="btn-fit-peaks"
          type="button"
          className="btn btn-outline-accent btn-block"
          onClick={onFitPeaks}
          disabled={busy || !hasDrt}
        >
          <BarChart3 size={13} />
          {t.fitPeaks}
        </button>
      </section>

      {/* Step 4: Experiment Context */}
      <section className="step-section context-section">
        <div className="step-header">
          <h3 className="step-title">
            <span className={`step-num ${context.cell_type || context.temperature || context.soc ? 'active' : ''}`}>
              4
            </span>
            {t.step4Title}
          </h3>
          <button
            type="button"
            className="link-btn muted"
            onClick={() => setShowMoreContext((v) => !v)}
          >
            {t.moreContext}
            {showMoreContext ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          </button>
        </div>

        <div className="grid-2">
          <input
            className="input"
            placeholder={t.tempPlaceholder}
            value={context.temperature}
            onChange={(e) => onContextChange({ ...context, temperature: e.target.value })}
          />
          <input
            className="input"
            placeholder={t.socPlaceholder}
            value={context.soc}
            onChange={(e) => onContextChange({ ...context, soc: e.target.value })}
          />
        </div>

        <input
          className="input"
          placeholder={t.cellTypePlaceholder}
          value={context.cell_type}
          onChange={(e) => onContextChange({ ...context, cell_type: e.target.value })}
        />

        <div className="grid-2">
          <input
            className="input"
            placeholder={t.statePlaceholder}
            value={context.state}
            onChange={(e) => onContextChange({ ...context, state: e.target.value })}
          />
          <input
            className="input"
            placeholder={t.cyclePlaceholder}
            value={context.cycle_stage}
            onChange={(e) => onContextChange({ ...context, cycle_stage: e.target.value })}
          />
        </div>

        {showMoreContext && (
          <div className="grid-2">
            <input
              className="input"
              placeholder={t.acAmpPlaceholder}
              value={context.ac_amplitude}
              onChange={(e) => onContextChange({ ...context, ac_amplitude: e.target.value })}
            />
            <input
              className="input"
              placeholder={t.dcBiasPlaceholder}
              value={context.dc_bias}
              onChange={(e) => onContextChange({ ...context, dc_bias: e.target.value })}
            />
          </div>
        )}

        <textarea
          className="textarea"
          style={{ minHeight: 50 }}
          placeholder={t.notesPlaceholder}
          value={context.notes}
          onChange={(e) => onContextChange({ ...context, notes: e.target.value })}
        />
      </section>
    </aside>
  );
};
