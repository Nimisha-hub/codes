import { useReportView } from '@/features/reportView';

/**
 * Patient profile from the uploaded report only, read only. The editable profile form held
 * the demo patient's answers (smoking, history, symptoms); here each item is what the report
 * states, or "not in your report" with what the risk model counts instead.
 */
export function ReportProfilePreview() {
  const { fields: f, history } = useReportView();
  const patientId = (typeof window !== 'undefined' && window.sessionStorage?.getItem('arohan_patient_id')) || 'Not assigned';

  return (
    <main className="dashboard-content lab-report-content">
      <header className="lab-page-header">
        <div>
          <span className="lab-page-eyebrow">PATIENT PROFILE</span>
          <h2>From your report</h2>
          <p>Your name and report ID were removed on submit. To change anything here, upload an updated report.</p>
        </div>
      </header>

      <section className="lab-derived-section" aria-labelledby="profile-basic-title">
        <div className="lab-section-heading">
          <div>
            <h3 id="profile-basic-title">Patient</h3>
          </div>
        </div>
        <div className="lab-derived-grid">
          <div className="lab-derived-value">
            <span>Anonymous ID</span>
            <strong>{patientId}</strong>
          </div>
          <div className="lab-derived-value">
            <span>Age</span>
            <strong className={f.age === undefined ? 'lab-not-in-report' : undefined}>{f.age !== undefined ? `${f.age} years` : 'Not in report'}</strong>
          </div>
          <div className="lab-derived-value">
            <span>Sex</span>
            <strong className={f.sex === undefined ? 'lab-not-in-report' : undefined}>
              {f.sex === 'male' ? 'Male' : f.sex === 'female' ? 'Female' : 'Not in report'}
            </strong>
          </div>
          <div className="lab-derived-value">
            <span>Body mass index</span>
            <strong className={f.bmi === undefined ? 'lab-not-in-report' : undefined}>{f.bmi !== undefined ? f.bmi.toFixed(1) : 'Not in report'}</strong>
            {f.bmi !== undefined && <small>kg/m²</small>}
          </div>
        </div>
      </section>

      <section className="lab-derived-section" aria-labelledby="profile-history-title">
        <div className="lab-section-heading">
          <div>
            <h3 id="profile-history-title">History and symptoms</h3>
            <p>Read from your report&apos;s clinical history. Anything it doesn&apos;t mention is counted as shown by the risk model.</p>
          </div>
        </div>
        <div className="lab-derived-grid">
          {history.map((h) => (
            <div className="lab-derived-value" key={h.key}>
              <span>{h.label}</span>
              <strong className={h.value === undefined ? 'lab-not-in-report' : undefined}>{h.value ?? 'Not in report'}</strong>
              {h.value === undefined && <small>Risk model counts: {h.assumed}</small>}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
