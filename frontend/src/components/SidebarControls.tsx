import React, { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Play,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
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
  const [pasteText, setPasteText] = useState('');

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  const noiseText = (level: InspectionResult['noise_level']) =>
    level === 'low' ? t.noiseLow : level === 'moderate' ? t.noiseModerate : t.noiseHigh;

  return (
    <aside className="sidebar">
      {/* Step 1: Data Acquisition & Diagnostics */}
      <section className="step-section">
        <div className="step-header">
          <h3 className="step-title">
            <span className={`step-num ${hasData ? 'done' : 'active'}`}>1</span>
            {t.step1Title}
          </h3>
          <button
            id="btn-load-sample"
            type="button"
            className="btn btn-xs btn-outline-accent"
            onClick={onLoadSample}
            disabled={busy}
          >
            <FlaskConical size={11} />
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
          <Upload size={16} />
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

        <div className="field-label" style={{ marginTop: 2 }}>
          <span>{t.imagSignLabel}</span>
          <select
            id="select-imag-sign"
            className="select mono"
            style={{ width: 92, height: 26, padding: '2px 6px' }}
            value={solverParams.imag_sign}
            onChange={(e) =>
              onSolverParamsChange({ ...solverParams, imag_sign: Number(e.target.value) })
            }
          >
            <option value={1}>+1</option>
            <option value={-1}>-1</option>
          </select>
        </div>

        {inspection && (
          <div className={`inspect-box ${inspection.warnings.length > 0 ? 'has-warning' : ''}`}>
            <div className="inspect-head">
              <span>{t.inspectTitle}</span>
              <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                {inspection.sign_warning ? t.signFlipSuggested : t.signOk}
              </span>
            </div>
            <div className="inspect-grid">
              <div className="inspect-kv">
                <span>{t.pointsLabel}</span>
                <strong>{inspection.n_points}</strong>
              </div>
              <div className="inspect-kv">
                <span>{t.freqRangeLabel}</span>
                <strong>{inspection.decades.toFixed(1)} dec</strong>
              </div>
              <div className="inspect-kv">
                <span>{t.noiseLabel}</span>
                <strong>{noiseText(inspection.noise_level)}</strong>
              </div>
              <div className="inspect-kv">
                <span>{t.inductiveTailLabel}</span>
                <strong>{inspection.has_inductive_tail ? t.yes : t.no}</strong>
              </div>
            </div>
            {inspection.warnings.length > 0 && (
              <ul className="inspect-warnings">
                {inspection.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
            <button
              id="btn-apply-recommended"
              type="button"
              className="btn btn-xs btn-block"
              onClick={onApplyRecommended}
              disabled={busy}
            >
              <Sparkles size={11} />
              {t.applyRecommended}
            </button>
          </div>
        )}
      </section>

      {/* Step 2: DRT Solver Params */}
      <section className={`step-section ${hasData ? '' : 'disabled'}`}>
        <div className="step-header">
          <h3 className="step-title">
            <span className={`step-num ${hasDrt ? 'done' : hasData ? 'active' : ''}`}>2</span>
            {t.step2Title}
          </h3>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="select-cv-type">{t.cvTypeLabel}</label>
          <select
            id="select-cv-type"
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
              <option value="LC">LC (L-curve)</option>
              <option value="re-im">re-im</option>
              <option value="kf">kf (5-fold)</option>
            </optgroup>
            <option value="custom">{t.cvManual}</option>
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="input-reg-param">
            {t.regParamLabel}
            {solverParams.cv_type !== 'custom' && (
              <span className="field-hint">Auto</span>
            )}
          </label>
          <input
            id="input-reg-param"
            type="number"
            className="input mono"
            step="any"
            min="1e-12"
            value={solverParams.reg_param}
            disabled={solverParams.cv_type !== 'custom'}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (!isNaN(v) && v > 0) {
                onSolverParamsChange({ ...solverParams, reg_param: v });
              }
            }}
          />
        </div>

        <button
          type="button"
          className="collapse-trigger"
          onClick={() => setShowAdvanced((s) => !s)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <SlidersHorizontal size={11} />
            {t.advancedParams}
          </span>
          {showAdvanced ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>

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

        <div className="btn-row">
          <button
            id="btn-run-drt"
            type="button"
            className="btn btn-primary"
            onClick={onRunDrt}
            disabled={busy || !hasData}
          >
            <Play size={12} />
            {t.computeDRT}
          </button>
          <button
            id="btn-check-sensitivity"
            type="button"
            className="btn"
            onClick={onCheckSensitivity}
            disabled={busy || !hasDrt}
          >
            <Activity size={12} />
            {t.checkSensitivity}
          </button>
        </div>
      </section>

      {/* Step 3: Peak Deconvolution */}
      <section className={`step-section ${hasDrt ? '' : 'disabled'}`}>
        <div className="step-header">
          <h3 className="step-title">
            <span className={`step-num ${hasPeaks ? 'done' : hasDrt ? 'active' : ''}`}>3</span>
            {t.step3Title}
          </h3>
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
            placeholder="-2.5, -0.2"
            value={peakInput}
            onChange={(e) => onPeakInputChange(e.target.value)}
          />
        </div>

        <div className="btn-row">
          <button
            id="btn-auto-peaks"
            type="button"
            className="btn"
            onClick={onAutoPeaks}
            disabled={busy || !hasDrt}
          >
            <Wand2 size={12} />
            {t.autoPeaks}
          </button>
          <button
            id="btn-fit-peaks"
            type="button"
            className="btn btn-outline-accent"
            onClick={onFitPeaks}
            disabled={busy || !hasDrt}
          >
            {t.fitPeaks}
          </button>
        </div>
      </section>

      {/* Step 4: Experiment Context */}
      <section className="step-section">
        <div className="step-header">
          <h3 className="step-title">
            <span className="step-num">4</span>
            {t.step4Title}
          </h3>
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
        <textarea
          className="textarea"
          style={{ minHeight: 52 }}
          placeholder={t.notesPlaceholder}
          value={context.notes}
          onChange={(e) => onContextChange({ ...context, notes: e.target.value })}
        />
      </section>
    </aside>
  );
};
