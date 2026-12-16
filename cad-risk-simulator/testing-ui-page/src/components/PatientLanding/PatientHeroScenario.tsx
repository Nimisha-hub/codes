import { useSimStore } from '@/store/simStore';

export type RiskLevel = 'low' | 'moderate' | 'high';

export function usePatientScenarioStatus() {
  const activeProfile = useSimStore((s) => s.activeProfile);
  const selectedCategory = useSimStore((s) => s.selectedCategory);
  const uploadedReport = useSimStore((s) => s.uploadedReport);
  const uploadedReports = useSimStore((s) => s.uploadedReports);
  const riskResult = useSimStore((s) => s.riskResult);

  let scenarioName = 'Healthy — Baseline';
  let isHealthy = true;

  if (uploadedReport?.status === 'applied') {
    if (uploadedReports && uploadedReports.length > 1) {
      scenarioName = `${uploadedReports.length} Reports Applied`;
    } else {
      scenarioName = 'Report Applied';
    }
    isHealthy = (riskResult?.band ?? 'Low') === 'Low';
  } else if (activeProfile) {
    scenarioName = activeProfile.name;
    isHealthy = activeProfile.category === 'healthy';
  } else if (selectedCategory === 'cad') {
    scenarioName = 'CAD / Cardiac Concern';
    isHealthy = false;
  } else if (selectedCategory === 'cvd') {
    scenarioName = 'Cardiovascular Concern';
    isHealthy = false;
  }

  const riskLevel: RiskLevel = isHealthy
    ? 'low'
    : riskResult?.band === 'High'
      ? 'high'
      : 'moderate';

  return { scenarioName, riskLevel, uploadedReport };
}

interface PatientHeroScenarioProps {
  showScenario?: boolean;
}

export function PatientHeroScenario({ showScenario = true }: PatientHeroScenarioProps) {
  const patientProfile = useSimStore((s) => s.patientProfile);
  const { scenarioName, riskLevel, uploadedReport } = usePatientScenarioStatus();
  const patientId =
    uploadedReport?.patientId
      ? uploadedReport.patientId
      : uploadedReport?.patientName && uploadedReport.patientName.startsWith('P-')
        ? uploadedReport.patientName
        : typeof window !== 'undefined' && window.sessionStorage?.getItem('arohan_patient_id')
          ? window.sessionStorage.getItem('arohan_patient_id')!
          : 'PT-001';
  const ageDisplay = patientProfile.ageRange || '40-49';
  const genderDisplay =
    patientProfile.sex === 'male'
      ? 'Male'
      : patientProfile.sex === 'female'
        ? 'Female'
        : 'Male';
  const riskToken = riskLevel === 'moderate' ? 'mod' : riskLevel;
  const dotColor = `var(--risk-${riskToken})`;
  const pillBg = `var(--risk-${riskToken}-bg)`;
  const pillBorder = `var(--risk-${riskToken}-border)`;
  const pillColor = `var(--risk-${riskToken})`;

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
          <span className="overview-scenario-eyebrow-text">CURRENT SCENARIO:</span>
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
