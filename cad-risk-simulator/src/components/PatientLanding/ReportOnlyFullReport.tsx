import { useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Download, Printer } from 'lucide-react';
import { useSimStore } from '@/store/simStore';
import { formatChance, useReportView } from '@/features/reportView';
import type { ReportFields } from '@/store/simStore';
import { animAt, buildProgression } from '../HeartVisualization/lib/progression';
import './ReportOnlyFullReport.css';

const BASIS_TEXT: Record<string, string> = {
  'ct-angiogram': 'the coronary narrowing in your report',
  'calcium-score': 'the calcium score in your report',
  'cad-model': 'the risk model’s estimate from your report',
  'risk-factors': 'the risk factors in your report',
};
const SOURCE_LABEL = { report: 'From your report', typical: 'Not in report: typical value', 'assumed-no': 'Not in report: counted as no' } as const;

/** General next steps from the result and the report's own values (fixed rules, not advice). */
function nextSteps(f: ReportFields, band: 'Low' | 'Moderate' | 'High' | undefined, kind: string): string[] {
  const steps: string[] = [];
  if (kind === 'imaging' || kind === 'known-disease') steps.push('Your report shows heart disease: follow up with your cardiologist about treatment and next tests.');
  else if (band === 'High') steps.push('High estimated risk: see a doctor soon to discuss further heart tests.');
  else if (band === 'Moderate') steps.push('Moderate estimated risk: discuss this result and your risk factors with your doctor.');
  else if (band === 'Low') steps.push('Low estimated risk: keep up healthy habits and recheck as your doctor advises.');
  else steps.push('Your report doesn’t have enough values for a result. A report with your age, blood pressure, heart rate and blood tests gives one.');
  if (f.ldl !== undefined && f.ldl >= 160) steps.push(`LDL cholesterol is ${Math.round(f.ldl)} mg/dL (160 or more is high): ask your doctor about lowering it.`);
  if (f.triglycerides !== undefined && f.triglycerides >= 200) steps.push(`Triglycerides are ${Math.round(f.triglycerides)} mg/dL (200 or more is high).`);
  if (f.systolic !== undefined && (f.systolic >= 140 || (f.diastolic ?? 0) >= 90))
    steps.push(`Blood pressure is ${Math.round(f.systolic)}${f.diastolic !== undefined ? `/${Math.round(f.diastolic)}` : ''} mmHg (140/90 or more is high): have it rechecked.`);
  if ((f.hba1c !== undefined && f.hba1c >= 6.5) || (f.fastingGlucose !== undefined && f.fastingGlucose >= 126))
    steps.push('Blood sugar is in the diabetic range: discuss it with your doctor.');
  if (f.smoking === 'current') steps.push('Your report says you smoke: stopping is the biggest single step for your heart.');
  if (f.bmi !== undefined && f.bmi >= 25) steps.push(`BMI is ${f.bmi.toFixed(1)} (25 or more is above the healthy range for Indian adults).`);
  return steps;
}

