import { useReportView } from '@/features/reportView';
import { resolveApoBApoA1Ratio } from '@/features/apoRatio';

const STENOSIS_LABEL: Record<string, string> = {
  none: 'No significant narrowing',
  '<50%': 'Under 50% (mild)',
  '50-70%': '50–69% (moderate)',
  '>70%': '70% or more (severe)',
};
const PLAQUE_LABEL: Record<string, string> = {
  none: 'None',
  'non-calcified': 'Non-calcified',
  calcified: 'Calcified',
  mixed: 'Mixed',
};

/** A read-only value from the report; "Not in report" when the report doesn't have it. */
function ReportValue({ label, value, unit, note }: { label: string; value?: string; unit?: string; note?: string }) {
  return (
    <div className="lab-derived-value">
      <span>{label}</span>
      <strong className={value === undefined ? 'lab-not-in-report' : undefined}>{value ?? 'Not in report'}</strong>
      {value !== undefined && (unit || note) && <small>{[unit, note].filter(Boolean).join(' · ')}</small>}
    </div>
  );
}

const num = (v: number | undefined, digits = 0) => (v === undefined || !Number.isFinite(v) ? undefined : v.toFixed(digits));

/**
 * The uploaded report's values, read only. The page used to hold editable lipid fields
 * prefilled with the demo patient's values; everything here now comes from the report, and
 * the only calculations are from report values (marked "calculated from your report").
 */
export function LabReportPreview() {
  const { fields: f, notUsed } = useReportView();
  // Friedewald LDL only from the report's own total cholesterol, HDL and triglycerides (TG < 400)
  const ldlCalc =
    f.ldl === undefined && f.totalCholesterol !== undefined && f.hdl !== undefined && f.triglycerides !== undefined && f.triglycerides < 400
      ? f.totalCholesterol - f.hdl - f.triglycerides / 5
      : undefined;
  const nonHdl = f.totalCholesterol !== undefined && f.hdl !== undefined ? f.totalCholesterol - f.hdl : undefined;
  const ratio = resolveApoBApoA1Ratio(f.apoBApoa1Ratio, f.apoA1, f.apoB ?? 0);

  return (
    <main className="dashboard-content lab-report-content">
      <header className="lab-page-header">
        <div>
          <span className="lab-page-eyebrow">LABORATORY & IMAGING</span>
          <h2>Values from your report</h2>
          <p>Read from the report you uploaded. To change a value, upload an updated report.</p>
        </div>
      </header>

      <section className="lab-derived-section" aria-labelledby="lab-lipids-title">
        <div className="lab-section-heading">
          <div>
            <h3 id="lab-lipids-title">Lipid panel</h3>
          </div>
        </div>
        <div className="lab-derived-grid">
          <ReportValue label="Total cholesterol" value={num(f.totalCholesterol)} unit="mg/dL" />
          <ReportValue label="LDL cholesterol" value={num(f.ldl ?? ldlCalc)} unit="mg/dL" note={f.ldl === undefined && ldlCalc !== undefined ? 'calculated from your report' : undefined} />
          <ReportValue label="HDL cholesterol" value={num(f.hdl)} unit="mg/dL" />
          <ReportValue label="Triglycerides" value={num(f.triglycerides)} unit="mg/dL" />
          <ReportValue label="Non-HDL cholesterol" value={num(nonHdl)} unit="mg/dL" note={nonHdl !== undefined ? 'calculated from your report' : undefined} />
          <ReportValue label="VLDL cholesterol" value={num(f.vldl)} unit="mg/dL" />
          <ReportValue label="ApoB" value={num(f.apoB)} unit="mg/dL" />
          <ReportValue label="ApoA1" value={num(f.apoA1)} unit="mg/dL" />
          <ReportValue label="ApoB / ApoA1 ratio" value={ratio ? ratio.value.toFixed(2) : undefined} note={ratio?.source === 'measured-apoa1' ? 'calculated from your report' : undefined} />
          <ReportValue label="Lipoprotein(a)" value={num(f.lpa)} unit="mg/dL" />
        </div>
      </section>

      <section className="lab-derived-section" aria-labelledby="lab-metabolic-title">
        <div className="lab-section-heading">
          <div>
            <h3 id="lab-metabolic-title">Blood sugar & inflammation</h3>
          </div>
        </div>
        <div className="lab-derived-grid">
          <ReportValue label="Fasting glucose" value={num(f.fastingGlucose)} unit="mg/dL" />
          <ReportValue label="Post-meal glucose" value={num(f.postprandialGlucose)} unit="mg/dL" />
          <ReportValue label="HbA1c" value={num(f.hba1c, 1)} unit="%" />
          <ReportValue label="hs-CRP" value={num(f.hsCRP, 1)} unit="mg/L" />
        </div>
      </section>

      <section className="lab-derived-section" aria-labelledby="lab-vitals-title">
        <div className="lab-section-heading">
          <div>
            <h3 id="lab-vitals-title">Vitals</h3>
          </div>
        </div>
        <div className="lab-derived-grid">
          <ReportValue
            label="Blood pressure"
            value={f.systolic !== undefined ? `${Math.round(f.systolic)}${f.diastolic !== undefined ? ` / ${Math.round(f.diastolic)}` : ''}` : undefined}
            unit="mmHg"
          />
          <ReportValue label="Heart rate" value={num(f.heartRate)} unit="bpm" />
          <ReportValue label="Body mass index" value={num(f.bmi, 1)} unit="kg/m²" />
        </div>
      </section>

      <section className="lab-derived-section" aria-labelledby="lab-ct-title">
        <div className="lab-section-heading">
          <div>
            <h3 id="lab-ct-title">Heart scans</h3>
          </div>
        </div>
        <div className="lab-derived-grid">
          <ReportValue label="Calcium score (CAC)" value={num(f.cac)} unit="Agatston" />
          <ReportValue label="Coronary narrowing" value={f.stenosisSeverity ? STENOSIS_LABEL[f.stenosisSeverity] : undefined} />
          <ReportValue label="Plaque type" value={f.plaqueType ? PLAQUE_LABEL[f.plaqueType] ?? f.plaqueType : undefined} />
          <ReportValue label="Plaque location" value={f.plaqueLocation?.length ? f.plaqueLocation.join(', ') : undefined} />
          <ReportValue label="Fat attenuation (FAI)" value={num(f.fai, 1)} unit="HU" />
        </div>
        {notUsed.length > 0 && (
          <p className="lab-estimate-note">Also in your report, shown as text only and not used: {notUsed.join(', ')}.</p>
        )}
      </section>
    </main>
  );
}
