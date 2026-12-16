import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useSimStore } from '@/store/simStore';
import { apoRatioFromState } from '@/features/apoRatio';
import { ReportUploadPanel } from '@/components/ReportUpload/ReportUploadPanel';

const STENOSIS_LABEL: Record<string, string> = {
  none: 'No significant stenosis',
  '<50%': 'Under 50% (mild)',
  '50-70%': '50–70% (moderate)',
  '>70%': 'Over 70% (severe)',
};
const PLAQUE_LABEL: Record<string, string> = {
  none: 'None',
  'non-calcified': 'Non-calcified',
  calcified: 'Calcified',
  mixed: 'Mixed',
};

/** A read-only value from a report; "Not reported" when the report didn't have it. */
function ReportValue({ label, value, unit, note }: { label: string; value?: string; unit?: string; note?: string }) {
  return (
    <div className="lab-derived-value">
      <span>{label}</span>
      <strong>{value ?? 'Not reported'}</strong>
      {value !== undefined && <small>{[unit, note].filter(Boolean).join(' · ')}</small>}
    </div>
  );
}

interface LabValueFieldProps {
  id: string;
  label: string;
  value: number;
  unit: string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}

function LabValueField({
  id,
  label,
  value,
  unit,
  min,
  max,
  step = 1,
  onChange,
}: LabValueFieldProps) {
  return (
    <div className="lab-value-field">
      <label htmlFor={id}>{label}</label>
      <div className="lab-input-wrap">
        <input
          id={id}
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(event) => {
            const nextValue = event.currentTarget.valueAsNumber;
            if (Number.isFinite(nextValue)) onChange(nextValue);
          }}
        />
        <span>{unit}</span>
      </div>
    </div>
  );
}

