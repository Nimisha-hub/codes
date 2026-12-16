import { useEffect, useMemo, useRef, useState } from 'react';
import { useSimStore } from '../../store/simStore';
import { LEAD_NAMES } from '../../ml/echonextResNet34';
import type { LeadName } from '../../ml/echonextResNet34';
import type { PhysiologicalSnapshot } from '../../fusion';
import { WEIGHTS } from '../../riskEngine';
import type { RiskContributions } from '../../riskEngine';
import { TriangleAlert } from 'lucide-react';
import { CAD_MODEL_INFO } from '../../ml/cadModel';

function PageHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <header className="analysis-page-header">
      <span className="analysis-eyebrow">{eyebrow}</span>
      <h2 className="analysis-title">{title}</h2>
      <p className="analysis-description">{description}</p>
    </header>
  );
}

function WaveformTrace({ lead, samples }: { lead: LeadName; samples: number[] }) {
  const points = useMemo(() => {
    const stride = Math.max(1, Math.floor(samples.length / 64));
    const values = samples.filter((_, index) => index % stride === 0);
    if (values.length < 2) return '';

    const min = Math.min(...values);
    const range = Math.max(0.08, Math.max(...values) - min);
    return values
      .map((value, index) => {
        const x = (index / (values.length - 1)) * 180;
        const y = 34 - ((value - min) / range) * 28;
        return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [samples]);

  return (
    <div className="echo-lead">
      <div className="echo-lead-heading">
        <strong>{lead}</strong>
        <span>{samples[samples.length - 1]?.toFixed(2) ?? '—'} mV</span>
      </div>
      <svg viewBox="0 0 180 40" role="img" aria-label={`ECG lead ${lead}`}>
        <path d="M0 20 H180" className="echo-baseline" />
        <path d={points || 'M0 20 H180'} className="echo-waveform-line" />
      </svg>
    </div>
  );
}

const echoPredictions = [
  { key: 'MI', label: 'Myocardial infarction', cutoff: 0.35, tone: 'high' },
  { key: 'STTC', label: 'ST-T changes / ischemia', cutoff: 0.33, tone: 'moderate' },
  { key: 'CD', label: 'Conduction disturbance', cutoff: 0.28, tone: 'accent' },
  { key: 'HYP', label: 'Ventricular hypertrophy', cutoff: 0.25, tone: 'moderate' },
  { key: 'NORM', label: 'Normal sinus rhythm', cutoff: 0.44, tone: 'low' },
  { key: 'SHD', label: 'Structural heart disease', cutoff: 0.3, tone: 'high' },
] as const;

const echoScenarios = [
  { id: 'healthy-baseline', label: 'Healthy baseline' },
  { id: 'cad-cardiac-concern', label: 'Cardiac concern' },
  { id: 'cad-high-stress-low-hrv', label: 'High stress' },
  { id: 'cvd-atrial-fibrillation', label: 'Atrial fibrillation' },
];

export function EchoNextPreview() {
  const result = useSimStore(s => s.echonextResult);
  const applyProfile = useSimStore(s => s.applyProfile);
  const runEchoNext = useSimStore(s => s.runEchoNext);
  const [lastRun, setLastRun] = useState<string | null>(null);

  const runInference = () => {
    runEchoNext();
    setLastRun(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  };

  const featureRows = [
    {
      label: 'ST segment offset',
      value: `${result.lowerFeatures.stSegmentElevationMv > 0 ? '+' : ''}${result.lowerFeatures.stSegmentElevationMv.toFixed(2)} mV`,
      note: 'Reference: −0.05 to +0.05 mV',
      concerning: Math.abs(result.lowerFeatures.stSegmentElevationMv) > 0.05,
    },
    {
      label: 'QRS duration',
      value: `${result.lowerFeatures.qrsDurationMs} ms`,
      note: 'Reference: 80–100 ms',
      concerning: result.lowerFeatures.qrsDurationMs > 115,
    },
    {
      label: 'P-wave status',
      value: result.lowerFeatures.pWaveDetected ? 'Present' : 'Not detected',
      note: 'Model-detected waveform feature',
      concerning: !result.lowerFeatures.pWaveDetected,
    },
  ];

  const territoryRows = [
    { label: 'Anterior · V1–V4', value: result.deeperPatterns.anteriorTerritorialIschemia },
    { label: 'Inferior · II, III, aVF', value: result.deeperPatterns.inferiorTerritorialIschemia },
  ];

  return (
    <main className="analysis-page">
      <div className="echo-page-heading">
        <PageHeader
          eyebrow="MODEL ANALYSIS · ECHONEXT"
          title="EchoNext CNN diagnostic summary"
          description="Simulator inference from a generated 12-lead ECG. Outputs are for demonstration, not clinical diagnosis."
        />
        <div className="echo-run-controls">
          <span className="analysis-status">
            <span className="analysis-status-dot" />
            Model ready · {result.latencyMs} ms
          </span>
          <button type="button" className="analysis-button analysis-button-primary" onClick={runInference}>
            Re-run inference
          </button>
          {lastRun && <span className="analysis-updated">Updated {lastRun}</span>}
        </div>
      </div>

      <section className="analysis-card echo-scenario-strip" aria-label="Quick patient scenarios">
        <div>
          <strong>Quick scenarios</strong>
          <span>Apply a preset and rerun the model against its simulated signals.</span>
        </div>
        <div className="echo-scenario-buttons">
          {echoScenarios.map(scenario => (
            <button
              key={scenario.id}
              type="button"
              className="analysis-chip"
              onClick={() => applyProfile(scenario.id)}
            >
              {scenario.label}
            </button>
          ))}
        </div>
      </section>

      <div className="analysis-two-column">
        <section className="analysis-card analysis-section">
          <div className="analysis-card-heading">
            <div>
              <span className="analysis-eyebrow">PRIMARY DIAGNOSTIC HEAD</span>
              <h3>Disease probabilities</h3>
            </div>
            <span className="analysis-tag">Cutoff review</span>
          </div>
          <div className="echo-prediction-list">
            {echoPredictions.map(item => {
              const probability = result.predictions[item.key];
              const flagged = probability >= item.cutoff;
              return (
                <article className="echo-prediction" key={item.key}>
                  <div className="echo-prediction-heading">
                    <div className="echo-prediction-name">
                      <strong>{item.key}</strong>
                      <span>{item.label}</span>
                      {flagged && <span className={`analysis-flag analysis-flag-${item.tone}`}>Above cutoff</span>}
                    </div>
                    <strong className="echo-prediction-score">{(probability * 100).toFixed(1)}%</strong>
                  </div>
                  <div className="echo-prediction-meta">Model cutoff · {(item.cutoff * 100).toFixed(0)}%</div>
                  <div
                    className="analysis-meter"
                    role="meter"
                    aria-label={`${item.label} model probability`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(probability * 100)}
                  >
                    <span className={`analysis-meter-fill analysis-tone-${item.tone}`} style={{ width: `${probability * 100}%` }} />
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <div className="analysis-card-stack">
          <section className="analysis-card analysis-section">
            <div className="analysis-card-heading">
              <div>
                <span className="analysis-eyebrow">STAGE 01 · WAVEFORM MARKERS</span>
                <h3>Signal features</h3>
              </div>
            </div>
            <div className="analysis-detail-list">
              {featureRows.map(row => (
                <article className="analysis-detail-row" key={row.label}>
                  <div>
                    <strong>{row.label}</strong>
                    <span>{row.note}</span>
                  </div>
                  <strong className={row.concerning ? 'analysis-value-warning' : 'analysis-value-good'}>{row.value}</strong>
                </article>
              ))}
            </div>
          </section>

          <section className="analysis-card analysis-section">
            <div className="analysis-card-heading">
              <div>
                <span className="analysis-eyebrow">STAGE 02 · ANATOMICAL PATTERNS</span>
                <h3>Territorial patterns</h3>
              </div>
            </div>
            <div className="analysis-detail-list">
              {territoryRows.map(row => (
                <article className="analysis-territory-row" key={row.label}>
                  <div className="analysis-detail-row">
                    <strong>{row.label}</strong>
                    <strong>{(row.value * 100).toFixed(0)}%</strong>
                  </div>
                  <div className="analysis-meter">
                    <span className="analysis-meter-fill analysis-tone-accent" style={{ width: `${row.value * 100}%` }} />
                  </div>
                </article>
              ))}
              <p className="analysis-note">Regional pattern estimates are generated from simulated ECG leads.</p>
            </div>
          </section>
        </div>
      </div>

      <section className="analysis-card analysis-section">
        <div className="analysis-card-heading">
          <div>
            <span className="analysis-eyebrow">MODEL INPUT</span>
            <h3>12-lead ECG preview</h3>
          </div>
          <span className="analysis-tag">{result.waveforms.durationSec}s · {result.waveforms.sampleRate} Hz</span>
        </div>
        <div className="echo-lead-grid">
          {LEAD_NAMES.map(lead => (
            <WaveformTrace key={lead} lead={lead} samples={result.waveforms.leads[lead]} />
          ))}
        </div>
      </section>
    </main>
  );
}

const riskRows: {
  key: keyof RiskContributions;
  label: string;
  value: (snapshot: PhysiologicalSnapshot | null) => string;
}[] = [
  { key: 'heartRate', label: 'Heart rate', value: s => s ? `${s.heartRate} bpm` : '—' },
  { key: 'hrv', label: 'Heart-rate variability', value: s => s ? `${s.hrv} ms` : '—' },
  { key: 'stress', label: 'Physiological stress', value: s => s ? `${Math.round(s.stressScore)}` : '—' },
  { key: 'qtInterval', label: 'Corrected QT interval', value: s => s ? `${s.qtcBazett} ms` : '—' },
  { key: 'stSegment', label: 'ST-segment deviation', value: s => s ? `${s.stSegment.toFixed(2)} mV` : '—' },
  {
    key: 'apoB',
    label: 'Metabolic / vascular',
    value: s => s ? `${s.systolic}/${s.diastolic} mmHg · ${s.totalCholesterol} mg/dL` : '—',
  },
];

export function RiskEnginePreview() {
  const rawSnapshot = useSimStore(s => s.snapshot);
  const labInputs = useSimStore(s => s.labInputs);
  // the engine scores measured lipids when there are any (see usePipeline), so show those
  const snapshot = rawSnapshot && labInputs.trigsManuallySet
    ? { ...rawSnapshot, totalCholesterol: labInputs.totalCholesterol, triglycerides: labInputs.triglycerides }
    : rawSnapshot;
  const riskResult = useSimStore(s => s.riskResult);
  const cad = useSimStore(s => s.cadResult);
  const fromModel = riskResult?.source === 'cad-model';
  // the rule engine's own score (the main score is the trained model's when it has one)
  const ruleScore = riskResult ? (riskResult.ruleScore ?? riskResult.score) : undefined;
  const ruleBand = riskResult ? (riskResult.ruleBand ?? riskResult.band) : undefined;

  return (
    <main className="analysis-page">
      <PageHeader
        eyebrow="ANALYSIS · RISK MODELS"
        title="Coronary artery disease risk engine"
        description="The trained model behind the main score, and the rule-based score kept as a breakdown."
      />

      <section className="analysis-card risk-summary">
        <div>
          <span className="analysis-eyebrow">TRAINED CAD MODEL · MAIN SCORE</span>
          <strong className="risk-score-number">{fromModel ? `${riskResult!.score}%` : '—'}</strong>
          <span className={`risk-band-label risk-band-${(riskResult?.band ?? 'Low').toLowerCase()}`}>
            {fromModel ? `${riskResult!.band} risk` : riskResult ? 'No model result' : 'Waiting for readings'}
          </span>
        </div>
        <p>
          Chance of coronary artery disease (50%+ narrowing on angiography), from a logistic regression trained on{' '}
          {CAD_MODEL_INFO.patients} angiography patients (held-out ROC-AUC {CAD_MODEL_INFO.heldoutAuroc.toFixed(2)}). Under 20% is low,
          20–49% moderate, 50% or more high. Research prototype, not a diagnosis.
        </p>
      </section>

      {cad && (
        <section className="analysis-card model-factors">
          {cad.probability === null ? (
            <p className="analysis-empty">
              No model result: {cad.reason}. The main score uses the rule-based score below instead.
            </p>
          ) : (
            <>
              {cad.raising.length > 0 && (
                <p><strong className="model-factor-up">Raising it:</strong> {cad.raising.map(f => f.label).join(', ')}</p>
              )}
              {cad.lowering.length > 0 && (
                <p><strong className="model-factor-down">Lowering it:</strong> {cad.lowering.map(f => f.label).join(', ')}</p>
              )}
              <p className="analysis-note">Compared with the average patient the model was trained on.</p>
            </>
          )}
          {cad.filled.length > 0 && (
            <p className="analysis-note">
              Not given, so set to the typical value:{' '}
              {cad.filled.map(f => `${f.label.toLowerCase()} (${Number.isInteger(f.value) ? f.value : f.value.toFixed(1)}${f.unit ? ` ${f.unit}` : ''})`).join(', ')}.
            </p>
          )}
        </section>
      )}

      <section className="analysis-card risk-summary">
        <div>
          <span className="analysis-eyebrow">RULE-BASED SCORE · FOR REFERENCE</span>
          <strong className="risk-score-number">{ruleScore ?? '—'}</strong>
          <span className={`risk-band-label risk-band-${(ruleBand ?? 'Low').toLowerCase()}`}>
            {ruleBand ? `${ruleBand} risk` : 'Waiting for readings'}
          </span>
        </div>
        <p>INTERHEART-referenced weights on the simulator's normalized readings (0–100). Self-defined weights, not validated; the table below breaks it down.</p>
      </section>
      <div className="analysis-card risk-table-wrap">
        {riskResult ? (
          <table className="risk-table">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Current value</th>
                <th>Normalized</th>
                <th>Weight</th>
                <th>Points</th>
              </tr>
            </thead>
            <tbody>
              {riskRows.map(row => {
                const raw = riskResult.rawContributions[row.key];
                const contribution = riskResult.contributions[row.key];
                return (
                  <tr key={row.key}>
                    <th scope="row">{row.label}</th>
                    <td>{row.value(snapshot)}</td>
                    <td>
                      <div className="risk-normalized">
                        <span>{(raw / 100).toFixed(2)}</span>
                        <div className="analysis-meter">
                          <span className="analysis-meter-fill analysis-tone-accent" style={{ width: `${raw}%` }} />
                        </div>
                      </div>
                    </td>
                    <td>{WEIGHTS[row.key].toFixed(2)}</td>
                    <td className="risk-points">{contribution}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="analysis-empty">No live risk result is available yet. Contributions will appear when sensor readings are active.</p>
        )}
      </div>
      {riskResult && (
        <p className="analysis-note">Weighted values are rounded for display; the rule-based total may differ by one point.</p>
      )}
    </main>
  );
}

function CorrelationSparkline({ values }: { values: number[] }) {
  const path = useMemo(() => {
    if (values.length < 2) return '';
    return values.map((value, index) => {
      const x = (index / (values.length - 1)) * 240;
      const y = 52 - ((value + 1) / 2) * 44;
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    }).join(' ');
  }, [values]);

  if (values.length < 2) {
    return <p className="analysis-empty fusion-correlation-empty">Collecting correlation history…</p>;
  }

  return (
    <svg className="fusion-sparkline" viewBox="0 0 240 60" role="img" aria-label="Recent simulator correlation proxy">
      <path d="M0 30 H240" className="echo-baseline" />
      <path d={path} className="echo-waveform-line" />
    </svg>
  );
}

function classifyCorrelation(value: number) {
  const magnitude = Math.abs(value);
  if (magnitude > 0.85) return { label: 'Likely real event', tone: 'error' };
  if (magnitude > 0.55) return { label: 'Possible artifact', tone: 'warning' };
  return { label: 'Normal', tone: 'good' };
}

export function FusionLayersPreview() {
  const snapshot = useSimStore(s => s.snapshot);
  const params = useSimStore(s => s.params);
  const labInputs = useSimStore(s => s.labInputs);
  const riskTrend = useSimStore(s => s.riskTrend);
  const apoBPanel = useSimStore(s => s.apoBPanel);
  const correlationHistory = useMemo(() => riskTrend.slice(-10).map(point => {
    const base = 0.3 + (point.score / 100) * 0.5;
    const variation = Math.sin(point.t * 0.001) * 0.15;
    return Math.max(-1, Math.min(1, base + variation));
  }), [riskTrend]);
  const currentCorrelation = correlationHistory[correlationHistory.length - 1] ?? null;
  const correlationClass = currentCorrelation === null
    ? null
    : classifyCorrelation(currentCorrelation);
  const systolic = snapshot?.systolic ?? params.systolic;
  const totalCholesterol = snapshot?.totalCholesterol ?? labInputs.totalCholesterol;
  const triglycerides = snapshot?.triglycerides ?? labInputs.triglycerides;
  const ppgIndex = Math.max(0, Math.min(1,
    ((Math.min(systolic, 200) - 90) / 110) * 0.4 +
    ((Math.min(totalCholesterol, 300) - 120) / 180) * 0.3 +
    ((Math.min(triglycerides, 400) - 50) / 350) * 0.3,
  ));
  const apoBRisk = Math.max(0, Math.min(1, (apoBPanel.apoB - 50) / 100));
  const divergence = Math.abs(ppgIndex - apoBRisk);
  const compositeMetabolicScore = ppgIndex * 0.6 + apoBRisk * 0.4;

  return (
    <main className="analysis-page">
      <PageHeader
        eyebrow="ANALYSIS · TWO INDEPENDENT MECHANISMS"
        title="Sensor fusion layers"
        description="Cardiac / motion status and independent metabolic-vascular estimates."
      />
      <div className="analysis-two-column fusion-grid">
        <section className="analysis-card analysis-section fusion-cardiac-card">
          <div className="analysis-card-heading">
            <div>
              <span className="analysis-eyebrow">CARDIAC / MOTION FUSION</span>
              <h3>Cardiac event context</h3>
            </div>
            <span className="analysis-tag">Simulator proxy</span>
          </div>
          <div className="fusion-readout-row">
            <span>Pearson correlation proxy</span>
            <strong>{currentCorrelation === null ? 'r = —' : `r = ${currentCorrelation.toFixed(2)}`}</strong>
          </div>
          <div className="fusion-readout-row">
            <span>Classification</span>
            <strong className={`analysis-value-${correlationClass?.tone ?? 'muted'}`}>
              {correlationClass?.label ?? (snapshot ? 'Awaiting trend history' : 'No live readings')}
            </strong>
          </div>
          <div className="fusion-sparkline-section">
            <span className="fusion-sparkline-label">Last 10 simulator correlation proxies</span>
            <CorrelationSparkline values={correlationHistory} />
          </div>
          <p className="analysis-note">No accelerometer waveform is available in this standalone store; the displayed series is an illustrative risk-trend proxy, not a measured ECG-motion correlation.</p>
        </section>
        <section className="analysis-card analysis-section fusion-metabolic-card">
          <div className="analysis-card-heading">
            <div>
              <span className="analysis-eyebrow">METABOLIC-VASCULAR FUSION</span>
              <h3>Independent tiers</h3>
            </div>
          </div>
          <div className="fusion-metric-row">
            <div>
              <span>Tier 1 — PPG vascular index</span>
              <small>Blood pressure, cholesterol and triglycerides</small>
            </div>
            <strong>{ppgIndex.toFixed(2)}</strong>
          </div>
          <div className="fusion-metric-row">
            <div>
              <span>Tier 2 — ApoB implied risk</span>
              <small>Independent estimate from the current ApoB panel</small>
            </div>
            <strong>{apoBRisk.toFixed(2)}</strong>
          </div>
          <div className="fusion-metric-row fusion-composite">
            <div>
              <span>Divergence</span>
              <small>{divergence > 0.3 ? 'Review differing estimates' : 'Estimates are close'}</small>
            </div>
            <strong className={divergence > 0.3 ? 'analysis-value-warning fusion-divergence' : ''}>
              {divergence.toFixed(2)}
              {divergence > 0.3 && <TriangleAlert size={14} aria-label="High divergence" />}
            </strong>
          </div>
          <div className="fusion-composite-score">
            <span>Composite metabolic score</span>
            <strong>{compositeMetabolicScore.toFixed(2)}</strong>
          </div>
        </section>
      </div>
      <p className="analysis-note fusion-disclaimer">
        PPG / pulse-transit estimates and report-derived ApoB represent different simulator inputs. Divergence highlights disagreement; none of these values is a validated clinical measurement.
      </p>
    </main>
  );
}

const foodTips = [
  'Choose vegetables, beans, lentils, fruit and whole grains regularly.',
  'Prefer unsaturated fats, nuts, seeds and fish over highly processed foods.',
  'Limit excess salt, sugary drinks and processed meats.',
  'Keep meals balanced and hydration consistent.',
];

const activityTips = [
  'Build toward regular brisk walking or another activity you can sustain.',
  'Add strength and mobility work gradually, with rest between sessions.',
  'Start at a comfortable pace and adjust for symptoms or clinician advice.',
  'Use breathing exercises or gentle yoga as a relaxation practice.',
];

export function HealthyTipsPreview() {
  return (
    <main className="analysis-page">
      <PageHeader
        eyebrow="PATIENT EDUCATION"
        title="Healthy heart habits"
        description="Small, sustainable habits can support cardiovascular health over time."
      />
      <div className="tips-grid">
        <section className="analysis-card tips-card">
          <span className="analysis-eyebrow">NUTRITION</span>
          <h3>Everyday food choices</h3>
          <ul>{foodTips.map(tip => <li key={tip}>{tip}</li>)}</ul>
        </section>
        <section className="analysis-card tips-card">
          <span className="analysis-eyebrow">MOVEMENT</span>
          <h3>Regular activity</h3>
          <ul>{activityTips.map(tip => <li key={tip}>{tip}</li>)}</ul>
        </section>
        <section className="analysis-card tips-card tips-card-wide">
          <span className="analysis-eyebrow">MINDFULNESS</span>
          <h3>Gentle yoga and breathing</h3>
          <div className="tips-practices">
            <p><strong>Movement:</strong> mountain pose, chair pose, bridge pose and gentle stretching.</p>
            <p><strong>Breathing:</strong> slow nasal breathing, alternate nostril breathing or a comfortable guided practice.</p>
          </div>
        </section>
      </div>
      <p className="analysis-note">General education only. Follow your clinician's advice, especially if you have symptoms or a heart condition.</p>
    </main>
  );
}

type LogType = 'SYSTEM' | 'INFO' | 'ARTIFACT' | 'ALERT';
interface LogEntry {
  id: number;
  time: string;
  type: LogType;
  message: string;
}

export function SimLogsPreview() {
  const snapshot = useSimStore(s => s.snapshot);
  const riskResult = useSimStore(s => s.riskResult);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const previousScore = useRef<number | null>(null);
  const nextId = useRef(0);

  useEffect(() => {
    if (!snapshot || !riskResult) return;
    const time = new Date().toLocaleTimeString('en-GB');
    const entries: LogEntry[] = [
      {
        id: ++nextId.current,
        time,
        type: 'SYSTEM',
        message: `Pipeline cycle complete · CAD model ${riskResult.score}% (${riskResult.band}) · rule score ${riskResult.ruleScore ?? '—'}/100 (${riskResult.ruleBand ?? '—'})`,
      },
      {
        id: ++nextId.current,
        time,
        type: 'INFO',
        message: `Sensor confidence ${Math.round(snapshot.confidence * 100)}% · HR ${snapshot.heartRate} bpm · HRV ${snapshot.hrv} ms`,
      },
    ];
    if (snapshot.motionArtifactFlag) {
      entries.push({
        id: ++nextId.current,
        time,
        type: 'ARTIFACT',
        message: 'Motion-artifact proxy flagged; optical lipid estimates may be less reliable.',
      });
    }
    if (riskResult.band === 'High') {
      entries.push({
        id: ++nextId.current,
        time,
        type: 'ALERT',
        message: `High risk band · chance of CAD ${riskResult.score}%`,
      });
    }
    if (previousScore.current !== null && Math.abs(riskResult.score - previousScore.current) >= 5) {
      entries.push({
        id: ++nextId.current,
        time,
        type: riskResult.score > previousScore.current ? 'ALERT' : 'INFO',
        message: `Chance of CAD changed from ${previousScore.current}% to ${riskResult.score}%.`,
      });
    }
    previousScore.current = riskResult.score;
    setLogs(current => [...entries, ...current].slice(0, 100));
  }, [snapshot, riskResult]);

  return (
    <main className="analysis-page">
      <div className="analysis-page-title-row">
        <PageHeader
          eyebrow="SYSTEM ACTIVITY"
          title="Simulation logs"
          description="Recent status messages generated from the active simulator readings."
        />
        <button type="button" className="analysis-button" onClick={() => setLogs([])} disabled={logs.length === 0}>
          Clear logs
        </button>
      </div>
      <section className="analysis-card logs-feed" aria-label="Simulation log entries" aria-live="polite">
        {logs.length === 0 ? (
          <p className="analysis-empty">Waiting for simulator readings. New entries appear as the pipeline updates.</p>
        ) : logs.map((entry, index) => (
          <article className="log-row" key={entry.id}>
            <time>{entry.time}</time>
            <strong className={`log-type log-type-${entry.type.toLowerCase()}`}>{entry.type}</strong>
            <span>{entry.message}</span>
            {index === 0 && <span className="log-latest">LATEST</span>}
          </article>
        ))}
      </section>
    </main>
  );
}

export interface VisitHistoryEntry {
  page: string;
  time: string;
}

export function HistoryPreview({ entries }: { entries: VisitHistoryEntry[] }) {
  const formatTime = (time: string) => new Intl.DateTimeFormat('en', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(time));

  return (
    <main className="analysis-page">
      <PageHeader
        eyebrow="SESSION ACTIVITY"
        title="Recently viewed"
        description="Pages opened during this dashboard session."
      />
      <section className="analysis-card history-list">
        {entries.length === 0 ? (
          <p className="analysis-empty">Your page history will appear here as you explore the dashboard.</p>
        ) : entries.map((entry, index) => (
          <article className="history-entry" key={`${entry.page}-${entry.time}-${index}`}>
            <span className="history-entry-index">{String(index + 1).padStart(2, '0')}</span>
            <strong>{entry.page}</strong>
            <time dateTime={entry.time}>{formatTime(entry.time)}</time>
          </article>
        ))}
      </section>
    </main>
  );
}

type InfoTab = 'overview' | 'parameters' | 'scoring' | 'fusion';

const infoTabs: { id: InfoTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'parameters', label: 'Parameters' },
  { id: 'scoring', label: 'Scoring model' },
  { id: 'fusion', label: 'Sensor fusion' },
];

export function InfoPreview() {
  const [activeTab, setActiveTab] = useState<InfoTab>('overview');
  const tabContent: Record<InfoTab, { title: string; description: string; points: string[] }> = {
    overview: {
      title: 'About the simulator',
      description: 'A browser-based demonstration that combines simulated sensors, patient context and optional report values.',
      points: [
        'Use scenarios to explore different simulated physiological states.',
        'Edit the patient profile and laboratory inputs to see dependent outputs update.',
        'Treat every score and model output as an educational estimate, not medical advice.',
      ],
    },
    parameters: {
      title: 'Signals and inputs',
      description: 'The current view is assembled from the data already held in the simulator store.',
      points: [
        'ECG and PPG: heart rate, rhythm, HRV and waveform-derived features.',
        'Blood pressure and stress: simulated readings used by the risk pipeline.',
        'Laboratory and imaging: manually entered values such as lipids, FAI and CAC.',
      ],
    },
    scoring: {
      title: 'Risk score interpretation',
      description: 'The main score is the chance of coronary artery disease from a trained model; the rule-based 0–100 score is kept as a breakdown.',
      points: [
        `Trained model: logistic regression on ${CAD_MODEL_INFO.patients} patients referred for angiography (${CAD_MODEL_INFO.dataset}); CAD means 50%+ narrowing of a coronary artery. Held-out ROC-AUC ${CAD_MODEL_INFO.heldoutAuroc.toFixed(2)} on ${CAD_MODEL_INFO.heldoutN} patients.`,
        'It uses age, sex, systolic blood pressure, heart rate, hypertension, diabetes, family history, smoking, triglycerides, fasting glucose and typical chest pain.',
        'Bands: under 20% Low, 20–49% Moderate, 50% or more High. Trained on a cath-lab population, so it reads higher than for the general population.',
        'The rule-based score (0–100, self-defined INTERHEART-referenced weights) is shown on the Risk Engine page for reference.',
        'Neither is a validated clinical assessment; they should not guide treatment decisions.',
      ],
    },
    fusion: {
      title: 'Sensor fusion',
      description: 'The fusion layer brings together readings from separate simulated sources.',
      points: [
        'ECG features and optical pulse signals contribute complementary measurements.',
        'A confidence indicator reflects the availability of input sources.',
        'Potential signal artifacts are shown to make uncertainty visible.',
      ],
    },
  };
  const content = tabContent[activeTab];

  return (
    <main className="analysis-page">
      <PageHeader
        eyebrow="REFERENCE"
        title="Platform information"
        description="A concise guide to the simulator, its inputs and its limitations."
      />
      <div className="info-tabs" role="tablist" aria-label="Information topics">
        {infoTabs.map(tab => (
          <button
            type="button"
            role="tab"
            key={tab.id}
            aria-selected={activeTab === tab.id}
            className={`info-tab${activeTab === tab.id ? ' info-tab-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <section className="analysis-card info-content" role="tabpanel">
        <span className="analysis-eyebrow">CAD RISK SIMULATOR</span>
        <h3>{content.title}</h3>
        <p>{content.description}</p>
        <ul>{content.points.map(point => <li key={point}>{point}</li>)}</ul>
      </section>
    </main>
  );
}
