import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Download, FileText, Printer, Sparkles } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { PeakFitResult, ReportData, SessionCharts } from '../types';

interface ReportViewProps {
  t: Translations;
  report: ReportData | null;
  charts: SessionCharts;
  peaks: PeakFitResult | null;
  hasData: boolean;
  llmReady: boolean;
  onGenerateReport: () => void;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStandaloneHtml(
  title: string,
  markdown: string,
  charts: SessionCharts,
  peaks: PeakFitResult | null
): string {
  const figs: string[] = [];
  if (charts.eis_chart) {
    figs.push(
      `<figure><img src="${charts.eis_chart}" alt="Nyquist plot" /><figcaption>Fig 1. Nyquist Spectrum & DRT Reconstruction</figcaption></figure>`
    );
  }
  if (charts.drt_chart) {
    figs.push(
      `<figure><img src="${charts.drt_chart}" alt="DRT distribution" /><figcaption>Fig 2. DRT Distribution & Peak Deconvolution</figcaption></figure>`
    );
  }

  let peakTableHtml = '';
  if (peaks && peaks.peaks.length > 0) {
    const rows = peaks.peaks
      .map(
        (p) =>
          `<tr><td>Peak ${p.index}</td><td>${p.log10_tau.toFixed(3)}</td><td>${p.tau_s.toExponential(2)}</td><td>${p.freq_hz.toExponential(2)}</td><td>${p.area.toFixed(3)}</td><td>${(p.area_fraction * 100).toFixed(1)}%</td></tr>`
      )
      .join('');
    peakTableHtml = `<h2>Quantitative Peak Table</h2><table><thead><tr><th>Peak</th><th>log10(τ/s)</th><th>τ (s)</th><th>fc (Hz)</th><th>Area / R (Ω)</th><th>Share</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  // Embed clean rendered HTML snapshot via marked-free fallback: keep readable pre-formatted markdown sections
  const bodyHtml = markdown
    .split(/\n{2,}/)
    .map((block) => {
      const trimmed = block.trim();
      if (trimmed.startsWith('### ')) return `<h3>${escapeHtml(trimmed.slice(4))}</h3>`;
      if (trimmed.startsWith('## ')) return `<h2>${escapeHtml(trimmed.slice(3))}</h2>`;
      if (trimmed.startsWith('# ')) return `<h1>${escapeHtml(trimmed.slice(2))}</h1>`;
      return `<p>${escapeHtml(trimmed).replace(/\n/g, '<br/>')}</p>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif; color: #0f172a; max-width: 920px; margin: 32px auto; padding: 0 24px; line-height: 1.7; }
  h1, h2, h3 { color: #0f172a; }
  h2 { border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-top: 24px; }
  .figs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 20px; }
  figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; }
  img { width: 100%; height: auto; display: block; }
  figcaption { font-size: 12px; color: #64748b; text-align: center; margin-top: 6px; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; }
  th { background: #f8fafc; }
  @media (max-width: 720px) { .figs { grid-template-columns: 1fr; } }
</style>
</head>
<body>
${bodyHtml}
${peakTableHtml}
${figs.length ? `<h2>Attached Figures</h2><div class="figs">${figs.join('')}</div>` : ''}
</body>
</html>`;
}

export const ReportView: React.FC<ReportViewProps> = ({
  t,
  report,
  charts,
  peaks,
  hasData,
  llmReady,
  onGenerateReport,
}) => {
  const articleRef = React.useRef<HTMLElement | null>(null);

  const exportMarkdown = () => {
    if (!report) return;
    const blob = new Blob([report.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'eis_drt_report.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const exportHtml = () => {
    if (!report) return;
    // Prefer the live rendered ReactMarkdown HTML inside articleRef for rich table/bold formatting
    const renderedArticle = articleRef.current?.innerHTML;
    let html: string;
    if (renderedArticle) {
      const figs: string[] = [];
      if (charts.eis_chart) {
        figs.push(
          `<figure><img src="${charts.eis_chart}" alt="Nyquist" /><figcaption>${escapeHtml(t.fig1Caption)}</figcaption></figure>`
        );
      }
      if (charts.drt_chart) {
        figs.push(
          `<figure><img src="${charts.drt_chart}" alt="DRT" /><figcaption>${escapeHtml(t.fig2Caption)}</figcaption></figure>`
        );
      }
      let peakTableHtml = '';
      if (peaks && peaks.peaks.length > 0) {
        const rows = peaks.peaks
          .map(
            (p) =>
              `<tr><td>Peak ${p.index}</td><td>${p.log10_tau.toFixed(3)}</td><td>${p.tau_s.toExponential(2)}</td><td>${p.freq_hz.toExponential(2)}</td><td>${p.area.toFixed(3)}</td><td>${(p.area_fraction * 100).toFixed(1)}%</td></tr>`
          )
          .join('');
        peakTableHtml = `<h2>${escapeHtml(t.peakTableCaption)}</h2><table><thead><tr><th>Peak</th><th>log10(τ/s)</th><th>τ (s)</th><th>fc (Hz)</th><th>Area / R (Ω)</th><th>Share</th></tr></thead><tbody>${rows}</tbody></table>`;
      }
      html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><title>EIS-DRT Analysis Report</title><style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;color:#0f172a;max-width:920px;margin:32px auto;padding:0 24px;line-height:1.7}h2{border-bottom:1px solid #e2e8f0;padding-bottom:4px;margin-top:24px}table{border-collapse:collapse;width:100%;margin:12px 0;font-size:13px}th,td{border:1px solid #cbd5e1;padding:6px 10px;text-align:left}th{background:#f8fafc}.figs{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px}figure{margin:0;border:1px solid #e2e8f0;border-radius:8px;padding:10px}img{width:100%;height:auto;display:block}figcaption{font-size:12px;color:#64748b;text-align:center;margin-top:6px}@media(max-width:720px){.figs{grid-template-columns:1fr}}</style></head><body>${renderedArticle}${peakTableHtml}${figs.length ? `<h2>${escapeHtml(t.attachedFigures)}</h2><div class="figs">${figs.join('')}</div>` : ''}</body></html>`;
    } else {
      html = buildStandaloneHtml('EIS-DRT Analysis Report', report.markdown, charts, peaks);
    }

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'eis_drt_report.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (!report) {
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <FileText size={24} />
        </div>
        <h2>{t.reportEmptyTitle}</h2>
        <button
          type="button"
          className="btn btn-primary"
          style={{ marginTop: 4 }}
          disabled={!hasData || !llmReady}
          onClick={onGenerateReport}
        >
          <Sparkles size={13} />
          {t.generateReportNow}
        </button>
      </div>
    );
  }