export function LabReportPreview() {
  const [manualOpen, setManualOpen] = useState(false);
  const labInputs = useSimStore((state) => state.labInputs);
  const apoBPanel = useSimStore((state) => state.apoBPanel);
  const reportFields = useSimStore((state) =>
    state.uploadedReport?.status === 'applied' ? state.uploadedReport.extractedFields : undefined
  );
  const fai = useSimStore((state) => state.fai);
  const cac = useSimStore((state) => state.cac);
  const setLabInputs = useSimStore((state) => state.setLabInputs);
  const setFai = useSimStore((state) => state.setFai);
  const setCac = useSimStore((state) => state.setCac);
  const report = useSimStore(
    useShallow((state) => ({
      apoA1: state.apoA1,
      ratioValue: apoRatioFromState(state)?.value,
      ratioSource: apoRatioFromState(state)?.source,
      hsCRP: state.hsCRP,
      hba1c: state.hba1c,
      fastingGlucose: state.fastingGlucose,
      postprandialGlucose: state.postprandialGlucose,
      plaqueType: state.plaqueType,
      plaqueLocation: state.plaqueLocation,
      stenosisSeverity: state.stenosisSeverity,
    }))
  );

  // The store's panel already holds a report's LDL / ApoB once applied; "reported" only
  // while the value shown is still the report's (editing the lipids recalculates it).
  const ldlValue = apoBPanel.ldl;
  const apoBValue = apoBPanel.apoB;
  const ldlReported = reportFields?.ldl !== undefined && Math.round(ldlValue) === Math.round(reportFields.ldl);
  const apoBReported = reportFields?.apoB !== undefined && Math.round(apoBValue) === Math.round(reportFields.apoB);
  const ldlAvailable = ldlReported || apoBPanel.friedewaldValid;
  const hasApoA1 = report.apoA1 != null && report.apoA1 > 0;
  const given = (v: number) => (v > 0 ? v : undefined);
  const hasCt = report.stenosisSeverity !== 'none' || report.plaqueType !== 'none' || report.plaqueLocation.length > 0;

  return (
    <main className="dashboard-content lab-report-content">
      <header className="lab-page-header">
        <div>
          <span className="lab-page-eyebrow">LABORATORY & IMAGING</span>
          <h2>Patient lab report</h2>
          <p>Edit measured values; derived lipid values update with the simulator.</p>
        </div>
        <button type="button" className="lab-entry-badge lab-entry-button" onClick={() => setManualOpen(true)}>
          Manual entry
        </button>
      </header>

      <section className="lab-marker-grid" aria-label="Imaging markers">
        <article className="lab-marker-card">
          <div className="lab-marker-heading">
            <div>
              <span>FAT ATTENUATION INDEX</span>
              <strong>FAI</strong>
            </div>
            <span>Imaging</span>
          </div>
          <LabValueField
            id="lab-fai"
            label="Recorded value"
            value={fai}
            unit="HU"
            min={-190}
            max={-30}
            step={0.1}
            onChange={setFai}
          />
        </article>
        <article className="lab-marker-card">
          <div className="lab-marker-heading">
            <div>
              <span>CORONARY ARTERY CALCIUM</span>
              <strong>CAC score</strong>
            </div>
            <span>Imaging</span>
          </div>
          <LabValueField
            id="lab-cac"
            label="Recorded value"
            value={cac}
            unit="AU"
            min={0}
            step={1}
            onChange={setCac}
          />
        </article>
      </section>

      <section className="lab-section" aria-labelledby="lipid-panel-title">
        <div className="lab-section-heading">
          <div>
            <h3 id="lipid-panel-title">Lipid panel</h3>
            <p>Reported inputs and calculated values</p>
          </div>
          <span>mg/dL</span>
        </div>
        <div className="lab-input-grid">
          <LabValueField
            id="lab-total-cholesterol"
            label="Total cholesterol"
            value={labInputs.totalCholesterol}
            unit="mg/dL"
            min={100}
            max={400}
            onChange={(value) => setLabInputs({ totalCholesterol: value })}
          />
          <LabValueField
            id="lab-hdl"
            label="HDL cholesterol"
            value={labInputs.hdl}
            unit="mg/dL"
            min={20}
            max={100}
            onChange={(value) => setLabInputs({ hdl: value })}
          />
          <LabValueField
            id="lab-triglycerides"
            label="Triglycerides"
            value={labInputs.triglycerides}
            unit="mg/dL"
            min={30}
            max={600}
            onChange={(value) => setLabInputs({ triglycerides: value }, true)}
          />
          <LabValueField
            id="lab-lpa"
            label="Lipoprotein(a)"
            value={labInputs.lpa}
            unit="mg/dL"
            min={0}
            max={200}
            onChange={(value) => setLabInputs({ lpa: value })}
          />
        </div>
      </section>

      <section className="lab-derived-section" aria-label="Calculated lipid values">
        <div className="lab-section-heading">
          <div>
            <h3>Calculated panel</h3>
            <p>Estimates based on the entered lipid values</p>
          </div>
        </div>
        <div className="lab-derived-grid">
          <div className="lab-derived-value">
            <span>LDL cholesterol</span>
            <strong>{ldlAvailable ? ldlValue.toFixed(1) : 'Unavailable'}</strong>
            {ldlAvailable && (
              <small>mg/dL · {ldlReported ? 'reported' : 'estimated'}</small>
            )}
          </div>
          <div className="lab-derived-value">
            <span>Non-HDL cholesterol</span>
            <strong>{apoBPanel.nonHDL.toFixed(1)}</strong>
            <small>mg/dL · calculated</small>
          </div>
          <div className="lab-derived-value">
            <span>Apolipoprotein B</span>
            <strong>{apoBValue.toFixed(1)}</strong>
            <small>mg/dL · {apoBReported ? 'reported' : 'estimated'}</small>
          </div>
          <ReportValue
            label="Apolipoprotein A1"
            value={hasApoA1 ? String(report.apoA1) : undefined}
            unit="mg/dL"
            note="reported"
          />
          <div className="lab-derived-value">
            <span>ApoB / ApoA1 ratio</span>
            <strong>{report.ratioValue !== undefined ? report.ratioValue.toFixed(2) : 'Not available'}</strong>
            <small>
              {report.ratioValue === undefined
                ? 'needs a measured ApoA1 or ratio'
                : report.ratioSource === 'report'
                  ? 'reported · desirable under 0.80'
                  : `ApoB${apoBReported ? '' : ' (estimated)'} ÷ measured ApoA1 · desirable under 0.80`}
            </small>
          </div>
        </div>
        {!ldlAvailable && (
          <p className="lab-estimate-note" role="status">
            LDL estimate is unavailable when triglycerides exceed 400 mg/dL.
          </p>
        )}
        <p className="lab-estimate-note">
          Calculated values are estimates, not direct measurements. ApoA1 and the ApoB / ApoA1 ratio are only shown when measured.
        </p>
      </section>

      <section className="lab-derived-section" aria-labelledby="lab-metabolic-title">
        <div className="lab-section-heading">
          <div>
            <h3 id="lab-metabolic-title">Blood sugar & inflammation</h3>
            <p>From the applied report or manual entry</p>
          </div>
        </div>
        <div className="lab-derived-grid">
          <ReportValue label="hs-CRP" value={given(report.hsCRP)?.toFixed(1)} unit="mg/L" />
          <ReportValue label="HbA1c" value={given(report.hba1c)?.toFixed(1)} unit="%" />
          <ReportValue label="Fasting glucose" value={given(report.fastingGlucose)?.toFixed(0)} unit="mg/dL" />
          <ReportValue label="Post-meal glucose" value={given(report.postprandialGlucose)?.toFixed(0)} unit="mg/dL" />
        </div>
      </section>

      <section className="lab-derived-section" aria-labelledby="lab-ct-title">
        <div className="lab-section-heading">
          <div>
            <h3 id="lab-ct-title">Coronary CT angiography</h3>
            <p>From the applied report or manual entry</p>
          </div>
        </div>
        <div className="lab-derived-grid">
          <ReportValue label="Stenosis grade" value={hasCt ? STENOSIS_LABEL[report.stenosisSeverity] : undefined} />
          <ReportValue label="Plaque type" value={hasCt ? PLAQUE_LABEL[report.plaqueType] : undefined} />
          <ReportValue
            label="Plaque location"
            value={report.plaqueLocation.length > 0 ? report.plaqueLocation.join(', ') : undefined}
          />
        </div>
      </section>

      <ReportUploadPanel isOpen={manualOpen} onClose={() => setManualOpen(false)} />
    </main>
  );
}
