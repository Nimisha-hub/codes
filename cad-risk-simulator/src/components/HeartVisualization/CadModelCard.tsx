import { CAD_MODEL_INFO, type CadResult } from '../../ml/cadModel';

interface Props {
  result: CadResult;
  /** true when the model's probability is what sets today's stage */
  drivesStage: boolean;
  /** why it doesn't set the stage (a CT grade or calcium score takes priority) */
  overriddenBy?: string;
  ageFromBand: boolean;
  /** the report's heart test shows reduced blood flow, which the model does not count */
  heartTestFinding?: boolean;
}

const pct = (p: number) => `${(100 * p).toFixed(0)}%`;

// dark heart-page theme (heart-visualization.enhanced.v2.css variables)
const C = {
  ink: 'var(--hv-ink, #e8eef8)',
  muted: 'var(--hv-muted, #8a99b3)',
  line: 'var(--hv-line, #1f2b3f)',
  warn: '#fbbf24',
  up: '#f87171',
  down: '#4ade80',
  box: 'rgba(148, 163, 184, 0.12)',
};
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

export function CadModelCard({ result, drivesStage, overriddenBy, ageFromBand, heartTestFinding = false }: Props) {
  const { probability, reason, filled, raising, lowering } = result;

  return (
    <div className="card">
      <h3>CAD Model</h3>
      <p style={{ fontSize: 12, color: C.muted, marginTop: 0 }}>
        Trained model (logistic regression), runs in the browser. Cross-validated on {CAD_MODEL_INFO.patients.toLocaleString('en-US')} patients:
        ROC-AUC {CAD_MODEL_INFO.cvAuroc.toFixed(2)}.
      </p>

      {heartTestFinding && (
        <div style={{ padding: 10, marginBottom: 10, borderRadius: 9, border: '1px solid #f59e0b', background: 'rgba(245, 158, 11, 0.12)', fontSize: 13, color: C.ink }}>
          <strong>Your heart test shows signs of reduced blood flow.</strong> That matters more than this estimate
          {probability === null ? '' : ', which does not count the test'}. Please discuss it with your doctor soon.
        </div>
      )}

      {probability === null ? (
        <div style={{ padding: 10, borderRadius: 9, background: C.box, fontSize: 13, color: C.ink }}>
          <strong>No result:</strong> {reason}.{' '}
          {heartTestFinding && !overriddenBy ? '' : overriddenBy ? `The heart follows ${overriddenBy} instead.` : 'The heart uses the risk factors instead.'}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <div style={{ fontSize: heartTestFinding ? 18 : 30, fontWeight: 700, color: C.ink }}>{pct(probability)}</div>
            <div style={{ fontSize: 12, color: C.muted }}>
              chance of CAD
              <br />
              (≥50% narrowing on angiography)
            </div>
          </div>
          <p style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>
            {heartTestFinding && drivesStage
              ? 'From your other values alone.'
              : drivesStage
              ? probability >= 0.5
                ? "Sets the heart's stage today: 50%+ narrowing is more likely than not."
                : 'Under 50%, so the risk factors place the plaque today (kept under 50% narrowing).'
              : overriddenBy
                ? `Not used for the stage: ${overriddenBy} takes priority.`
                : null}
          </p>

          {(raising.length > 0 || lowering.length > 0) && (
            <div style={{ fontSize: 12, color: C.ink, marginTop: 8, display: 'grid', gap: 4 }}>
              {raising.length > 0 && (
                <div>
                  <strong style={{ color: C.up }}>Raising it:</strong> {raising.map((f) => f.label).join(', ')}
                </div>
              )}
              {lowering.length > 0 && (
                <div>
                  <strong style={{ color: C.down }}>Lowering it:</strong> {lowering.map((f) => f.label).join(', ')}
                </div>
              )}
              <div style={{ color: C.muted }}>Compared with the average patient the model was trained on.</div>
            </div>
          )}
        </>
      )}

      {filled.length > 0 && (
        <p style={{ fontSize: 12, color: C.warn, marginTop: 8 }}>
          Not given, so set to the typical value:{' '}
          {filled.map((f) => `${f.label.toLowerCase()} (${fmt(f.value)}${f.unit ? ` ${f.unit}` : ''})`).join(', ')}.
        </p>
      )}
      {ageFromBand && (
        <p style={{ fontSize: 12, color: C.warn, marginTop: 4 }}>
          Age taken from the middle of the profile's age band; a report with the exact age is more accurate.
        </p>
      )}

      <details style={{ marginTop: 8, fontSize: 12, color: C.muted }}>
        <summary style={{ cursor: 'pointer' }}>About this model</summary>
        <ul style={{ paddingLeft: 18 }}>
          <li>
            Trained on {CAD_MODEL_INFO.patients.toLocaleString('en-US')} patients without known CAD who had CT coronary angiography (
            {CAD_MODEL_INFO.dataset}, CC BY 4.0), {pct(CAD_MODEL_INFO.cadRate)} of whom had CAD. They were sent for a heart scan, so its
            probabilities run higher than in a screening population.
          </li>
          <li>
            Uses age, sex, hypertension, diabetes, family history, smoking and typical chest pain. Blood pressure, heart rate, triglycerides and
            glucose don&apos;t move the score (the training data doesn&apos;t record them) but count towards having enough data. LDL and HDL added
            almost nothing; they still shape the progression speed.
          </li>
          <li>
            On patients it was not trained on: ROC-AUC 0.87 on 303 from Iran (angiography) and 0.83 on 760 from Northern Bangladesh (general heart
            disease, not CAD).
          </li>
        </ul>
      </details>

      <p style={{ fontSize: 11, color: C.muted, marginTop: 10, borderTop: `1px solid ${C.line}`, paddingTop: 8 }}>Research prototype, not for clinical use.</p>
    </div>
  );
}