  return (
    <div className="report-wrap">
      <div className="report-shell">
        <div className="report-toolbar">
          <span className="report-toolbar-meta mono">
            Updated: {new Date(report.updated_at).toLocaleString()}
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={exportMarkdown}>
              <Download size={13} />
              {t.exportMd}
            </button>
            <button type="button" className="btn btn-sm btn-soft-accent" onClick={exportHtml}>
              <Download size={13} />
              {t.exportHtml}
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => window.print()}>
              <Printer size={13} />
              {t.printPdf}
            </button>
          </div>
        </div>

      <article className="report-article" ref={articleRef}>
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{report.markdown}</ReactMarkdown>
      </article>

      {(charts.eis_chart || charts.drt_chart || (peaks && peaks.peaks.length > 0)) && (
        <section className="report-figures">
          <h2>{t.attachedFigures}</h2>

          {(charts.eis_chart || charts.drt_chart) && (
            <div className="report-fig-grid">
              {charts.eis_chart && (
                <figure className="report-fig-card">
                  <img src={charts.eis_chart} alt="Nyquist Impedance Spectrum" />
                  <figcaption>{t.fig1Caption}</figcaption>
                </figure>
              )}
              {charts.drt_chart && (
                <figure className="report-fig-card">
                  <img src={charts.drt_chart} alt="DRT Peak Deconvolution" />
                  <figcaption>{t.fig2Caption}</figcaption>
                </figure>
              )}
            </div>
          )}

          {peaks && peaks.peaks.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
                {t.peakTableCaption}
              </p>
              <div className="table-wrap" style={{ padding: 0 }}>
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
                    {peaks.peaks.map((pk) => (
                      <tr key={pk.index}>
                        <td>{t.peakCol} {pk.index}</td>
                        <td className="num">{pk.log10_tau.toFixed(3)}</td>
                        <td className="num">{pk.tau_s.toExponential(2)}</td>
                        <td className="num">{pk.freq_hz.toExponential(2)}</td>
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
        </section>
      )}
      </div>
    </div>
  );
};
