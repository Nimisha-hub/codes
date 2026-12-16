import { useSimStore } from '@/store/simStore';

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
  const labInputs = useSimStore((state) => state.labInputs);
  const apoBPanel = useSimStore((state) => state.apoBPanel);
  const reportFields = useSimStore((state) => state.uploadedReport?.extractedFields);
  const fai = useSimStore((state) => state.fai);
  const cac = useSimStore((state) => state.cac);
  const setLabInputs = useSimStore((state) => state.setLabInputs);
  const setFai = useSimStore((state) => state.setFai);
  const setCac = useSimStore((state) => state.setCac);
  const ldlValue = reportFields?.ldl ?? apoBPanel.ldl;
  const apoBValue = reportFields?.apoB ?? apoBPanel.apoB;
  const ldlAvailable = reportFields?.ldl !== undefined || apoBPanel.friedewaldValid;

  return (
    <main className="dashboard-content lab-report-content">
      <header className="lab-page-header">
        <div>
          <span className="lab-page-eyebrow">LABORATORY & IMAGING</span>
          <h2>Patient lab report</h2>
          <p>Edit measured values; derived lipid values update with the simulator.</p>
        </div>
        <span className="lab-entry-badge">Manual entry</span>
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
              <small>mg/dL · {reportFields?.ldl !== undefined ? 'reported' : 'estimated'}</small>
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
            <small>mg/dL · {reportFields?.apoB !== undefined ? 'reported' : 'estimated'}</small>
          </div>
        </div>
        {!ldlAvailable && (
          <p className="lab-estimate-note" role="status">
            LDL estimate is unavailable when triglycerides exceed 400 mg/dL.
          </p>
        )}
        <p className="lab-estimate-note">
          Calculated values are estimates, not direct measurements.
        </p>
      </section>
    </main>
  );
}
