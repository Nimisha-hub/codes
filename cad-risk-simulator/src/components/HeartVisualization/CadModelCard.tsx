import { CAD_MODEL_INFO, type CadResult } from '../../ml/cadModel';

interface Props {
  result: CadResult;
  /** true when the model's probability is what sets today's stage */
  drivesStage: boolean;
  /** why it doesn't set the stage (a CT grade or calcium score takes priority) */
  overriddenBy?: string;
  ageFromBand: boolean;
  /** BP or heart rate came from the live (simulated) readings, not a report */
  liveVitals: boolean;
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

export function CadModelCard({ result, drivesStage, overriddenBy, ageFromBand, liveVitals }: Props) {
  const { probability, reason, filled, raising, lowering } = result;

  return (
    <div className="card">
      <h3>CAD Model</h3>
      <p style={{ fontSize: 12, color: C.muted, marginTop: 0 }}>
        Trained model (logistic regression), runs in the browser. Tested on {CAD_MODEL_INFO.heldoutN} held-out patients: ROC-AUC{' '}
        {CAD_MODEL_INFO.heldoutAuroc.toFixed(2)}.
      </p>

      {probability === null ? (
        <div style={{ padding: 10, borderRadius: 9, background: C.box, fontSize: 13, color: C.ink }}>
          <strong>No result:</strong> {reason}.{' '}
          {overriddenBy ? `The heart follows ${overriddenBy} instead.` : 'The heart uses the risk factors instead.'}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <div style={{ fontSize: 30, fontWeight: 700, color: C.ink }}>{pct(probability)}</div>
            <div style={{ fontSize: 12, color: C.muted }}>
              chance of CAD
              <br />
              (≥50% narrowing on angiography)
            </div>
          </div>
          <p style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>
            {drivesStage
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
      {liveVitals && (
        <p style={{ fontSize: 12, color: C.warn, marginTop: 4 }}>
          Blood pressure and heart rate are the dashboard's live readings; the model expects resting values (after exercise they raise the result).
        </p>
      )}

      <details style={{ marginTop: 8, fontSize: 12, color: C.muted }}>
        <summary style={{ cursor: 'pointer' }}>About this model</summary>
        <ul style={{ paddingLeft: 18 }}>
          <li>
            Trained on {CAD_MODEL_INFO.patients} patients referred for coronary angiography ({CAD_MODEL_INFO.dataset}), {pct(CAD_MODEL_INFO.cadRate)} of
            whom had CAD, so its probabilities run higher than in a screening population.
          </li>
          <li>
            Uses age, sex, systolic BP, heart rate, hypertension, diabetes, family history, smoking, triglycerides, fasting glucose and typical chest
            pain. LDL and HDL are left out: in this data their effect runs backwards (many patients were already on statins). They still shape the
            progression speed.
          </li>
          <li>
            Cross-validated ROC-AUC {CAD_MODEL_INFO.cvAuroc.toFixed(2)}; 0.86-0.89 on 1,035 patients from Northern Bangladesh (general heart disease,
            not CAD).
          </li>
        </ul>
      </details>

      <p style={{ fontSize: 11, color: C.muted, marginTop: 10, borderTop: `1px solid ${C.line}`, paddingTop: 8 }}>Research prototype, not for clinical use.</p>
    </div>
  );
}
