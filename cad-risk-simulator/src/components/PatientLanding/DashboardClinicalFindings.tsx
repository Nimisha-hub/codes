import { FileText } from 'lucide-react';
import { useReportView } from '@/features/reportView';

/** Blood test values from the uploaded report only; anything else is "not in report". */
export function DashboardClinicalFindings() {
  const { fields } = useReportView();

  const findings: { label: string; value?: number; unit: string; digits?: number }[] = [
    { label: 'Total cholesterol', value: fields.totalCholesterol, unit: 'mg/dL' },
    { label: 'LDL cholesterol', value: fields.ldl, unit: 'mg/dL' },
    { label: 'HDL cholesterol', value: fields.hdl, unit: 'mg/dL' },
    { label: 'Triglycerides', value: fields.triglycerides, unit: 'mg/dL' },
    { label: 'Fasting glucose', value: fields.fastingGlucose, unit: 'mg/dL' },
    { label: 'HbA1c', value: fields.hba1c, unit: '%', digits: 1 },
    { label: 'ApoB', value: fields.apoB, unit: 'mg/dL' },
    { label: 'Lipoprotein(a)', value: fields.lpa, unit: 'mg/dL' },
    { label: 'hs-CRP', value: fields.hsCRP, unit: 'mg/L', digits: 1 },
  ];
  const given = findings.filter((f) => f.value !== undefined && Number.isFinite(f.value));

  return (
    <section className="dashboard-clinical-findings overview-card" aria-labelledby="dashboard-findings-title">
      <header className="dashboard-clinical-header">
        <h3 id="dashboard-findings-title">
          <FileText aria-hidden="true" />
          Blood test results
        </h3>
        <span>From your report</span>
      </header>
      {given.length > 0 ? (
        <div className="dashboard-clinical-grid">
          {given.map((finding) => (
            <div className="dashboard-clinical-value" key={finding.label}>
              <span>{finding.label}</span>
              <strong>
                {finding.digits ? finding.value!.toFixed(finding.digits) : Math.round(finding.value!)} <small>{finding.unit}</small>
              </strong>
            </div>
          ))}
        </div>
      ) : (
        <p className="overview-not-in-report">Your report has no blood test results.</p>
      )}
    </section>
  );
}
