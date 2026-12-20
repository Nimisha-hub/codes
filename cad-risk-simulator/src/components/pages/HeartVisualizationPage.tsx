import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useSimStore } from '../../store/simStore';
import HeartScene from '../HeartVisualization/HeartScene';
import EcgStrip from '../HeartVisualization/EcgStrip';
import { CadModelCard } from '../HeartVisualization/CadModelCard';
import { AGE_FROM_RANGE, cadFromStore } from '../../ml/cadModel';
import {
  animAt,
  buildProgression,
  yearsUntil,
  MAX_PROGRESS,
  STAGES,
  STAGE_STARTS,
  type Basis,
  type FactorStatus,
  type ProgressionInputs,
  type WhatIf,
} from '../HeartVisualization/lib/progression';
import '../HeartVisualization/styles/heart-visualization.css';
import '../HeartVisualization/styles/heart-visualization.enhanced.v2.css';
import { resolveApoBApoA1Ratio } from '../../features/apoRatio';
import '../HeartVisualization/styles/heart-visualization.standalone.css';

type HeartStop = 'full' | 'cardio' | 'heart' | 'narrowing';
type Mode = 'patient' | 'manual';

const MAX_YEARS = 25;

const BASIS_TEXT: Record<Basis, string> = {
  'ct-angiogram': 'CT angiogram stenosis grade from the report',
  'calcium-score': 'Coronary calcium score sets the band; the risk factors place it within the band',
  'cad-model': 'CAD model (trained on angiography): 50%+ chance of CAD shows the moderate band; below that the risk factors place it under 50% narrowing. An illustration, not a finding',
  'risk-factors': 'Risk factors only (no imaging): an illustration, not a finding',
};

// dark-theme friendly pills
const STATUS_STYLE: Record<FactorStatus, { bg: string; fg: string; text: string }> = {
  normal: { bg: 'rgba(34,197,94,0.15)', fg: '#4ade80', text: 'Normal' },
  borderline: { bg: 'rgba(245,158,11,0.16)', fg: '#fbbf24', text: 'Borderline' },
  high: { bg: 'rgba(249,115,22,0.16)', fg: '#fb923c', text: 'High' },
  'very-high': { bg: 'rgba(239,68,68,0.18)', fg: '#f87171', text: 'Very high' },
  low: { bg: 'rgba(249,115,22,0.16)', fg: '#fb923c', text: 'Low' },
  present: { bg: 'rgba(139,92,246,0.18)', fg: '#a78bfa', text: 'Risk factor' },
  missing: { bg: 'rgba(148,163,184,0.15)', fg: '#a3b1c6', text: 'Not given' },
};

const STAGE_COLOR = ['#22c55e', '#eab308', '#f97316', '#ef4444', '#b91c1c', '#60a5fa'];
const DONUT_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#94a3b8'];

// progress value shown for each stage in manual mode
const MANUAL_PROGRESS = [0, 0.25, 0.62, 0.9, 1.15, MAX_PROGRESS];

// open lumen height (of 28) drawn for each stage in the little artery pictures
const LUMEN_H = [28, 22, 15, 8, 0, 0];

const WHAT_IF_OPTIONS: [keyof WhatIf, string][] = [
  ['quitSmoking', 'Quit smoking'],
  ['getActive', 'Exercise regularly'],
  ['cutAlcohol', 'Cut alcohol / improve diet'],
  ['treatBP', 'Bring BP under 125/80'],
  ['treatLipids', 'Start cholesterol treatment'],
];

const yearsText = (y: number) =>
  y === 0 ? 'already' : !Number.isFinite(y) || y > MAX_YEARS ? `not within ${MAX_YEARS} years` : `in ~${y.toFixed(1)} years`;

const cssVar = (color: string) => ({ '--c': color }) as CSSProperties;

/* ---------- small presentational pieces (module level so they don't remount) ---------- */

function Metric({ label, value, source }: { label: string; value: string; source?: string }) {
  return (
    <div className="metric">
      <div className="metric-label">{label}</div>
      <strong>{value}</strong>
      {source && <small>{source}</small>}
    </div>
  );
}