/** Full printable report: everything from the uploaded report(s) (features/reportView). */
export function ReportOnlyFullReport() {
  const report = useSimStore((s) => s.uploadedReport);
  const view = useReportView();
  const { fields: f, headline, details, modelInputs, notUsed } = view;
  const progression = useMemo(() => buildProgression(view.heartInputs), [view.heartInputs]);
  const stage = animAt(progression.current);
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const patientId = (typeof window !== 'undefined' && window.sessionStorage?.getItem('arohan_patient_id')) || 'Not assigned';
  const band = headline.kind === 'model' || headline.kind === 'imaging' || headline.kind === 'known-disease' ? headline.band : undefined;
  const values = details.filter((d) => d.fieldKey !== 'patientId' && d.fieldKey !== 'patientName');
  const assumed = headline.kind === 'model' ? view.assumed : [];
  const today = new Date();

  const downloadPdf = async () => {
    if (!ref.current) return;
    setBusy(true);
    try {
      const canvas = await html2canvas(ref.current, { scale: 2, backgroundColor: '#FFFFFF', logging: false });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const w = 210;
      const h = (canvas.height * w) / canvas.width;
      const img = canvas.toDataURL('image/jpeg', 0.92);
      let left = h;
      let y = 0;
      pdf.addImage(img, 'JPEG', 0, y, w, h);
      left -= 297;
      while (left > 0) {
        y -= 297;
        pdf.addPage();
        pdf.addImage(img, 'JPEG', 0, y, w, h);
        left -= 297;
      }
      pdf.save(`Cardiovascular_Report_${patientId.replace(/[^A-Za-z0-9-]/g, '')}_${today.toISOString().slice(0, 10)}.pdf`);
    } finally {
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

      <article className="rofr-page" ref={ref}>
        <header className="rofr-head">
          <div>
            <span className="rofr-eyebrow">AROHAN · CARDIOVASCULAR REPORT</span>
            <h1>{patientId}</h1>
            <p>
              Generated {today.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} from{' '}
              {view.reportCount > 1 ? `${view.reportCount} uploaded reports` : 'your uploaded report'}
              {report?.reportDate ? ` (report dated ${report.reportDate})` : ''}. Name and report ID removed.
            </p>
          </div>
          <dl className="rofr-who">
            <div><dt>Age</dt><dd>{f.age !== undefined ? `${f.age} years` : 'Not in report'}</dd></div>
            <div><dt>Sex</dt><dd>{f.sex === 'male' ? 'Male' : f.sex === 'female' ? 'Female' : 'Not in report'}</dd></div>
          </dl>
        </header>

        <section className={`rofr-result rofr-band-${(band ?? 'none').toLowerCase()}`}>
          <div className="rofr-result-value">
            <strong>{headline.kind === 'model' ? formatChance(headline.probability) : band ? 'High' : '—'}</strong>
            <span>{band ? `${band} risk` : 'No result'}</span>
          </div>
          <div>
            <h2>{headline.kind === 'none' ? 'Result' : headline.title}</h2>
            <p>{headline.kind === 'none' ? '' : headline.detail}</p>
            {headline.kind === 'model' && (view.cad?.raising.length ?? 0) > 0 && (
              <p>Main reasons: {view.cad!.raising.map((r, i) => (i === 0 ? r.label : r.label.charAt(0).toLowerCase() + r.label.slice(1))).join(', ')}.</p>
            )}
            {headline.kind === 'model' && (
              <p className="rofr-muted">The model learned from patients already referred for an angiogram, so it reads higher than for a routine check-up.</p>
            )}
            {assumed.length > 0 && <p className="rofr-muted">Not in your report, so assumed: {assumed.join(', ')}.</p>}
          </div>
        </section>

        <section>
          <h2>Values read from your report</h2>
          {values.length > 0 ? (
            <table className="rofr-table">
              <thead><tr><th>Value</th><th>Result</th></tr></thead>
              <tbody>
                {values.map((d, i) => (
                  <tr key={`${d.fieldKey}-${i}`}>
                    <td>{d.parameter}</td>
                    <td>{String(d.value)}{d.unit ? ` ${d.unit}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="rofr-muted">No values were read.</p>
          )}
          {notUsed.length > 0 && <p className="rofr-muted">Also in your report, not used by the app: {notUsed.join(', ')}.</p>}
        </section>

        <section>
          <h2>Your heart</h2>
          <p>
            <strong>Stage {stage.stage}: {stage.stageName}.</strong> Set from {BASIS_TEXT[progression.basis] ?? 'your report'}. The 3D heart in the
            app shows this stage; it is an illustration, not an image of your heart.
          </p>
        </section>

        {modelInputs.length > 0 && (
          <section>
            <h2>Risk model inputs</h2>
            <table className="rofr-table">
              <thead><tr><th>Input</th><th>Value used</th><th>Where it came from</th></tr></thead>
              <tbody>
                {modelInputs.map((m) => (
                  <tr key={m.key}>
                    <td>{m.label}</td>
                    <td>{m.value}</td>
                    <td className={m.source === 'report' ? '' : 'rofr-muted'}>{SOURCE_LABEL[m.source]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section>
          <h2>Next steps</h2>
          <ul>
            {nextSteps(f, band, headline.kind).map((s) => <li key={s}>{s}</li>)}
          </ul>
        </section>

        <footer className="rofr-foot">
          Research prototype by Hasprana Health Care Solutions. The risk model was trained on patients referred for angiography and is
          not a diagnosis or medical advice. Discuss your results with a doctor.
        </footer>
      </article>
    </div>
  );
}
