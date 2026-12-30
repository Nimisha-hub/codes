// Detailed patient report (12 sections, values from the uploaded report only): Nimisha (Dec 2026)
import { useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Download, Printer } from 'lucide-react';
import { useSimStore } from '@/store/simStore';
import { estimateNote, formatChance, useReportView } from '@/features/reportView';
import { bandTone, CAD_BAND_LEGEND } from '@/ml/cadModel';
import { clinicalFindings, recommendedActions, resolvedRatio } from '@/features/reportFindings';
import type { Finding } from '@/features/reportFindings';
import { animAt, buildProgression } from '../HeartVisualization/lib/progression';
import './ReportOnlyFullReport.css';

const BASIS_TEXT: Record<string, string> = {
  'ct-angiogram': 'the coronary narrowing in your report',
  'calcium-score': 'the calcium score in your report',
  'cad-model': 'the risk model’s estimate from your report',
  'risk-factors': 'the risk factors in your report',
};
const SOURCE_LABEL = { report: 'From your report', typical: 'Not in report: typical value', 'assumed-no': 'Not in report: counted as no' } as const;

const STATUS_CLASS = { normal: 'ok', borderline: 'mid', high: 'bad', low: 'bad', info: 'info' } as const;

function FindingsTable({ rows }: { rows: Finding[] }) {
  return (
    <table className="rofr-table">
      <thead><tr><th>Test</th><th>Result</th><th>Usual range</th><th>Status</th></tr></thead>
      <tbody>
        {rows.map((d) => (
          <tr key={d.label}>
            <td>{d.label}</td>
            <td><strong>{d.value}</strong>{d.unit ? ` ${d.unit}` : ''}</td>
            <td className="rofr-muted">{d.range}</td>
            <td><span className={`rofr-status rofr-status-${STATUS_CLASS[d.status]}`}>{d.statusText}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Full printable report: everything from the uploaded report(s) (features/reportView). */
export function ReportOnlyFullReport() {
  const report = useSimStore((s) => s.uploadedReport);
  const view = useReportView();
  const { fields: f, headline, modelInputs, notUsed } = view;
  const progression = useMemo(() => buildProgression(view.heartInputs), [view.heartInputs]);
  const stage = animAt(progression.current);
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [pdfError, setPdfError] = useState(false);
  const patientId = (typeof window !== 'undefined' && window.sessionStorage?.getItem('arohan_patient_id')) || 'Not assigned';
  const band = 'band' in headline ? headline.band : undefined;
  const isTest = headline.kind === 'test-finding';
  const assumed = headline.kind === 'model' ? view.assumed : [];
  const today = new Date();

  // no scan finding and no model result: too little to name a heart stage
  const limitedData = headline.kind === 'insufficient' && progression.basis === 'risk-factors';

  const findings = clinicalFindings(f, resolvedRatio(f));
  const vitals = findings.filter((x) => x.group === 'vitals');
  const blood = findings.filter((x) => x.group === 'blood');
  const scan = findings.filter((x) => x.group === 'scan');
  const outside = findings.filter((x) => x.status === 'high' || x.status === 'low');
  const borderline = findings.filter((x) => x.status === 'borderline');
  const actions = recommendedActions(f, band, headline.kind, view.history);
  // sections without data are left out, so the numbers are counted as they are shown
  let section = 0;
  const num = () => ++section;
  const sourceOf = (key: string) => modelInputs.find((m) => m.key === key)?.source;
  // what moved the model's result, compared with the average patient it was trained on
  const factors =
    headline.kind === 'model' && view.cad
      ? [...view.cad.raising.map((x) => ({ ...x, up: true })), ...view.cad.lowering.map((x) => ({ ...x, up: false }))]
      : [];
  const maxShift = Math.max(0.01, ...factors.map((x) => Math.abs(x.shift)));
  const missing = [
    ...modelInputs.filter((m) => m.source === 'typical').map((m) => m.label),
    ...view.history.filter((h) => h.value === undefined && h.key !== 'priorCVD' && !(h.key === 'diabetes' && sourceOf('diabetes') === 'report')).map((h) => h.label),
  ];
  const resultText = headline.kind === 'model' ? `${formatChance(headline.probability)} (${band} risk)` : 'title' in headline ? headline.title : 'Not enough data';

  // Each section is captured on its own and moved to the next page when it doesn't fit, so no
  // table row or line of text is cut in half between two pages.
  const downloadPdf = async () => {
    if (!ref.current) return;
    setBusy(true);
    setPdfError(false);
    // html2canvas measures text with a small inline image; the app's "img { display: block }"
    // reset makes it draw every line too low, so that is undone while the PDF is made
    const fix = document.createElement('style');
    fix.textContent = 'body > div > img { display: inline !important; }';
    document.head.appendChild(fix);
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const margin = 12;
      const width = 210 - margin * 2;
      const bottom = 297 - 16;
      let y = margin;
      for (const block of Array.from(ref.current.querySelectorAll<HTMLElement>('[data-pdf-block]'))) {
        const canvas = await html2canvas(block, { scale: 2, backgroundColor: '#FFFFFF', logging: false });
        if (!canvas.width || !canvas.height) continue;
        const pxPerMm = canvas.width / width;
        const height = canvas.height / pxPerMm;
        if (y > margin && y + height > bottom) {
          pdf.addPage();
          y = margin;
        }
        // a single section taller than a page is split
        let from = 0;
        while (from < canvas.height) {
          const take = Math.min(canvas.height - from, Math.floor((bottom - y) * pxPerMm));
          const part = document.createElement('canvas');
          part.width = canvas.width;
          part.height = take;
          part.getContext('2d')?.drawImage(canvas, 0, from, canvas.width, take, 0, 0, canvas.width, take);
          pdf.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', margin, y, width, take / pxPerMm);
          y += take / pxPerMm;
          from += take;
          if (from < canvas.height) {
            pdf.addPage();
            y = margin;
          }
        }
        y += 4;
      }
      const pages = pdf.getNumberOfPages();
      pdf.setFontSize(8);
      pdf.setTextColor(107, 114, 128);
      for (let i = 1; i <= pages; i++) {
        pdf.setPage(i);
        pdf.text('Arohan cardiovascular report. Research prototype, not a diagnosis.', margin, 290);
        pdf.text(`Page ${i} of ${pages}`, 210 - margin, 290, { align: 'right' });
      }
      pdf.save(`Cardiovascular_Report_${patientId.replace(/[^A-Za-z0-9-]/g, '')}_${today.toISOString().slice(0, 10)}.pdf`);
    } catch (err) {
      console.error('Report PDF failed:', err);
      setPdfError(true);
    } finally {
      fix.remove();
      setBusy(false);
    }
  };

  if (!view.applied) {
    return <p className="rofr-empty">Upload a report to see your full report.</p>;
  }

  return (
    <div className="rofr">
      <div className="rofr-actions print-hide">
        <button type="button" className="dashboard-button dashboard-button-secondary" onClick={() => window.print()}>
          <Printer aria-hidden="true" />
          <span>Print</span>
        </button>
        <button type="button" className="dashboard-button dashboard-button-primary" onClick={downloadPdf} disabled={busy}>
          <Download aria-hidden="true" />
          <span>{busy ? 'Preparing PDF…' : 'Download PDF'}</span>
        </button>
      </div>

      {pdfError && <p className="rofr-error print-hide" role="alert">The PDF could not be made. Please try again, or use Print and choose “Save as PDF”.</p>}

      <article className="rofr-page" ref={ref}>
        <header className="rofr-head" data-pdf-block>
          <div>
            <span className="rofr-eyebrow">AROHAN · PRECISION CARDIOVASCULAR RISK INTELLIGENCE PLATFORM</span>
            <h1>Patient Cardiovascular Report</h1>
            <p>
              Generated {today.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} from{' '}
              {view.reportCount > 1 ? `${view.reportCount} uploaded reports` : 'your uploaded report'}. Name and report ID removed.
            </p>
          </div>
        </header>

        <section data-pdf-block>
          <h2>{num()}. Patient summary</h2>
          <dl className="rofr-grid">
            <div><dt>Patient ID</dt><dd>{patientId}</dd></div>
            <div><dt>Age</dt><dd>{f.age !== undefined ? `${f.age} years` : 'Not in report'}</dd></div>
            <div><dt>Gender</dt><dd>{f.sex === 'male' ? 'Male' : f.sex === 'female' ? 'Female' : 'Not in report'}</dd></div>
            <div><dt>Report date</dt><dd>{report?.reportDate ?? 'Not in report'}</dd></div>
          </dl>
          <p className="rofr-muted">
            Data analysed: {vitals.length} vital sign{vitals.length === 1 ? '' : 's'}, {blood.length} blood test{blood.length === 1 ? '' : 's'},{' '}
            {scan.length} heart scan finding{scan.length === 1 ? '' : 's'}.
          </p>
        </section>

        <section data-pdf-block>
          <h2>{num()}. Cardiovascular risk result</h2>
          <div className={`rofr-result rofr-band-${band ? bandTone(band) : isTest ? 'moderate' : 'none'}`}>
            <div className="rofr-result-value">
              <strong>{headline.kind === 'model' ? formatChance(headline.probability) : band ? 'High' : isTest ? '!' : '—'}</strong>
              <span>{band ? `${band} risk` : isTest ? 'Heart test finding' : 'No result'}</span>
            </div>
            <div>
              <h3>{headline.kind === 'none' ? 'Result' : headline.title}</h3>
              <p>{headline.kind === 'none' ? '' : headline.detail}</p>
              {isTest && headline.estimate !== null && <p className="rofr-muted">{estimateNote(headline.estimate)}</p>}
              {headline.kind === 'model' && <p><strong>{headline.nextStep}</strong></p>}
              {assumed.length > 0 && <p className="rofr-muted">Not in your report, so assumed: {assumed.join(', ')}.</p>}
            </div>
          </div>
          {headline.kind === 'model' && (
            <div className="rofr-tiers">
              {CAD_BAND_LEGEND.map((b) => (
                <div key={b.band} className={band === b.band ? `is-active rofr-tier-${bandTone(b.band)}` : ''}>
                  <strong>{b.band}</strong>
                  <span>{b.range}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section data-pdf-block>
          <h2>{num()}. What does this result mean?</h2>
          {headline.kind === 'model' ? (
            <>
              <p>
                Out of 100 patients with values like these, the model expects about {Math.min(99, Math.max(1, Math.round(headline.probability * 100)))} to have a heart
                artery narrowed by 50% or more. It is an estimate, not a finding.
              </p>
              {f.stenosisSeverity && (
                <p>
                  <strong>Your heart scan is a direct finding and should be given more weight than this estimate.</strong> The model does not use
                  scan results.
                </p>
              )}
              {assumed.length >= 3 && (
                <p>
                  <strong>Read this result with care:</strong> {assumed.length} of the model’s {modelInputs.length} inputs were not in your report,
                  so the real risk could be higher or lower.
                </p>
              )}
            </>
          ) : (
            <p>{headline.kind === 'none' ? '' : headline.detail}</p>
          )}
        </section>

        {vitals.length > 0 && (
          <section data-pdf-block>
            <h2>{num()}. Vital signs</h2>
            <FindingsTable rows={vitals} />
          </section>
        )}

        <section data-pdf-block>
          <h2>{num()}. Blood tests</h2>
          {blood.length > 0 ? <FindingsTable rows={blood} /> : <p className="rofr-muted">No supported blood tests were read from your report.</p>}
          {notUsed.length > 0 && <p className="rofr-muted">Also in your report, not used by the app: {notUsed.join(', ')}.</p>}
          <p className="rofr-muted">Usual ranges are general guide values for adults. Your lab’s own range comes first.</p>
        </section>

        <section data-pdf-block>
          <h2>{num()}. Heart scan findings</h2>
          {scan.length > 0 ? <FindingsTable rows={scan} /> : <p className="rofr-muted">No heart scan values were read from your report.</p>}
        </section>

        <section data-pdf-block>
          <h2>{num()}. Medical history</h2>
          <table className="rofr-table">
            <thead><tr><th>History</th><th>In your report</th></tr></thead>
            <tbody>
              {view.history.map((h) => (
                <tr key={h.key}>
                  <td>{h.label}</td>
                  <td className={h.value ? '' : 'rofr-muted'}>{h.value ?? 'Not in report'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {factors.length > 0 && (
          <section data-pdf-block>
            <h2>{num()}. Why this result? Main contributing factors</h2>
            <p className="rofr-muted">Compared with the average patient the model was trained on. A longer bar means a stronger effect.</p>
            <div className="rofr-factors">
              {factors.map((x) => (
                <div key={x.key}>
                  <span>
                    {x.label}
                    {sourceOf(x.key) === 'assumed-no' ? ' (assumed)' : ''}
                  </span>
                  <i><b className={x.up ? 'is-up' : 'is-down'} style={{ width: `${Math.max(4, (Math.abs(x.shift) / maxShift) * 100)}%` }} /></i>
                  <em className={x.up ? 'is-up' : 'is-down'}>{x.up ? 'Raises risk' : 'Lowers risk'}</em>
                </div>
              ))}
            </div>
          </section>
        )}

        <section data-pdf-block>
          <h2>{num()}. Heart stage</h2>
          {isTest && !f.stenosisSeverity && !f.cac ? (
            <p><strong>Not shown.</strong> Your heart test shows signs of reduced blood flow, but not where an artery is narrowed, so the 3D heart cannot show it.</p>
          ) : limitedData ? (
            <p><strong>Not enough data.</strong> Your report has no heart scan and too few values to show a heart stage.</p>
          ) : (
            <p>
              <strong>Stage {stage.stage}: {stage.stageName}.</strong> Set from {BASIS_TEXT[progression.basis] ?? 'your report'}. The 3D heart in the
              app shows this stage; it is an illustration, not an image of your heart.
            </p>
          )}
        </section>

        {headline.kind === 'model' && (
          <section data-pdf-block>
            <h2>{num()}. Values used by the risk model</h2>
            <table className="rofr-table">
              <thead><tr><th>Input</th><th>Value used</th><th>Where it came from</th></tr></thead>
              <tbody>
                {modelInputs.map((m) => (
                  <tr key={m.key}>
                    <td>{m.key === 'male' ? 'Sex' : m.label}</td>
                    <td>{m.value}</td>
                    <td className={m.source === 'report' ? '' : 'rofr-muted'}>{SOURCE_LABEL[m.source]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section data-pdf-block>
          <h2>{num()}. Recommended actions</h2>
          <div className="rofr-actions-grid">
            <div><h3>Discuss with your doctor</h3><ul>{actions.doctor.map((a) => <li key={a}>{a}</li>)}</ul></div>
            <div><h3>Lifestyle</h3><ul>{actions.lifestyle.map((a) => <li key={a}>{a}</li>)}</ul></div>
            <div><h3>Monitoring</h3><ul>{actions.monitoring.map((a) => <li key={a}>{a}</li>)}</ul></div>
          </div>
          <p className="rofr-muted">General information from fixed rules, not personal medical advice.</p>
        </section>

        <div data-pdf-block>
        <section>
          <h2>{num()}. Executive summary</h2>
          <table className="rofr-table rofr-summary">
            <tbody>
              <tr><th>Result</th><td><strong>{resultText}</strong></td></tr>
              <tr><th>Outside usual range</th><td>{outside.length ? outside.map((x) => `${x.label} ${x.value}`).join(', ') : 'None of the values read'}</td></tr>
              <tr><th>Borderline</th><td>{borderline.length ? borderline.map((x) => `${x.label} ${x.value}`).join(', ') : 'None of the values read'}</td></tr>
              {factors.some((x) => x.up) && (
                <tr><th>Main risk factors</th><td>{factors.filter((x) => x.up).map((x) => x.label).join(', ')}</td></tr>
              )}
              <tr><th>Not in the report</th><td>{missing.length ? missing.join(', ') : 'Nothing the risk model needs'}</td></tr>
            </tbody>
          </table>
        </section>

        <footer className="rofr-foot">
          Research prototype by Hasprana Health Care Solutions. The risk model was trained on patients sent for a heart CT scan (CONFIRM registry, CC BY 4.0) and is
          not a diagnosis or medical advice. Discuss your results with a doctor.
        </footer>
        </div>
      </article>
    </div>
  );
}
