import { useEffect, useMemo, useRef, useState } from 'react';
import { useSimStore } from '../../store/simStore';
import { estimateNote, formatChance, useReportView } from '../../features/reportView';
import { LEAD_NAMES } from '../../ml/echonextResNet34';
import type { LeadName } from '../../ml/echonextResNet34';
import type { PhysiologicalSnapshot } from '../../fusion';
import { WEIGHTS } from '../../riskEngine';
import type { RiskContributions } from '../../riskEngine';
import { TriangleAlert } from 'lucide-react';
import { bandTone, CAD_MODEL_INFO } from '../../ml/cadModel';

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
  // Report values only (features/reportView). The rule-based score ran on the simulator's
  // sensor readings, not the patient's, so it is not shown here.
  const { headline, cad, modelInputs } = useReportView();
  const isModel = headline.kind === 'model';
  const band = 'band' in headline ? headline.band : undefined;
  const isTest = headline.kind === 'test-finding';
  const SOURCE_LABEL = { report: 'From your report', typical: 'Not in report: typical value', 'assumed-no': 'Not in report: counted as no' } as const;

  return (
    <main className="dashboard-content analysis-page">
      <PageHeader
        eyebrow="ANALYSIS · RISK MODEL"
        title="Coronary artery disease risk"
        description="The result at the top of your dashboard, and exactly which values from your report it used."
      />

      <section className="analysis-card risk-summary">
        <div>
          <span className="analysis-eyebrow">{isModel ? 'TRAINED CAD MODEL' : 'RESULT'}</span>
          <strong className="risk-score-number">{isModel ? formatChance(headline.probability) : band || isTest ? '!' : '—'}</strong>
          <span className={`risk-band-label risk-band-${band ? bandTone(band) : isTest ? 'moderate' : 'low'}`}>
            {band ? `${band} risk` : isTest ? 'Heart test finding' : headline.kind === 'none' ? 'No report yet' : 'No result'}
          </span>
        </div>
        <p>
          {headline.kind === 'none' ? 'Upload a report to see a result.' : headline.detail}{' '}
          {isTest && headline.estimate !== null && estimateNote(headline.estimate)}
          {isModel && <><strong>{headline.nextStep}</strong>{' '}</>}
          {isModel && (
            <>
              The model is a logistic regression trained on {CAD_MODEL_INFO.patients.toLocaleString('en-US')} heart CT patients (cross-validated
              ROC-AUC {CAD_MODEL_INFO.cvAuroc.toFixed(2)}). Research prototype, not a diagnosis.
            </>
          )}
        </p>
      </section>

      {isModel && cad && (cad.raising.length > 0 || cad.lowering.length > 0) && (
        <section className="analysis-card model-factors">
          {cad.raising.length > 0 && (
            <p><strong className="model-factor-up">Raising it:</strong> {cad.raising.map(f => f.label).join(', ')}</p>
          )}
          {cad.lowering.length > 0 && (
            <p><strong className="model-factor-down">Lowering it:</strong> {cad.lowering.map(f => f.label).join(', ')}</p>
          )}
          <p className="analysis-note">Compared with the average patient the model was trained on.</p>
        </section>
      )}

      {modelInputs.length > 0 && (
        <div className="analysis-card risk-table-wrap">
          <table className="risk-table">
            <thead>
              <tr>
                <th>Model input</th>
                <th>Value used</th>
                <th>Where it came from</th>
              </tr>
            </thead>
            <tbody>
              {modelInputs.map(row => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  <td>{row.value}</td>
                  <td className={`model-input-source model-input-${row.source}`}>{SOURCE_LABEL[row.source]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="analysis-note">
            {headline.kind === 'insufficient'
              ? `No result: ${cad?.reason}. An estimate needs your age, and at most 3 missing among sex, blood pressure, heart rate, triglycerides and fasting glucose.`
              : isModel
                ? 'Blood pressure, heart rate, triglycerides and glucose don’t change the estimate, except that high blood sugar counts as diabetes.'
                : 'Shown for reference: your report’s finding is used instead of the model.'}
          </p>
        </div>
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
    if (bandTone(riskResult.band) === 'high') {
      entries.push({
        id: ++nextId.current,
        time,
        type: 'ALERT',
        message: `${riskResult.band} risk band · chance of CAD ${riskResult.score}%`,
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

type InfoTab = 'overview' | 'parameters' | 'scoring' | 'privacy';

const infoTabs: { id: InfoTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'parameters', label: 'What is read' },
  { id: 'scoring', label: 'Risk model' },
  { id: 'privacy', label: 'Your data' },
];

export function InfoPreview() {
  const [activeTab, setActiveTab] = useState<InfoTab>('overview');
  const tabContent: Record<InfoTab, { title: string; description: string; points: string[] }> = {
    overview: {
      title: 'About Arohan',
      description: 'A research prototype that reads your uploaded medical reports and estimates your coronary artery disease risk.',
      points: [
        'Everything on the dashboard comes from the reports you upload; nothing is filled in from examples or simulations.',
        'Where your report lacks a value the risk model needs, the dashboard says so and shows what it assumed.',
        'The 3D heart is an illustration of the stage your report points to, not an image of your heart.',
        'Results are research estimates, not a diagnosis or medical advice. Discuss them with a doctor.',
      ],
    },
    parameters: {
      title: 'What is read from a report',
      description: 'Text PDFs, photos and scans of reports (photos are read by text recognition in your browser).',
      points: [
        'Blood tests: cholesterol (total, LDL, HDL, VLDL), triglycerides, ApoB, ApoA1, Lp(a), fasting and post-meal glucose, HbA1c, hs-CRP.',
        'Vitals: blood pressure, heart rate, BMI; age and sex.',
        'Heart tests: calcium score, coronary narrowing and plaque from CT or angiogram reports, FAI; an old heart attack, stent or bypass; signs of reduced blood flow in a stress test, ECG, perfusion scan or echo.',
        'History, when the report states it: high blood pressure, diabetes, smoking, family history of heart disease, chest pain.',
        'Other findings (ejection fraction, normal stress test results, minor ECG changes) are listed as found but not used.',
        'A CT or MRI picture without a written report cannot be read. A very unclear photo: values that may be misread are left out, and you are asked for a clearer photo or the PDF.',
      ],
    },
    scoring: {
      title: 'Risk model',
      description: 'The chance of coronary artery disease (50% or more narrowing of a coronary artery), from a trained model.',
      points: [
        `Logistic regression trained on ${CAD_MODEL_INFO.patients.toLocaleString('en-US')} patients who had a heart CT scan (CONFIRM registry; Al’Aref et al., Eur Heart J 2020; data DOI 10.17632/shntp48zv9.1, CC BY 4.0, patients with known heart disease left out). Cross-validated ROC-AUC ${CAD_MODEL_INFO.cvAuroc.toFixed(2)}.`,
        'It uses age, sex, a history of high blood pressure, diabetes (stated, or shown by blood sugar), family history, smoking and typical chest pain. Blood pressure, heart rate, triglycerides and glucose readings don’t otherwise change it.',
        'Bands, from the 2024 European Society of Cardiology guideline: 5% or less Very low, 6–15% Low, 16–50% Moderate, 51–85% High, over 85% Very high. Trained on patients sent for a heart scan, so it reads higher than for the general population.',
        'If your report already shows 50%+ narrowing, known heart disease or a heart test with signs of reduced blood flow, that finding is shown first, instead of an estimate.',
        'It gives no result without your age, or with more than 3 missing among sex, blood pressure, heart rate, triglycerides and fasting glucose. History your report does not mention counts as no.',
        'Not a validated clinical assessment; it should not guide treatment decisions.',
      ],
    },
    privacy: {
      title: 'Your data',
      description: 'Reports are read in your browser, and your consent is asked before any upload.',
      points: [
        'On submit, your name, report ID, file name and the text values were read from are removed; you are shown by an anonymous ID.',
        'Withdrawing consent on the Patient Overview deletes the report and its values from this browser tab.',
        'Closing the tab also clears them.',
      ],
    },
  };
  const content = tabContent[activeTab];

  return (
    <main className="analysis-page">
      <PageHeader
        eyebrow="REFERENCE"
        title="Platform information"
        description="What the app reads, how the risk is estimated, and what happens to your data."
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
        <span className="analysis-eyebrow">AROHAN · RESEARCH PROTOTYPE</span>
        <h3>{content.title}</h3>
        <p>{content.description}</p>
        <ul>{content.points.map(point => <li key={point}>{point}</li>)}</ul>
      </section>
    </main>
  );
}
