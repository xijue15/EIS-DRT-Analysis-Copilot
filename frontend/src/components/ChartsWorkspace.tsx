import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Download, FlaskConical } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { DRTResult, EISData, PeakFitResult, SensitivityResult } from '../types';

interface ChartsWorkspaceProps {
  t: Translations;
  eis: EISData | null;
  drt: DRTResult | null;
  sensitivity: SensitivityResult | null;
  peaks: PeakFitResult | null;
  error: string | null;
  onDismissError: () => void;
  onAddPeakGuess: (logTau: number) => void;
  onExportDrt: () => void;
  onExportPeaks: () => void;
  onLoadSample: () => void;
  nyquistContainerRef: React.RefObject<HTMLDivElement | null>;
  drtContainerRef: React.RefObject<HTMLDivElement | null>;
}

const PEAK_COLORS = ['#dc2626', '#0d9488', '#d97706', '#0284c7', '#059669', '#e11d48'];

function evalGaussian(x: number, h: number, c: number, w: number): number {
  return h * Math.exp(-Math.pow(x - c, 2) / (2 * Math.pow(w, 2)));
}

function formatSci(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 0.01 && abs < 1000) return val.toFixed(digits);
  return val.toExponential(digits);
}

export const ChartsWorkspace: React.FC<ChartsWorkspaceProps> = ({
  t,
  eis,
  drt,
  sensitivity,
  peaks,
  error,
  onDismissError,
  onAddPeakGuess,
  onExportDrt,
  onExportPeaks,
  onLoadSample,
  nyquistContainerRef,
  drtContainerRef,
}) => {
  const [nyquistTab, setNyquistTab] = useState<'nyquist' | 'residuals'>('nyquist');
  const [showSensitivity, setShowSensitivity] = useState(true);
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(new Set());

  const toggleSeries = (name: string) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // Nyquist scatter+line arrays
  const nyquistExp = useMemo(() => {
    if (!eis) return [];
    return eis.Z_prime.map((zr, i) => ({
      z_re: zr,
      neg_z_im: -eis.Z_double_prime[i],
      freq: eis.freq[i],
    }));
  }, [eis]);

  const nyquistFit = useMemo(() => {
    if (!drt) return [];
    return drt.z_fit_re.map((zr, i) => ({
      z_re: zr,
      neg_z_im: -drt.z_fit_im[i],
    }));
  }, [drt]);

  const residualsData = useMemo(() => {
    if (!drt) return [];
    return drt.freq_used
      .map((f, i) => ({
        logF: Math.log10(f),
        res_re: drt.res_re[i],
        res_im: drt.res_im[i],
      }))
      .sort((a, b) => a.logF - b.logF);
  }, [drt]);

  // DRT + Peak Deconvolution + optional Sensitivity overlay
  const peakCount = peaks ? Math.floor(peaks.fit_params.length / 3) : 0;
  const peakSeries = useMemo(
    () =>
      Array.from({ length: peakCount }, (_, i) => ({
        dataKey: `peak_${i + 1}`,
        name: `${t.peakCol} ${i + 1}`,
        color: PEAK_COLORS[i % PEAK_COLORS.length],
      })),
    [peakCount, t.peakCol]
  );

  const drtData = useMemo(() => {
    if (!drt) return [];
    const lowCurve = sensitivity?.curves.find((c) => c.scale === 'λ/10');
    const highCurve = sensitivity?.curves.find((c) => c.scale === '10λ');
    const sameGridLow = lowCurve && lowCurve.gamma.length === drt.gamma.length;
    const sameGridHigh = highCurve && highCurve.gamma.length === drt.gamma.length;

    return drt.tau.map((tauVal, idx) => {
      const logTau = Math.log10(tauVal);
      const row: Record<string, number> = {
        logTau,
        gamma: drt.gamma[idx],
      };
      if (showSensitivity && sameGridLow) {
        row.sensLow = lowCurve!.gamma[idx];
      }
      if (showSensitivity && sameGridHigh) {
        row.sensHigh = highCurve!.gamma[idx];
      }
      if (peaks && peaks.fit_params.length > 0) {
        let sum = 0;
        for (let i = 0; i < peakCount; i++) {
          const val = evalGaussian(
            logTau,
            peaks.fit_params[3 * i],
            peaks.fit_params[3 * i + 1],
            peaks.fit_params[3 * i + 2]
          );
          row[`peak_${i + 1}`] = val;
          sum += val;
        }
        row.combinedFit = sum;
      }
      return row;
    });
  }, [drt, peaks, peakCount, sensitivity, showSensitivity]);

  const statusLabel = (status: 'stable' | 'moderate' | 'unstable') =>
    status === 'stable' ? t.stable : status === 'moderate' ? t.moderate : t.unstable;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="error-close" onClick={onDismissError} aria-label="Close">
            ×
          </button>
        </div>
      )}

      {!eis ? (
        <div className="empty-state">
          <div className="empty-icon">
            <BarChart3 size={26} />
          </div>
          <h2>{t.awaitingDataTitle}</h2>
          <p>{t.awaitingDataDesc}</p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: 8 }}
            onClick={onLoadSample}
          >
            <FlaskConical size={14} />
            {t.loadSample}
          </button>
        </div>
      ) : (
        <>
          <div className="charts-grid">
            {/* Nyquist / Residuals Card */}
            <div className="card">
              <div className="card-header">
                <div>
                  <h4 className="card-title">{t.nyquistTitle}</h4>
                  <p className="card-sub">
                    {drt ? t.drtFitTag : t.rawDataTag}
                    {eis.source_name ? ` · ${eis.source_name}` : ''}
                  </p>
                </div>
                <div className="card-actions">
                  {drt && (
                    <div className="segmented">
                      <button
                        type="button"
                        className={`segmented-btn ${nyquistTab === 'nyquist' ? 'active' : ''}`}
                        onClick={() => setNyquistTab('nyquist')}
                      >
                        {t.nyquistTab}
                      </button>
                      <button
                        type="button"
                        className={`segmented-btn ${nyquistTab === 'residuals' ? 'active' : ''}`}
                        onClick={() => setNyquistTab('residuals')}
                      >
                        {t.residualsTab}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="chart-body" ref={nyquistContainerRef}>
                {nyquistTab === 'nyquist' ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart margin={{ top: 10, right: 24, bottom: 24, left: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        type="number"
                        dataKey="z_re"
                        name="Z'"
                        domain={['auto', 'auto']}
                        tick={{ fontSize: 10.5, fill: '#64748b' }}
                        label={{
                          value: "Z' (Ω)",
                          position: 'insideBottom',
                          offset: -14,
                          style: { fontSize: 11, fill: '#475569' },
                        }}
                      />
                      <YAxis
                        type="number"
                        dataKey="neg_z_im"
                        name="-Z''"
                        domain={['auto', 'auto']}
                        tick={{ fontSize: 10.5, fill: '#64748b' }}
                        label={{
                          value: "-Z'' (Ω)",
                          angle: -90,
                          position: 'insideLeft',
                          offset: 6,
                          style: { fontSize: 11, fill: '#475569' },
                        }}
                      />
                      <Tooltip
                        formatter={(val: unknown) =>
                          typeof val === 'number' ? val.toFixed(3) : String(val)
                        }
                        contentStyle={{
                          fontSize: 11.5,
                          borderRadius: 6,
                          border: '1px solid #cbd5e1',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} verticalAlign="top" />
                      <Scatter
                        name="Measured"
                        data={nyquistExp}
                        fill="#1d4ed8"
                        line={{ stroke: '#93c5fd', strokeWidth: 1.5 }}
                        isAnimationActive={false}
                      />
                      {nyquistFit.length > 0 && (
                        <Line
                          name="DRT Fit"
                          data={nyquistFit}
                          type="monotone"
                          dataKey="neg_z_im"
                          stroke="#dc2626"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={residualsData} margin={{ top: 10, right: 24, bottom: 24, left: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        type="number"
                        dataKey="logF"
                        domain={['dataMin', 'dataMax']}
                        tick={{ fontSize: 10.5, fill: '#64748b' }}
                        label={{
                          value: 'log₁₀(f / Hz)',
                          position: 'insideBottom',
                          offset: -14,
                          style: { fontSize: 11, fill: '#475569' },
                        }}
                      />
                      <YAxis
                        tick={{ fontSize: 10.5, fill: '#64748b' }}
                        label={{
                          value: 'Residual (Ω)',
                          angle: -90,
                          position: 'insideLeft',
                          offset: 6,
                          style: { fontSize: 11, fill: '#475569' },
                        }}
                      />
                      <Tooltip
                        formatter={(val: unknown) =>
                          typeof val === 'number' ? val.toExponential(2) : String(val)
                        }
                        contentStyle={{ fontSize: 11.5, borderRadius: 6 }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} verticalAlign="top" />
                      <Line
                        name="Re residual"
                        dataKey="res_re"
                        stroke="#1d4ed8"
                        strokeWidth={1.8}
                        dot={{ r: 2 }}
                        isAnimationActive={false}
                      />
                      <Line
                        name="Im residual"
                        dataKey="res_im"
                        stroke="#0f766e"
                        strokeWidth={1.8}
                        dot={{ r: 2 }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>

              {drt && (
                <div className="kpi-strip">
                  <span className="kpi-pill">
                    λ <strong>{formatSci(drt.lambda_used, 2)}</strong>
                  </span>
                  <span className="kpi-pill">
                    R∞ <strong>{formatSci(drt.r_inf, 3)} Ω</strong>
                  </span>
                  {drt.inductance !== null && drt.inductance > 0 && (
                    <span className="kpi-pill">
                      L <strong>{formatSci(drt.inductance, 2)} H</strong>
                    </span>
                  )}
                  <span className="kpi-pill">
                    Rel. Err <strong>{drt.rel_error !== null ? `${(drt.rel_error * 100).toFixed(2)}%` : '—'}</strong>
                  </span>
                </div>
              )}
            </div>

            {/* DRT + Peak Deconvolution Card */}
            <div className="card">
              <div className="card-header">
                <div>
                  <h4 className="card-title">{t.drtTitle}</h4>
                  <p className="card-sub">{t.drtSub}</p>
                </div>
                <div className="card-actions">
                  {sensitivity && (
                    <label className="toggle-label">
                      <input
                        type="checkbox"
                        checked={showSensitivity}
                        onChange={(e) => setShowSensitivity(e.target.checked)}
                      />
                      {t.showSensitivity}
                    </label>
                  )}
                  {drt && (
                    <button
                      id="btn-export-drt"
                      type="button"
                      className="btn btn-xs btn-outline-accent"
                      onClick={onExportDrt}
                    >
                      <Download size={11} />
                      {t.exportDrtCsv}
                    </button>
                  )}
                </div>
              </div>

              <div className="chart-body" ref={drtContainerRef}>
                {drt ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={drtData}
                      margin={{ top: 10, right: 24, bottom: 24, left: 10 }}
                      onClick={(state) => {
                        if (state && state.activeLabel != null) {
                          const x = Number(state.activeLabel);
                          if (Number.isFinite(x)) onAddPeakGuess(x);
                        }
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        type="number"
                        dataKey="logTau"
                        domain={['dataMin', 'dataMax']}
                        tick={{ fontSize: 10.5, fill: '#64748b' }}
                        tickFormatter={(v: number) => v.toFixed(1)}
                        label={{
                          value: 'log₁₀(τ / s)',
                          position: 'insideBottom',
                          offset: -14,
                          style: { fontSize: 11, fill: '#475569' },
                        }}
                      />
                      <YAxis
                        tick={{ fontSize: 10.5, fill: '#64748b' }}
                        label={{
                          value: 'γ (Ω)',
                          angle: -90,
                          position: 'insideLeft',
                          offset: 6,
                          style: { fontSize: 11, fill: '#475569' },
                        }}
                      />
                      <Tooltip
                        labelFormatter={(label) => `log₁₀(τ) = ${Number(label).toFixed(3)}`}
                        formatter={(val: unknown) =>
                          typeof val === 'number' ? `${val.toFixed(3)} Ω` : String(val)
                        }
                        contentStyle={{
                          fontSize: 11.5,
                          borderRadius: 6,
                          border: '1px solid #cbd5e1',
                        }}
                      />
                      <Legend
                        verticalAlign="top"
                        wrapperStyle={{ fontSize: 11, cursor: 'pointer', paddingBottom: 4 }}
                        onClick={(entry) => {
                          if (entry && entry.value) toggleSeries(String(entry.value));
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="gamma"
                        name="DRT (γ)"
                        stroke="#1d4ed8"
                        strokeWidth={2}
                        fill="#dbeafe"
                        fillOpacity={hiddenSeries.has('DRT (γ)') ? 0 : 0.5}
                        strokeOpacity={hiddenSeries.has('DRT (γ)') ? 0 : 1}
                        dot={false}
                        isAnimationActive={false}
                      />
                      {showSensitivity && sensitivity && (
                        <>
                          <Line
                            type="monotone"
                            dataKey="sensLow"
                            name="λ/10"
                            stroke="#64748b"
                            strokeWidth={1.3}
                            strokeDasharray="3 3"
                            strokeOpacity={hiddenSeries.has('λ/10') ? 0 : 0.85}
                            dot={false}
                            isAnimationActive={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="sensHigh"
                            name="10λ"
                            stroke="#94a3b8"
                            strokeWidth={1.3}
                            strokeDasharray="6 3"
                            strokeOpacity={hiddenSeries.has('10λ') ? 0 : 0.85}
                            dot={false}
                            isAnimationActive={false}
                          />
                        </>
                      )}
                      {peaks && (
                        <Line
                          type="monotone"
                          dataKey="combinedFit"
                          name="Combined Fit"
                          stroke="#be123c"
                          strokeWidth={2}
                          strokeDasharray="5 4"
                          strokeOpacity={hiddenSeries.has('Combined Fit') ? 0 : 1}
                          dot={false}
                          isAnimationActive={false}
                        />
                      )}
                      {peakSeries.map((ps) => (
                        <Line
                          key={ps.dataKey}
                          type="monotone"
                          dataKey={ps.dataKey}
                          name={ps.name}
                          stroke={ps.color}
                          strokeWidth={1.6}
                          strokeOpacity={hiddenSeries.has(ps.name) ? 0 : 0.95}
                          dot={false}
                          isAnimationActive={false}
                        />
                      ))}
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="chart-placeholder">{t.awaitingDRT}</div>
                )}
              </div>

              {drt && drt.warnings.length > 0 && (
                <div className="kpi-strip">
                  {drt.warnings.map((w, i) => (
                    <span
                      key={i}
                      className="status-chip warn"
                      style={{ borderRadius: 6, whiteSpace: 'normal', lineHeight: 1.35 }}
                    >
                      {w}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Peak Deconvolution Quantitative Table */}
          {peaks && (
            <div className="card">
              <div className="card-header">
                <div>
                  <h4 className="card-title">{t.deconvTitle}</h4>
                  {peaks.residual_hint && (
                    <p className="card-sub" style={{ color: 'var(--amber)' }}>
                      {peaks.residual_hint}
                    </p>
                  )}
                </div>
                <button
                  id="btn-export-peaks"
                  type="button"
                  className="btn btn-xs btn-outline-accent"
                  onClick={onExportPeaks}
                >
                  <Download size={11} />
                  {t.exportPeaksCsv}
                </button>
              </div>

              <div className="summary-strip">
                <div className="summary-metric highlight">
                  <span>{t.fitQualityR2}</span>
                  <strong>{peaks.r2 !== null ? `${(peaks.r2 * 100).toFixed(2)}%` : '—'}</strong>
                </div>
                <div className="summary-metric">
                  <span>{t.relL2Err}</span>
                  <strong>
                    {peaks.rel_l2_error !== null ? `${(peaks.rel_l2_error * 100).toFixed(2)}%` : '—'}
                  </strong>
                </div>
                <div className="summary-metric">
                  <span>{t.totalRp}</span>
                  <strong>{peaks.total_rp.toFixed(3)} Ω</strong>
                </div>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t.peakCol}</th>
                      <th className="num">log₁₀(τ / s)</th>
                      <th className="num">τ (s)</th>
                      <th className="num">f꜀ (Hz)</th>
                      <th className="num">{t.heightCol}</th>
                      <th className="num">{t.fwhmCol}</th>
                      <th className="num">{t.areaCol}</th>
                      <th className="num">{t.shareCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {peaks.peaks.map((pk, idx) => (
                      <tr key={pk.index}>
                        <td>
                          <span
                            className="peak-swatch"
                            style={{ background: PEAK_COLORS[idx % PEAK_COLORS.length] }}
                          />
                          <strong>
                            {t.peakCol} {pk.index}
                          </strong>
                        </td>
                        <td className="num">{pk.log10_tau.toFixed(3)}</td>
                        <td className="num">{formatSci(pk.tau_s, 2)}</td>
                        <td className="num">{formatSci(pk.freq_hz, 2)}</td>
                        <td className="num">{pk.height.toFixed(3)}</td>
                        <td className="num">{pk.fwhm_decades.toFixed(3)}</td>
                        <td className="num">{pk.area.toFixed(3)}</td>
                        <td className="num">{(pk.area_fraction * 100).toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Lambda Sensitivity Audit Card */}
          {sensitivity && (
            <div className="card">
              <div className="card-header">
                <div>
                  <h4 className="card-title">{t.stabilityTitle}</h4>
                  <p className="card-sub">{sensitivity.summary}</p>
                </div>
              </div>
              {sensitivity.peak_stability.length > 0 && (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t.peakCol}</th>
                        <th className="num">log₁₀(τ)</th>
                        <th className="num">Δ max (dec)</th>
                        <th>Status</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sensitivity.peak_stability.map((item) => (
                        <tr key={item.index}>
                          <td>
                            {t.peakCol} {item.index}
                          </td>
                          <td className="num">{item.log10_tau.toFixed(3)}</td>
                          <td className="num">
                            {item.max_shift_decades !== null
                              ? item.max_shift_decades.toFixed(3)
                              : '—'}
                          </td>
                          <td>
                            <span className={`stability-pill ${item.status}`}>
                              {statusLabel(item.status)}
                            </span>
                          </td>
                          <td style={{ whiteSpace: 'normal', color: 'var(--text-secondary)' }}>
                            {item.note}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
