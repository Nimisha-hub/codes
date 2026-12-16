import { Activity, FileText, Heart, UploadCloud } from 'lucide-react';
import { useSimStore } from '@/store/simStore';

function formatReportDate(value?: string) {
  if (!value) return 'Not provided';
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

export function PatientReportPreview({ onOpenUpload, onOpenFullReport }: PatientReportPreviewProps) {
  const patientProfile = useSimStore((state) => state.patientProfile);
  const params = useSimStore((state) => state.params);
  const snapshot = useSimStore((state) => state.snapshot);
  const riskResult = useSimStore((state) => state.riskResult);
  const labInputs = useSimStore((state) => state.labInputs);
  const apoBPanel = useSimStore((state) => state.apoBPanel);
  const activeProfile = useSimStore((state) => state.activeProfile);
  const report = useSimStore((state) => state.uploadedReport);
  const fields = report?.extractedFields;
  const hasAppliedReport = report?.status === 'applied' || report?.status === 'success';
  const age = fields?.age ? `${fields.age} years` : patientProfile.ageRange;
  const sex = fields?.sex ?? patientProfile.sex;
  const heartRate = fields?.heartRate ?? snapshot?.heartRate ?? params.heartRate;
  const systolic = fields?.systolic ?? snapshot?.systolic ?? params.systolic;
  const diastolic = fields?.diastolic ?? snapshot?.diastolic ?? params.diastolic;
  const totalCholesterol = fields?.totalCholesterol ?? labInputs.totalCholesterol;
  const ldl = fields?.ldl ?? apoBPanel.ldl;
  const bmi =
    fields?.bmi ??
    patientProfile.weight / ((patientProfile.height / 100) * (patientProfile.height / 100));
  const patientId = fields?.patientId ?? report?.patientId ?? 'PT-001';
  const patientName =
    fields?.patientName ?? report?.patientName ?? patientProfile.name ?? 'Patient';
  const findings = report?.summaryNote?.trim();
  const statusLabel =
    report?.status === 'analyzing'
      ? 'Processing report'
      : hasAppliedReport
        ? 'Report applied'
        : 'Simulation snapshot';

  return (
    <main className="dashboard-content patient-report-content">
      <header className="patient-report-header">
        <div>
          <span className="patient-report-eyebrow">PATIENT SUMMARY</span>
          <h2>{patientName}</h2>
          <p>
            {hasAppliedReport
              ? `Processed from ${report?.fileName ?? 'uploaded report'}`
              : `Current values from ${activeProfile?.name ?? 'the active scenario'}`}
          </p>
        </div>
        <div className="patient-report-actions">
          <span className={`patient-report-status${hasAppliedReport ? ' patient-report-status-applied' : ''}`}>
            <FileText aria-hidden="true" />
            {statusLabel}
          </span>
          {onOpenFullReport && (
            <button type="button" className="dashboard-button dashboard-button-secondary" onClick={onOpenFullReport}>
              <FileText aria-hidden="true" />
              <span>Open full report (PDF)</span>
            </button>
          )}
        </div>
      </header>

      <section className="patient-report-identity" aria-label="Patient details">
        <div>
          <span>Patient ID</span>
          <strong>{patientId}</strong>
        </div>
        <div>
          <span>Age</span>
          <strong>{age}</strong>
        </div>
        <div>
          <span>Sex</span>
          <strong>{sex === 'female' ? 'Female' : 'Male'}</strong>
        </div>
        <div>
          <span>Report date</span>
          <strong>{hasAppliedReport ? formatReportDate(report?.reportDate ?? report?.timestamp) : 'Not available'}</strong>
        </div>
      </section>

      <section className="patient-report-metrics" aria-label="Assessment values">
        <article className="patient-report-metric">
          <div><Activity aria-hidden="true" /><span>Heart rate</span></div>
          <strong>{Math.round(heartRate)} <small>bpm</small></strong>
        </article>
        <article className="patient-report-metric">
          <div><Heart aria-hidden="true" /><span>Blood pressure</span></div>
          <strong>{Math.round(systolic)}/{Math.round(diastolic)} <small>mmHg</small></strong>
        </article>
        <article className="patient-report-metric">
          <div><Activity aria-hidden="true" /><span>{riskResult?.source === 'cad-model' ? 'Chance of CAD' : 'Risk score'}</span></div>
          <strong>
            {!riskResult
              ? 'Not calculated'
              : riskResult.source === 'cad-model'
                ? `${Math.round(riskResult.score)}%`
                : `${Math.round(riskResult.score)} / 100`}
          </strong>
          <small>
            {riskResult
              ? `${riskResult.band} risk${riskResult.source === 'cad-model' ? ' · trained model' : ' · rule-based'}`
              : 'No result available'}
          </small>
        </article>
        <article className="patient-report-metric">
          <div><FileText aria-hidden="true" /><span>Body mass index</span></div>
          <strong>{Number.isFinite(bmi) ? bmi.toFixed(1) : '—'} <small>kg/m²</small></strong>
        </article>
      </section>

      <section className="patient-report-details">
        <article className="patient-report-detail-card">
          <div className="patient-report-detail-heading">
            <h3>Report findings</h3>
            {report?.extractedCount !== undefined && (
              <span>{report.extractedCount} values extracted</span>
            )}
          </div>
          {report?.status === 'error' && (
            <p className="patient-report-error" role="alert">
              {report.errorMessage ?? 'The uploaded report could not be processed.'}
            </p>
          )}
          {findings ? (
            <p className="patient-report-note">{findings}</p>
          ) : hasAppliedReport ? (
            <p className="patient-report-note">
              No additional summary was included with this report.
            </p>
          ) : (
            <div className="patient-report-empty">
              <p>
                {report?.status === 'analyzing'
                  ? report.analysisStatusText ?? 'Your report is being processed.'
                  : 'No document has been processed. Current values reflect the active simulator scenario.'}
              </p>
              <button type="button" className="dashboard-button dashboard-button-secondary" onClick={onOpenUpload}>
                <UploadCloud aria-hidden="true" />
                <span>Upload report</span>
              </button>
            </div>
          )}
        </article>

        <article className="patient-report-detail-card">
          <div className="patient-report-detail-heading">
            <h3>Lipid highlights</h3>
            <span>{fields?.totalCholesterol !== undefined ? 'From report' : 'Current values'}</span>
          </div>
          <dl className="patient-report-labs">
            <div>
              <dt>Total cholesterol</dt>
              <dd>{Math.round(totalCholesterol)} <span>mg/dL</span></dd>
            </div>
            <div>
              <dt>LDL cholesterol</dt>
              <dd>{ldl.toFixed(1)} <span>mg/dL{fields?.ldl === undefined ? ' · estimated' : ''}</span></dd>
            </div>
            <div>
              <dt>Lipoprotein(a)</dt>
              <dd>{(fields?.lpa ?? labInputs.lpa).toFixed(1)} <span>mg/dL</span></dd>
            </div>
          </dl>
        </article>
      </section>
    </main>
  );
}
