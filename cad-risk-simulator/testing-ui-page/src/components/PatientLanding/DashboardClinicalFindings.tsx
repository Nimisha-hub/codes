import { FileText } from 'lucide-react';
import { useSimStore } from '@/store/simStore';

function formatValue(value: number | undefined) {
  return value === undefined || !Number.isFinite(value) ? '—' : Math.round(value).toString();
}

export function DashboardClinicalFindings() {
  const labInputs = useSimStore((state) => state.labInputs);
  const apoBPanel = useSimStore((state) => state.apoBPanel);
  const report = useSimStore((state) => state.uploadedReport);
  const fields = report?.status === 'applied' ? report.extractedFields : undefined;

  const findings = [
    {
      label: 'Total cholesterol',
      value: fields?.totalCholesterol ?? labInputs.totalCholesterol,
      source: fields?.totalCholesterol === undefined ? 'Current' : 'Report',
    },
    {
      label: 'LDL cholesterol',
      value: fields?.ldl ?? apoBPanel.ldl,
      source: fields?.ldl === undefined ? 'Calculated' : 'Report',
    },
    {
      label: 'HDL cholesterol',
      value: fields?.hdl ?? labInputs.hdl,
      source: fields?.hdl === undefined ? 'Current' : 'Report',
    },
    {
      label: 'Triglycerides',
      value: fields?.triglycerides ?? labInputs.triglycerides,
      source: fields?.triglycerides === undefined ? 'Current' : 'Report',
    },
    {
      label: 'ApoB',
      value: fields?.apoB ?? apoBPanel.apoB,
      source: fields?.apoB === undefined ? 'Panel' : 'Report',
    },
    {
      label: 'Lipoprotein(a)',
      value: fields?.lpa ?? labInputs.lpa,
      source: fields?.lpa === undefined ? 'Current' : 'Report',
    },
  ];

  return (
    <section className="dashboard-clinical-findings overview-card" aria-labelledby="dashboard-findings-title">
      <header className="dashboard-clinical-header">
        <h3 id="dashboard-findings-title">
          <FileText aria-hidden="true" />
          Key clinical findings
        </h3>
        <span>{fields ? 'From report' : 'Current values'}</span>
      </header>
      <div className="dashboard-clinical-grid">
        {findings.map((finding) => (
          <div className="dashboard-clinical-value" key={finding.label}>
            <span>{finding.label}</span>
            <strong>{formatValue(finding.value)} <small>mg/dL</small></strong>
            <em>{finding.source}</em>
          </div>
        ))}
      </div>
    </section>
  );
}
