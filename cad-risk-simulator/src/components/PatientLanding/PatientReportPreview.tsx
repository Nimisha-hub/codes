import { Activity, FileText, Heart, UploadCloud } from 'lucide-react';
import { useSimStore } from '@/store/simStore';
import { formatChance, useReportView } from '@/features/reportView';

function formatReportDate(value?: string) {
  if (!value) return 'Not in report';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(date);
}

interface PatientReportPreviewProps {
  onOpenUpload: () => void;
  /** opens the full printable report (PDF preview and download) */
  onOpenFullReport?: () => void;
}

/** Patient summary from the uploaded report only (features/reportView). */
export function PatientReportPreview({ onOpenUpload, onOpenFullReport }: PatientReportPreviewProps) {
  const report = useSimStore((state) => state.uploadedReport);
  const { applied, fields: f, headline, reportCount, details } = useReportView();
  const patientId = (typeof window !== 'undefined' && window.sessionStorage?.getItem('arohan_patient_id')) || 'Not assigned';
  const notIn = <span className="lab-not-in-report">Not in report</span>;

  return (
    <main className="dashboard-content patient-report-content">
      <header className="patient-report-header">
        <div>
          <span className="patient-report-eyebrow">PATIENT SUMMARY</span>
          <h2>{patientId}</h2>
          <p>{applied ? `From ${reportCount > 1 ? `${reportCount} uploaded reports` : 'your uploaded report'}` : 'No report uploaded yet'}</p>
        </div>
        <div className="patient-report-actions">
          <span className={`patient-report-status${applied ? ' patient-report-status-applied' : ''}`}>
            <FileText aria-hidden="true" />
            {report?.status === 'analyzing' ? 'Processing report' : applied ? 'Report applied' : 'No report'}
          </span>
          {applied && onOpenFullReport && (
            <button type="button" className="dashboard-button dashboard-button-secondary" onClick={onOpenFullReport}>
              <FileText aria-hidden="true" />
              <span>Open full report (PDF)</span>
            </button>
          )}
        </div>
      </header>

      {!applied ? (
        <section className="patient-report-details">
          <article className="patient-report-detail-card">
            <div className="patient-report-empty">
              <p>{report?.status === 'analyzing' ? report.analysisStatusText ?? 'Your report is being processed.' : 'Upload a report to see your summary. Everything on this page comes from it.'}</p>
              <button type="button" className="dashboard-button dashboard-button-secondary" onClick={onOpenUpload}>
                <UploadCloud aria-hidden="true" />
                <span>Upload report</span>
              </button>
            </div>
          </article>
        </section>
      ) : (
        <>
          <section className="patient-report-identity" aria-label="Patient details">
            <div>
              <span>Anonymous ID</span>
              <strong>{patientId}</strong>
            </div>
            <div>
              <span>Age</span>
              <strong>{f.age !== undefined ? `${f.age} years` : notIn}</strong>
            </div>
            <div>
              <span>Sex</span>
              <strong>{f.sex === 'male' ? 'Male' : f.sex === 'female' ? 'Female' : notIn}</strong>
            </div>
            <div>
              <span>Report date</span>
              <strong>{formatReportDate(report?.reportDate)}</strong>
            </div>
          </section>

          <section className="patient-report-metrics" aria-label="Assessment values">
            <article className="patient-report-metric">
              <div><Activity aria-hidden="true" /><span>{headline.kind === 'model' ? 'Chance of CAD' : 'Result'}</span></div>
              <strong>
                {headline.kind === 'model'
                  ? formatChance(headline.probability)
                  : headline.kind === 'imaging' || headline.kind === 'known-disease' || headline.kind === 'test-finding'
                    ? 'From report'
                    : 'Not enough data'}
              </strong>
              <small>{'band' in headline ? `${headline.band} risk` : headline.kind === 'test-finding' ? 'Heart test finding: see your doctor' : 'See the Risk Engine page'}</small>
            </article>
            <article className="patient-report-metric">
              <div><Heart aria-hidden="true" /><span>Blood pressure</span></div>
              <strong>{f.systolic !== undefined ? <>{Math.round(f.systolic)}{f.diastolic !== undefined ? `/${Math.round(f.diastolic)}` : ''} <small>mmHg</small></> : notIn}</strong>
            </article>
            <article className="patient-report-metric">
              <div><Activity aria-hidden="true" /><span>Heart rate</span></div>
              <strong>{f.heartRate !== undefined ? <>{Math.round(f.heartRate)} <small>bpm</small></> : notIn}</strong>
            </article>
            <article className="patient-report-metric">
              <div><FileText aria-hidden="true" /><span>Body mass index</span></div>
              <strong>{f.bmi !== undefined ? <>{f.bmi.toFixed(1)} <small>kg/m²</small></> : notIn}</strong>
            </article>
          </section>

          <section className="patient-report-details">
            <article className="patient-report-detail-card">
              <div className="patient-report-detail-heading">
                <h3>{headline.kind === 'none' ? 'Result' : headline.title}</h3>
                <span>{details.length} values read</span>
              </div>
              <p className="patient-report-note">{headline.kind === 'none' ? '' : headline.detail}</p>
            </article>

            <article className="patient-report-detail-card">
              <div className="patient-report-detail-heading">
                <h3>Lipid highlights</h3>
                <span>From your report</span>
              </div>
              <dl className="patient-report-labs">
                <div>
                  <dt>Total cholesterol</dt>
                  <dd>{f.totalCholesterol !== undefined ? <>{Math.round(f.totalCholesterol)} <span>mg/dL</span></> : notIn}</dd>
                </div>
                <div>
                  <dt>LDL cholesterol</dt>
                  <dd>{f.ldl !== undefined ? <>{Math.round(f.ldl)} <span>mg/dL</span></> : notIn}</dd>
                </div>
                <div>
                  <dt>Lipoprotein(a)</dt>
                  <dd>{f.lpa !== undefined ? <>{f.lpa.toFixed(1)} <span>mg/dL</span></> : notIn}</dd>
                </div>
              </dl>
            </article>
          </section>
        </>
      )}
    </main>
  );
}
