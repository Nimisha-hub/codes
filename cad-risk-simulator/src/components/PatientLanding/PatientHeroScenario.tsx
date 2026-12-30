import { useSimStore } from '@/store/simStore';
import { useReportView } from '@/features/reportView';
import { bandTone } from '@/ml/cadModel';

export type RiskLevel = 'low' | 'moderate' | 'high';

export function usePatientScenarioStatus() {
  // Report values only (features/reportView): no demo scenario names or simulated risk.
  const uploadedReport = useSimStore((s) => s.uploadedReport);
  const { applied, reportCount, headline } = useReportView();
  const scenarioName = !applied ? 'No report yet' : reportCount > 1 ? `${reportCount} reports applied` : 'Report applied';
  const band = 'band' in headline ? headline.band : undefined;
  const isTest = headline.kind === 'test-finding';
  const riskLevel: RiskLevel | null = band ? bandTone(band) : isTest ? 'moderate' : null;
  const riskLabel = band ? `${band} risk` : isTest ? 'Heart test finding' : applied ? 'No result' : 'No report';
  return { scenarioName, riskLevel, riskLabel, uploadedReport };
}

interface PatientHeroScenarioProps {
  showScenario?: boolean;
}

export function PatientHeroScenario({ showScenario = true }: PatientHeroScenarioProps) {
  const { scenarioName, riskLevel } = usePatientScenarioStatus();
  const { fields } = useReportView();
  // the anonymous ID given on submit; the report's own name and ID are removed
  const patientId =
    (typeof window !== 'undefined' && window.sessionStorage?.getItem('arohan_patient_id')) || 'Not assigned';
  const ageDisplay = fields.age !== undefined ? `${fields.age} years` : 'Not in report';
  const genderDisplay = fields.sex === 'male' ? 'Male' : fields.sex === 'female' ? 'Female' : 'Not in report';
  const riskToken = riskLevel === 'moderate' ? 'mod' : riskLevel ?? 'low';
  const dotColor = riskLevel ? `var(--risk-${riskToken})` : 'var(--t3)';
  const pillBg = riskLevel ? `var(--risk-${riskToken}-bg)` : 'var(--surface-2)';
  const pillBorder = riskLevel ? `var(--risk-${riskToken}-border)` : 'var(--line)';
  const pillColor = riskLevel ? `var(--risk-${riskToken})` : 'var(--t2)';

  return (
    <section className="overview-patient-strip" aria-label="Patient and scenario summary">
      <div className="overview-patient-strip-left">
        <div className="overview-patient-field">
          <span className="overview-patient-field-label">PATIENT ID:</span>
          <span className="overview-patient-field-value font-tabular">{patientId}</span>
        </div>

        <div className="overview-patient-divider" />

        <div className="overview-patient-field">
          <span className="overview-patient-field-label">AGE:</span>
          <span className="overview-patient-field-value">{ageDisplay}</span>
        </div>

        <div className="overview-patient-divider" />

        <div className="overview-patient-field">
          <span className="overview-patient-field-label">GENDER:</span>
          <span className="overview-patient-field-value">{genderDisplay}</span>
        </div>
      </div>

      {showScenario && (
        <div className="overview-patient-strip-right">
          <span className="overview-scenario-eyebrow-text">SOURCE:</span>
          <div
            className="overview-scenario-pill"
            style={{
              backgroundColor: pillBg,
              borderColor: pillBorder,
              color: pillColor,
            }}
          >
            <span className="overview-scenario-dot" style={{ backgroundColor: dotColor }} />
            <span>{scenarioName}</span>
          </div>
        </div>
      )}
    </section>
  );
}
