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
import { BarChart3, ChevronDown, ChevronRight, Download } from 'lucide-react';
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

const PEAK_COLORS = ['#ef4444', '#06b6d4', '#22c55e', '#f59e0b', '#8b5cf6', '#ec4899'];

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
  const [showDetailTable, setShowDetailTable] = useState(false);
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(new Set());

  const toggleSeries = (name: string) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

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

  const peakCount = peaks ? Math.floor(peaks.fit_params.length / 3) : 0;
  const peakSeries = useMemo(
    () =>
      Array.from({ length: peakCount }, (_, i) => ({
        dataKey: `peak_${i + 1}`,
        name: `P${i + 1}`,
        color: PEAK_COLORS[i % PEAK_COLORS.length],
      })),
    [peakCount]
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
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {error && (
        <div style={{ background: '#ffffff', paddingBottom: 12 }}>
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" className="error-close" onClick={onDismissError} aria-label="Close">
              ×
            </button>
          </div>
        </div>
      )}

      {!eis ? (
        <div className="empty-state">
          <div className="empty-icon">
            <BarChart3 size={22} />
          </div>
          <h2>{t.awaitingDataTitle}</h2>
          <button
            type="button"
            className="btn btn-outline-accent"
            onClick={onLoadSample}
          >
            {t.loadSample}
          </button>
        </div>
      ) : (
        <div className="workspace-grid-root">
          {/* Side-by-Side Hairline Charts */}
          <div className="charts-grid">
            {/* Nyquist / Residuals Pane */}
            <section className="pane chart-pane">
              <div className="pane-header">
                <h4 className="pane-title">{t.nyquistTitle}</h4>
                <div className="pane-actions">
                  {drt ? (
                    <div className="text-toggle">
                      <button
                        type="button"
                        className={nyquistTab === 'nyquist' ? 'active' : ''}
                        onClick={() => setNyquistTab('nyquist')}
                      >
                        {t.nyquistTab}
                      </button>
                      <button
                        type="button"
                        className={nyquistTab === 'residuals' ? 'active' : ''}
                        onClick={() => setNyquistTab('residuals')}
                      >
                        {t.residualsTab}
                      </button>
                    </div>
                  ) : (
                    <span className="subtle-tag">{t.rawDataTag}</span>
                  )}
                </div>
              </div>

              <div className="chart-body" ref={nyquistContainerRef}>
                {nyquistTab === 'nyquist' ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart margin={{ top: 10, right: 16, bottom: 24, left: 6 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis
                        type="number"
                        dataKey="z_re"
                        name="Z'"
                        domain={['auto', 'auto']}
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={{ stroke: '#cbd5e1' }}
                        label={{
                          value: "Z' (Ω)",
                          position: 'insideBottom',
                          offset: -14,
                          style: { fontSize: 10.5, fill: '#64748b' },
                        }}
                      />
                      <YAxis
                        type="number"
                        dataKey="neg_z_im"
                        name="-Z''"
                        domain={['auto', 'auto']}
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={{ stroke: '#cbd5e1' }}
                        label={{
                          value: "-Z'' (Ω)",
                          angle: -90,
                          position: 'insideLeft',
                          offset: 8,
                          style: { fontSize: 10.5, fill: '#64748b' },
                        }}
                      />
                      <Tooltip
                        formatter={(val: unknown) =>
                          typeof val === 'number' ? val.toFixed(3) : String(val)
                        }
                        contentStyle={{
                          fontSize: 11,
                          borderRadius: 4,
                          border: '1px solid #e2e8f0',
                        }}
                      />
                      {drt && (
                        <Legend wrapperStyle={{ fontSize: 10, paddingBottom: 4 }} verticalAlign="top" />
                      )}
                      <Scatter
                        name="Measured"
                        data={nyquistExp}
                        fill="#4f46e5"
                        line={{ stroke: '#818cf8', strokeWidth: 1.5 }}
                        isAnimationActive={false}
                      />
                      {nyquistFit.length > 0 && (
                        <Line
                          name="Fit"
                          data={nyquistFit}
                          type="monotone"
                          dataKey="neg_z_im"
                          stroke="#db2777"
                          strokeWidth={1.75}
                          dot={false}
                          isAnimationActive={false}
                        />
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={residualsData} margin={{ top: 10, right: 16, bottom: 24, left: 6 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis
                        type="number"
                        dataKey="logF"
                        domain={['dataMin', 'dataMax']}
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={{ stroke: '#cbd5e1' }}
                        label={{
                          value: 'log₁₀(f / Hz)',
                          position: 'insideBottom',
                          offset: -14,
                          style: { fontSize: 10.5, fill: '#64748b' },
                        }}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={{ stroke: '#cbd5e1' }}
                        label={{
                          value: 'Residual (Ω)',
                          angle: -90,
                          position: 'insideLeft',
                          offset: 8,
                          style: { fontSize: 10.5, fill: '#64748b' },
                        }}
                      />
                      <Tooltip
                        formatter={(val: unknown) =>
                          typeof val === 'number' ? val.toExponential(2) : String(val)
                        }
                        contentStyle={{
                          fontSize: 11,
                          borderRadius: 4,
                          border: '1px solid #e2e8f0',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 10 }} verticalAlign="top" />
                      <Line
                        name="Re"
                        dataKey="res_re"
                        stroke="#4f46e5"
                        strokeWidth={1.6}
                        dot={{ r: 2 }}
                        isAnimationActive={false}
                      />
                      <Line
                        name="Im"
                        dataKey="res_im"
                        stroke="#06b6d4"
                        strokeWidth={1.6}
                        dot={{ r: 2 }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>

              {drt && (
                <div className="kpi-inline">
                  <span>λ<strong>{formatSci(drt.lambda_used, 2)}</strong></span>
                  <span>R∞<strong>{formatSci(drt.r_inf, 3)} Ω</strong></span>
                  {drt.inductance !== null && drt.inductance > 0 && (
                    <span>L<strong>{formatSci(drt.inductance, 2)} H</strong></span>
                  )}
                  <span>Err<strong>{drt.rel_error !== null ? `${(drt.rel_error * 100).toFixed(2)}%` : '—'}</strong></span>
                </div>
              )}
            </section>

            {/* DRT + Peak Deconvolution Pane */}
            <section className="pane chart-pane">
              <div className="pane-header">
                <h4 className="pane-title">{t.drtTitle}</h4>
                <div className="pane-actions">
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
                      className="btn btn-xs btn-soft-accent"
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
                      margin={{ top: 10, right: 16, bottom: 24, left: 6 }}
                      onClick={(state) => {
                        if (state && state.activeLabel != null) {
                          const x = Number(state.activeLabel);
                          if (Number.isFinite(x)) onAddPeakGuess(x);
                        }
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis
                        type="number"
                        dataKey="logTau"
                        domain={['dataMin', 'dataMax']}
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        tickFormatter={(v: number) => v.toFixed(1)}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={{ stroke: '#cbd5e1' }}
                        label={{
                          value: 'log₁₀(τ / s)',
                          position: 'insideBottom',
                          offset: -14,
                          style: { fontSize: 10.5, fill: '#64748b' },
                        }}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={{ stroke: '#cbd5e1' }}
                        label={{
                          value: 'γ (Ω)',
                          angle: -90,
                          position: 'insideLeft',
                          offset: 8,
                          style: { fontSize: 10.5, fill: '#64748b' },
                        }}
                      />
                      <Tooltip
                        labelFormatter={(label) => `log₁₀(τ) = ${Number(label).toFixed(3)}`}
                        formatter={(val: unknown) =>
                          typeof val === 'number' ? `${val.toFixed(3)} Ω` : String(val)
                        }
                        contentStyle={{
                          fontSize: 11,
                          borderRadius: 4,
                          border: '1px solid #e2e8f0',
                        }}
                      />
                      {(peaks || (showSensitivity && sensitivity)) && (
                        <Legend
                          verticalAlign="top"
                          wrapperStyle={{ fontSize: 10, cursor: 'pointer', paddingBottom: 4 }}
                          onClick={(entry) => {
                            if (entry && entry.value) toggleSeries(String(entry.value));
                          }}
                        />
                      )}
                      <Area
                        type="monotone"
                        dataKey="gamma"
                        name="DRT"
                        stroke="#4f46e5"
                        strokeWidth={2}
                        fill="#e0e7ff"
                        fillOpacity={hiddenSeries.has('DRT') ? 0 : 0.55}
                        strokeOpacity={hiddenSeries.has('DRT') ? 0 : 1}
                        dot={false}
                        isAnimationActive={false}
                      />
                      {showSensitivity && sensitivity && (
                        <>
                          <Line
                            type="monotone"
                            dataKey="sensLow"
                            name="λ/10"
                            stroke="#94a3b8"
                            strokeWidth={1.2}
                            strokeDasharray="3 3"
                            strokeOpacity={hiddenSeries.has('λ/10') ? 0 : 0.9}
                            dot={false}
                            isAnimationActive={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="sensHigh"
                            name="10λ"
                            stroke="#cbd5e1"
                            strokeWidth={1.2}
                            strokeDasharray="6 3"
                            strokeOpacity={hiddenSeries.has('10λ') ? 0 : 0.9}
                            dot={false}
                            isAnimationActive={false}
                          />
                        </>
                      )}
                      {peaks && (
                        <Line
                          type="monotone"
                          dataKey="combinedFit"
                          name="Fit"
                          stroke="#db2777"
                          strokeWidth={1.8}
                          strokeDasharray="5 4"
                          strokeOpacity={hiddenSeries.has('Fit') ? 0 : 1}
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
                          strokeWidth={1.5}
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
                <div className="warn-inline">{drt.warnings.join(' · ')}</div>
              )}
            </section>
          </div>

          {/* Crisp Deconvolution Cards (2-line peak cards + R² emerald card + collapsible full table) */}
          {peaks && (
            <section className="pane section-pane">
              <div className="section-heading-row">
                <h4 className="section-heading">{t.deconvTitle}</h4>
                <div className="pane-actions">
                  <button
                    type="button"
                    className="link-btn muted"
                    onClick={() => setShowDetailTable((v) => !v)}
                  >
                    {showDetailTable ? t.hideTable : t.detailedTable}
                    {showDetailTable ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  </button>
                  <button
                    id="btn-export-peaks"
                    type="button"
                    className="btn btn-xs btn-soft-accent"
                    onClick={onExportPeaks}
                  >
                    <Download size={11} />
                    {t.exportPeaksCsv}
                  </button>
                </div>
              </div>

              <div className="peak-cards-grid">
                {peaks.peaks.map((pk, idx) => (
                  <div key={pk.index} className="peak-card">
                    <div className="peak-card-title">
                      <span>
                        <span
                          className="peak-swatch"
                          style={{ background: PEAK_COLORS[idx % PEAK_COLORS.length] }}
                        />
                        {t.peakCol} {pk.index}
                      </span>
                      <span className="mono" style={{ color: 'var(--text-subtle)', fontWeight: 500 }}>
                        {(pk.area_fraction * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="peak-card-main">
                      <div className="peak-card-kv">
                        <span>log(τ)</span>
                        <strong>{pk.log10_tau.toFixed(3)}</strong>
                      </div>
                      <div className="peak-card-kv right">
                        <span>{t.areaShort}</span>
                        <strong>{pk.area.toFixed(3)}</strong>
                      </div>
                    </div>
                  </div>
                ))}

                <div className="r2-card">
                  <span className="r2-card-label">{t.fitQualityR2}</span>
                  <span className="r2-card-value">
                    R² = {peaks.r2 !== null ? `${(peaks.r2 * 100).toFixed(1)}%` : '—'}
                  </span>
                  <span className="r2-card-sub">
                    {t.totalRp} {peaks.total_rp.toFixed(1)} Ω
                  </span>
                </div>
              </div>

              {showDetailTable && (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t.peakCol}</th>
                        <th className="num">log₁₀(τ/s)</th>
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
                            {t.peakCol} {pk.index}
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
              )}
            </section>
          )}

          {/* Compact Horizontal λ Stability Strip (proper lowercase λ, zero prose) */}
          {sensitivity && sensitivity.peak_stability.length > 0 && (
            <section className="pane section-pane" style={{ paddingTop: 12, paddingBottom: 14 }}>
              <div className="stability-strip">
                <h4 className="section-heading" style={{ marginRight: 4 }}>
                  {t.stabilityTitle}
                </h4>
                {sensitivity.peak_stability.map((item) => (
                  <span key={item.index} className="stability-chip">
                    <span className="stability-chip-label">
                      {t.peakCol}{item.index}
                    </span>
                    <span className="stability-chip-meta">
                      {item.log10_tau.toFixed(3)}
                    </span>
                    <span className="stability-chip-meta">
                      Δ{item.max_shift_decades !== null ? item.max_shift_decades.toFixed(3) : '—'}
                    </span>
                    <span className={`stability-pill ${item.status}`}>
                      {statusLabel(item.status)}
                    </span>
                  </span>
                ))}
              </div>
            </section>
          )}

          <div style={{ flex: 1, background: '#ffffff', minHeight: 24 }} />
        </div>
      )}
    </div>
  );
};