function ArteryPic({ stage }: { stage: number }) {
  const lh = LUMEN_H[stage];
  const plaque = (28 - lh) / 2;
  const dead = stage === 5;
  return (
    <svg viewBox="0 0 120 50" aria-hidden="true">
      <rect x="2" y="7" width="116" height="36" rx="18" fill={dead ? '#cbd5e1' : '#f1c6bb'} />
      <rect x="2" y="11" width="116" height="28" fill={dead ? '#94a3b8' : '#d62839'} />
      {lh > 0 && lh < 28 && <rect x="2" y={25 - lh / 2} width="116" height={lh} fill="#d62839" />}
      {plaque > 0 && (
        <>
          <ellipse cx="60" cy="11" rx="30" ry={plaque + 0.5} fill="#f2c94c" />
          <ellipse cx="60" cy="39" rx="30" ry={plaque + 0.5} fill="#e5b93a" />
        </>
      )}
      <rect x="2" y="7" width="116" height="36" rx="18" fill="none" stroke="#e8a99b" strokeWidth="1.5" />
    </svg>
  );
}

export function HeartVisualizationPage() {
  const patientProfile = useSimStore((s) => s.patientProfile);
  const params = useSimStore((s) => s.params);
  const labInputs = useSimStore((s) => s.labInputs);
  const apoBPanel = useSimStore((s) => s.apoBPanel);
  const apoA1 = useSimStore((s) => s.apoA1);
  const reportedApoBRatio = useSimStore((s) => s.reportedApoBRatio);
  const cac = useSimStore((s) => s.cac);
  const fai = useSimStore((s) => s.fai);
  const stenosisSeverity = useSimStore((s) => s.stenosisSeverity);
  const uploadedReport = useSimStore((s) => s.uploadedReport);
  const reportUnmeasured = useSimStore((s) => s.reportUnmeasured);

  const [stop, setStop] = useState<HeartStop>('heart');
  const [mode, setMode] = useState<Mode>('patient');
  const [years, setYears] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [whatIf, setWhatIf] = useState<WhatIf>({});
  const [manualProgress, setManualProgress] = useState(0);

  const sync = useRef({ cycles: 0, phase: 0, beat: 0, atrial: 0, stenosis: 0 });

  const reportApplied = uploadedReport?.status === 'applied';
  // a report's values only count once it has been applied
  const extracted = reportApplied ? uploadedReport?.extractedFields : undefined;
  const heartRate = params.heartRate;

  // Everything the animation reads, from the shared store (report values are written
  // into the store when a report is applied, so this follows uploads and manual edits).
  const inputs = useMemo<ProgressionInputs>(() => {
    const heightM = (patientProfile.height || 170) / 100;
    const bmi = extracted?.bmi ?? patientProfile.weight / (heightM * heightM);
    return {
      age: extracted?.age ?? AGE_FROM_RANGE[patientProfile.ageRange],
      sex: patientProfile.sex,
      systolic: params.systolic,
      diastolic: params.diastolic,
      totalCholesterol: labInputs.totalCholesterol,
      hdl: labInputs.hdl,
      triglycerides: labInputs.triglycerides,
      ldl: extracted?.ldl ?? (apoBPanel.friedewaldValid ? apoBPanel.ldl : undefined),
      apoB: apoBPanel.apoB,
      // measured only: the report's ratio, else ApoB ÷ measured ApoA1 (no HDL × 2 proxy)
      apoBApoa1Ratio: resolveApoBApoA1Ratio(reportedApoBRatio, apoA1, apoBPanel.apoB)?.value,
      lpa: labInputs.lpa,
      hsCRP: extracted?.hsCRP,
      hba1c: extracted?.hba1c,
      fastingGlucose: extracted?.fastingGlucose,
      bmi: Number.isFinite(bmi) ? bmi : undefined,
      smoking: patientProfile.smoking,
      activity: patientProfile.activity,
      dietAlcohol: patientProfile.dietAlcohol,
      diabetes: patientProfile.diabetes,
      familyHistoryCAD: patientProfile.familyHistoryCAD,
      hypertensionHistory: patientProfile.hypertensionHistory,
      priorCVD: patientProfile.priorCVD,
      statinTherapy: patientProfile.statinTherapy,
      cac,
      fai,
      stenosisSeverity,
    };
  }, [patientProfile, params, labInputs, apoBPanel, apoA1, reportedApoBRatio, cac, fai, stenosisSeverity, extracted]);

  // Trained CAD model (src/ml/cadModel.ts): same inputs and function as the store's main score
  const cad = useMemo(
    () => cadFromStore({ patientProfile, params, labInputs, uploadedReport, reportUnmeasured }),
    [patientProfile, params, labInputs, uploadedReport, reportUnmeasured],
  );
  const cadProbability = cad.probability ?? undefined;

  const progression = useMemo(
    () => buildProgression({ ...inputs, cadProbability }, whatIf),
    [inputs, cadProbability, whatIf],
  );

  const progress =
    mode === 'manual'
      ? manualProgress
      : Math.min(MAX_PROGRESS, progression.current + progression.ratePerYear * years);
  const anim = animAt(progress);

  // play the "if nothing changes" timeline: 25 years in ~12 s
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setYears((y) => {
        const next = Math.min(MAX_YEARS, y + 0.2);
        if (next >= MAX_YEARS) setPlaying(false);
        return next;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [playing]);

  const levelConfig = {
    stenosis: anim.stenosis,
    plaque: anim.plaque,
    tint: anim.tint,
    occlusion: anim.occlusion,
    infarct: anim.infarct,
    arrest: anim.arrest,
    hrFactor: anim.hrFactor,
    ecg: anim.ecg,
  };

  const animatedHr = Math.round(heartRate * anim.hrFactor);
  const blockedIn = yearsUntil(progression, STAGE_STARTS[4]);
  const arrestIn = yearsUntil(progression, STAGE_STARTS[5]);
  const intensityPct = Math.max(0, Math.min(100, (progress / MAX_PROGRESS) * 100));
  const stageColor = STAGE_COLOR[anim.stage];

  // donut: how many points each factor adds to the plaque
  const contributions = useMemo(
    () =>
      progression.factors
        .filter((f) => f.points > 0)
        .sort((a, b) => b.points - a.points)
        .map((f, i) => ({ label: f.label, points: f.points, color: DONUT_COLORS[i % DONUT_COLORS.length] })),
    [progression.factors],
  );
  const totalPoints = contributions.reduce((sum, c) => sum + c.points, 0);
  const DONUT_C = 2 * Math.PI * 40;
  const segments = contributions.map((c, index) => {
    const len = totalPoints > 0 ? (c.points / totalPoints) * DONUT_C : 0;
    const offset = contributions.slice(0, index).reduce(
      (sum, preceding) => sum + (totalPoints > 0 ? (preceding.points / totalPoints) * DONUT_C : 0),
      0,
    );
    return { ...c, len, offset };
  });

  const views: [HeartStop, string][] = [
    ['full', 'Full view'],
    ['cardio', 'Cardiovascular'],
    ['heart', 'Heart'],
    ['narrowing', 'Coronary view'],
  ];

  return (
    <div className="heart-visualization">
      <div className="shell">
        {/* ---------- header ---------- */}
        <header className="hv-head">
          <div className="hv-title">
            <div>
              <h1>3D Heart Visualization</h1>
              <p>The heart follows the patient's values. Change them on the profile or lab pages, or upload a report, and it updates.</p>
            </div>
          </div>
          <button type="button" className="hv-btn" onClick={() => window.print()}>
            Export report
          </button>
        </header>

        {/* ---------- patient strip ---------- */}
        <div className="hv-strip">
          <div>
            <span>Patient</span>
            <b>{patientProfile.name || 'Not available'}</b>
          </div>
          <div>
            <span>Age group</span>
            <b>{patientProfile.ageRange || 'Not available'}</b>
          </div>
          <div>
            <span>Sex</span>
            <b>{patientProfile.sex || 'Not available'}</b>
          </div>
          <div>
            <span>Latest report{uploadedReport ? (reportApplied ? ' (applied)' : ' (not applied)') : ''}</span>
            <b>{uploadedReport?.fileName || 'None uploaded'}</b>
          </div>
        </div>

        {/* ---------- hero: big heart + live readout ---------- */}
        <div className="hv-hero">
          <div className="card hv-heroCard">
            <div className="stage hv-3d">
              <HeartScene levelConfig={levelConfig} stop={stop} heartRate={heartRate} miConfirmed={false} sync={sync} />

              <div className="hv-ov tl">
                <span className="hv-badge" style={cssVar(stageColor)}>
                  <i /> Stage {anim.stage}: {anim.stageName}
                </span>
                <span className="hv-hintchip">Drag to rotate. Scroll to zoom.</span>
              </div>

              <div className="hv-ov bc">
                <div className="hv-views" role="group" aria-label="Camera view">
                  {views.map(([value, label]) => (
                    <button key={value} type="button" className="hv-pill" onClick={() => setStop(value)} aria-pressed={stop === value}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="hv-panel">
          <div className="hv-sec">
            <h3>ECG visualization</h3>
            <div className="hv-ecgwrap">
              <EcgStrip sync={sync} color={anim.arrest > 0.5 ? '#475569' : '#ff3b4e'} />
            </div>
            <p className="hv-note">
              <strong>{anim.ecg.label}.</strong> Illustrative waveform synchronised with the 3D heart; not the patient's ECG.
            </p>
          </div>
          <div className="hv-sec">
            <h3>Disease progression</h3>

            <div className="hv-modes">
              <button type="button" className="hv-pill solo" aria-pressed={mode === 'patient'} onClick={() => setMode('patient')}>
                Follow patient values
              </button>
              <button
                type="button"
                className="hv-pill solo"
                aria-pressed={mode === 'manual'}
                onClick={() => {
                  setMode('manual');
                  setPlaying(false);
                }}
              >
                Pick a stage manually
              </button>
            </div>

            <div className="hv-stages">
              {STAGES.map((stage, index) => {
                const active = anim.stage === index;
                const inner = (
                  <>
                    <span className="n">Stage {index}</span>
                    <ArteryPic stage={index} />
                    <span className="t">{stage.name}</span>
                  </>
                );
                const cls = `hv-stage${active ? ' on' : ''}`;
                return mode === 'manual' ? (
                  <button
                    key={stage.name}
                    type="button"
                    className={cls}
                    style={cssVar(STAGE_COLOR[index])}
                    aria-pressed={active}
                    onClick={() => setManualProgress(MANUAL_PROGRESS[index])}
                  >
                    {inner}
                  </button>
                ) : (
                  <div key={stage.name} className={cls} style={cssVar(STAGE_COLOR[index])}>
                    {inner}
                  </div>
                );
              })}
            </div>

            <div className="hv-intensity" aria-hidden="true" style={{ marginTop: 16 }}>
              <i style={{ left: `${intensityPct}%` }} />
            </div>

            {mode === 'patient' ? (
              <>
                <div className="hv-callout">
                  <div>
                    <strong>Based on:</strong> {BASIS_TEXT[progression.basis]}
                  </div>
                  <div>
                    <strong>If nothing changes:</strong> artery blocked {yearsText(blockedIn)}, heart stops {yearsText(arrestIn)}
                  </div>
                </div>

                <label className="hv-scrub">
                  {years === 0 ? 'Today' : `+${years.toFixed(1)} years if nothing changes`}
                  <input
                    type="range"
                    min={0}
                    max={MAX_YEARS}
                    step={0.1}
                    value={years}
                    onChange={(e) => {
                      setPlaying(false);
                      setYears(Number(e.target.value));
                    }}
                    style={{ width: '100%' }}
                    aria-label="Years ahead"
                  />
                </label>
                <div className="hv-btnrow">
                  <button
                    type="button"
                    className="hv-pill solo"
                    aria-pressed={playing}
                    onClick={() => {
                      if (!playing && years >= MAX_YEARS) setYears(0);
                      setPlaying(!playing);
                    }}
                  >
                    {playing ? 'Pause' : 'Play progression'}
                  </button>
                  <button
                    type="button"
                    className="hv-pill solo"
                    onClick={() => {
                      setPlaying(false);
                      setYears(0);
                    }}
                  >
                    Back to today
                  </button>
                </div>

                <details className="hv-whatif">
                  <summary>What if they change?</summary>
                  <p className="hv-note" style={{ marginTop: 0 }}>
                    Slows the projection only; today&apos;s picture stays the same.
                  </p>
                  <div className="hv-checks">
                    {WHAT_IF_OPTIONS.map(([key, label]) => (
                      <label key={key}>
                        <input type="checkbox" checked={Boolean(whatIf[key])} onChange={(e) => setWhatIf((w) => ({ ...w, [key]: e.target.checked }))} />
                        {label}
                      </label>
                    ))}
                  </div>
                </details>
              </>
            ) : (
              <label className="hv-scrub">
                Fine control
                <input
                  type="range"
                  min={0}
                  max={MAX_PROGRESS}
                  step={0.01}
                  value={manualProgress}
                  onChange={(e) => setManualProgress(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </label>
            )}
          </div>

            </div>
          </div>

          <div className="hv-col">
            <CadModelCard
              result={cad}
              drivesStage={progression.basis === 'cad-model'}
              overriddenBy={
                progression.basis === 'ct-angiogram'
                  ? 'the CT angiogram grade'
                  : progression.basis === 'calcium-score'
                    ? 'the calcium score'
                    : undefined
              }
              // values a report lacked are listed by the card as assumed (typical value) instead
              ageFromBand={extracted?.age === undefined && !reportUnmeasured.includes('age')}
              liveVitals={
                (extracted?.systolic === undefined && !reportUnmeasured.includes('systolic')) ||
                (extracted?.heartRate === undefined && !reportUnmeasured.includes('heartRate'))
              }
            />

            <div className="card">
              <h3>Live readout</h3>
              <div className="hv-metrics">
                <Metric label="LAD narrowing" value={`${anim.narrowingPct}%`} source="Modelled, by diameter" />
                <Metric label="Flow past plaque" value={`${anim.flowPct}%`} />
                <Metric label="Heart rate (animated)" value={`${animatedHr} bpm`} />
              </div>
              <p className="hv-note">{anim.stageText}</p>
            </div>

            <div className="card">
              <h3>What is driving the plaque</h3>
              {contributions.length > 0 ? (
                <div className="hv-donut-wrap">
                  <div className="hv-donut">
                    <svg viewBox="0 0 100 100" role="img" aria-label="Contribution of each factor">
                      <circle cx="50" cy="50" r="40" fill="none" stroke="#1c2638" strokeWidth="16" />
                      {segments.map((s) => (
                        <circle
                          key={s.label}
                          cx="50"
                          cy="50"
                          r="40"
                          fill="none"
                          stroke={s.color}
                          strokeWidth="16"
                          strokeDasharray={`${Math.max(0, s.len - 1)} ${DONUT_C}`}
                          strokeDashoffset={-s.offset}
                        />
                      ))}
                    </svg>
                    <div className="mid">
                      <b>{totalPoints.toFixed(1)}</b>
                      <small>points</small>
                    </div>
                  </div>
                  <div className="hv-legend">
                    {segments.map((s) => (
                      <div key={s.label}>
                        <i style={{ background: s.color }} />
                        <span>{s.label}</span>
                        <b>{Number.isInteger(s.points) ? s.points : s.points.toFixed(1)}</b>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="hv-note" style={{ marginTop: 0 }}>
                  No factors are adding to the plaque right now.
                </p>
              )}
            </div>

          <div className="card">
            <h3>Clinical parameters</h3>
            <div className="hv-tiles">
              {progression.factors.map((f) => {
                const st = STATUS_STYLE[f.status];
                return (
                  <div key={f.key} className={`hv-tile${f.points > 0 ? ' drives' : ''}`}>
                    <div className="top">
                      <span className="l">{f.label}</span>
                      <span className="hv-st" style={{ background: st.bg, color: st.fg }}>
                        {st.text}
                      </span>
                    </div>
                    <div className="v">{f.value}</div>
                  </div>
                );
              })}
              {cac > 0 && (
                <div className="hv-tile">
                  <div className="top">
                    <span className="l">Calcium score</span>
                  </div>
                  <div className="v">{cac}</div>
                </div>
              )}
              {stenosisSeverity !== 'none' && (
                <div className="hv-tile">
                  <div className="top">
                    <span className="l">CT stenosis grade</span>
                  </div>
                  <div className="v">{stenosisSeverity}</div>
                </div>
              )}
            </div>
          </div>
          </div>
        </div>

        <details className="hv-foot">
          <summary>About this model</summary>
          <p>
            Educational 3D model. The stages illustrate the values entered; they are not a diagnosis or a measured stenosis. A CT angiogram grade sets
            today's narrowing when the report has one; otherwise a calcium score does; otherwise the CAD model's probability does (50% or more shows
            the moderate band, never severe without imaging; below 50% the risk factors place it under 50% narrowing); if it can't give a result,
            the risk factors give an illustrative picture. The risk factors always set how fast it worsens if nothing changes. Cut-offs follow common guideline bands and the scaling needs clinical
            review. Confirmed artery location and stenosis require imaging and clinical validation.
          </p>
        </details>
      </div>
    </div>
  );
}