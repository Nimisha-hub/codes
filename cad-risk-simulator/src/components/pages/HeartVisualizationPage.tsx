import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useSimStore } from '../../store/simStore';
import { useReportView } from '../../features/reportView';
import HeartScene from '../HeartVisualization/HeartScene';
import { LEG_PLAQUE, REGIONS, isBodyView, type BodyPart, type Region } from '../HeartVisualization/explore/regions';
import EcgStrip from '../HeartVisualization/EcgStrip';
import { CadModelCard } from '../HeartVisualization/CadModelCard';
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
import '../HeartVisualization/styles/heart-visualization.standalone.css';
import '../HeartVisualization/artery/ArteryView.css';

type HeartStop = 'full' | 'cardio' | 'heart' | 'narrowing' | 'head' | 'chest' | 'abdomen' | 'legs' | 'legInside' | 'wall';
type PickedPart = BodyPart & { dist?: number; point: import('three').Vector3 };
type Mode = 'patient' | 'manual';

const MAX_YEARS = 25;

// "Play full story": healthy artery -> plaque -> tear and clot -> damaged heart muscle.
// secs = length of the step, to = progress at its end, view = camera view, text = caption
const STORY: { secs: number; to: number; view: HeartStop; text: string }[] = [
  { secs: 4, to: 0, view: 'full', text: 'The heart pumps blood to the whole body through the arteries.' },
  { secs: 5, to: 0, view: 'chest', text: 'It sits in the chest, joined to the largest blood vessels.' },
  { secs: 5, to: 0, view: 'heart', text: 'The coronary arteries on its surface feed the heart muscle itself.' },
  { secs: 7, to: 0, view: 'narrowing', text: 'Inside a healthy artery, red blood cells flow freely.' },
  { secs: 7, to: 0.3, view: 'narrowing', text: 'Cholesterol particles (yellow) enter the artery wall and plaque starts to form.' },
  { secs: 14, to: 0.35, view: 'wall', text: 'In the wall, immune cells take in the cholesterol and turn into foam cells. These build the plaque.' },
  { secs: 11, to: 0.95, view: 'narrowing', text: 'The plaque grows inward. The channel narrows and less blood gets past.' },
  { secs: 11, to: 1.12, view: 'narrowing', text: 'The plaque tears. A clot forms on the tear and blocks the artery.' },
  { secs: 9, to: 1.28, view: 'heart', text: 'The muscle fed by this artery gets no oxygen and is damaged: a heart attack.' },
];

const BASIS_TEXT: Record<Basis, string> = {
  'ct-angiogram': 'CT angiogram stenosis grade from the report',
  'calcium-score': 'Coronary calcium score sets the band; the risk factors place it within the band',
  'cad-model': 'CAD model (trained on heart CT scans): 50%+ chance of CAD shows the moderate band; below that the risk factors place it under 50% narrowing. An illustration, not a finding',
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

// Example severity for the leg (reports rarely include a leg artery scan)
const LEG_LEVELS: { name: string; progress: number; text: string }[] = [
  { name: 'Healthy', progress: 0, text: 'Both legs get normal blood flow.' },
  { name: 'Mild', progress: 0.25, text: 'Early plaque in the thigh. There are often no symptoms.' },
  { name: 'Moderate', progress: 0.62, text: 'Less blood reaches the lower leg. This can cause calf pain on walking that eases with rest.' },
  { name: 'Severe', progress: 0.95, text: 'Very little blood gets past. This can cause foot pain at rest and wounds that heal slowly.' },
  { name: 'Blocked', progress: 1.12, text: 'No blood passes the plaque. A sudden cold, pale, painful leg is an emergency.' },
];

export function HeartVisualizationPage() {
  const uploadedReport = useSimStore((s) => s.uploadedReport);
  const reportUnmeasured = useSimStore((s) => s.reportUnmeasured);

  const [stop, setStop] = useState<HeartStop>('heart');
  const [part, setPart] = useState<PickedPart | null>(null); // body part the user clicked
  const [legIndex, setLegIndex] = useState(2);
  const [mode, setMode] = useState<Mode>('patient');
  const [years, setYears] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [whatIf, setWhatIf] = useState<WhatIf>({});
  const [manualProgress, setManualProgress] = useState(0);

  const [storyAt, setStoryAt] = useState<number | null>(null); // seconds into the story, null = not playing
  const storyPlaying = storyAt !== null;

  const sync = useRef({ cycles: 0, phase: 0, beat: 0, atrial: 0, stenosis: 0 });

  const reportApplied = uploadedReport?.status === 'applied';
  // Report values only (features/reportView): the store's params and lab inputs hold the
  // demo patient's values and the simulator's readings, which are not the patient's.
  const view = useReportView();
  const extracted = view.fields;
  const heartRate = extracted.heartRate ?? 70; // animation pace only when the report has none
  const inputs = view.heartInputs;
  const cad = view.cad ?? { probability: null, reason: 'no report', filled: [], missing: [], raising: [], lowering: [] };
  const cadProbability = inputs.cadProbability;
  // a heart test shows reduced blood flow: no forecast or flow figures, which would contradict it
  const testFinding = view.headline.kind === 'test-finding';

  const progression = useMemo(
    () => buildProgression({ ...inputs, cadProbability }, whatIf),
    [inputs, cadProbability, whatIf],
  );

  // the full story: one clock drives the stage, the camera view and the caption
  useEffect(() => {
    if (!storyPlaying) return;
    const started = performance.now();
    const id = window.setInterval(() => setStoryAt((now) => (now === null ? null : (performance.now() - started) / 1000)), 100);
    return () => window.clearInterval(id);
  }, [storyPlaying]);

  let storyStep = -1;
  let storyProgress = 0;
  if (storyAt !== null) {
    let t = storyAt;
    let from = 0;
    for (let i = 0; i < STORY.length; i++) {
      if (t < STORY[i].secs) {
        storyStep = i;
        storyProgress = from + (STORY[i].to - from) * (t / STORY[i].secs);
        break;
      }
      t -= STORY[i].secs;
      from = STORY[i].to;
    }
  }
  const storyDone = storyPlaying && storyStep < 0;

  const progress =
    storyStep >= 0
      ? storyProgress
      : mode === 'manual'
      ? manualProgress
      : Math.min(MAX_PROGRESS, progression.current + (testFinding ? 0 : progression.ratePerYear * years));
  // the patient's own stage is not known; picked stages and the story are examples
  const stageHidden = view.stageUnknown && mode === 'patient' && !storyPlaying;
  const exampleStage = testFinding && mode === 'manual';
  const anim = animAt(progress);

  // a newly applied heart test finding stops any forecast that was running
  useEffect(() => {
    if (testFinding) {
      setPlaying(false);
      setYears(0);
    }
  }, [testFinding]);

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

  const startStory = () => {
    setPlaying(false);
    setMode('manual');
    setManualProgress(0);
    setStoryAt(0);
  };
  // always return to the patient's own values, so the story is never mistaken for the patient
  const stopStory = () => {
    setStoryAt(null);
    setMode('patient');
    setYears(0);
  };
  useEffect(() => {
    if (storyStep < 0) return;
    setPart(null);
    setStop(STORY[storyStep].view);
  }, [storyStep]);
  useEffect(() => {
    if (storyDone) stopStory();
  }, [storyDone]);

  const levelConfig = {
    stenosis: anim.stenosis,
    plaque: anim.plaque,
    tint: anim.tint,
    occlusion: anim.occlusion,
    infarct: anim.infarct,
    arrest: anim.arrest,
    hrFactor: anim.hrFactor,
    ecg: anim.ecg,
    hideNarrowing: stageHidden,
  };

  // The leg is an example, with its own severity. It keeps the heart's pace.
  const legLevel = useMemo(() => ({ ...animAt(LEG_LEVELS[legIndex].progress), hrFactor: 1, arrest: 0, infarct: 0 }), [legIndex]);
  const legView = stop === 'legs' || stop === 'legInside';
  const focus = useMemo(() => (part ? { point: part.point, dist: part.dist ?? 0.5 } : null), [part]);
  const goTo = (view: HeartStop) => {
    if (storyPlaying) stopStory();
    setPart(null);
    setStop(view);
  };
  const pickPart = useCallback((picked: PickedPart) => {
    setPart(picked);
    setStop(picked.leg ? 'legs' : 'cardio');
  }, []);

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
              <p>
                {view.stageUnknown
                  ? 'Your heart test shows signs of reduced blood flow, but not where. The 3D heart is a general illustration and does not show it.'
                  : 'The heart follows the values in your uploaded report. Upload another report and it updates.'}
              </p>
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
            <b>{(typeof window !== 'undefined' && window.sessionStorage?.getItem('arohan_patient_id')) || 'Not assigned'}</b>
          </div>
          <div>
            <span>Age</span>
            <b>{extracted.age !== undefined ? `${extracted.age} years` : 'Not in report'}</b>
          </div>
          <div>
            <span>Sex</span>
            <b>{extracted.sex === 'male' ? 'Male' : extracted.sex === 'female' ? 'Female' : 'Not in report'}</b>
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
              <HeartScene levelConfig={levelConfig} stop={stop} heartRate={heartRate} miConfirmed={false} sync={sync} explore={!storyPlaying} focus={focus} onPick={pickPart} leg={legLevel} />

              <div className="hv-ov tl">
                {stop !== 'wall' && <span className="hv-badge" style={cssVar(legView ? STAGE_COLOR[legLevel.stage] : stageHidden ? '#f59e0b' : stageColor)}>
                  <i /> {legView ? `Leg artery example: ${LEG_LEVELS[legIndex].name}` : stageHidden ? 'Stage not shown: see your heart test' : `${exampleStage ? 'Example, not this patient: ' : ''}Stage ${anim.stage}: ${anim.stageName}`}
                </span>}
                {stageHidden && !legView && stop !== 'wall' && <span className="hv-hintchip">General illustration, not your heart</span>}
                {(isBodyView(stop) || stop === 'heart') && !storyPlaying && (
                  <span className="hv-hintchip">{isBodyView(stop) ? 'Click a body part to zoom in. Drag to rotate.' : 'Drag to rotate. Scroll to zoom.'}</span>
                )}
              </div>

              <div className="hv-ov bc">
                <div className="hv-views" role="group" aria-label="Camera view">
                  {views.map(([value, label]) => (
                    <button key={value} type="button" className="hv-pill" onClick={() => goTo(value)} aria-pressed={stop === value}>
                      {label}
                    </button>
                  ))}
                  <button type="button" className="hv-pill" onClick={storyPlaying ? stopStory : startStory}>
                    {storyPlaying ? 'Stop story' : 'Play full story'}
                  </button>
                </div>
              </div>
            </div>

            {storyStep >= 0 && (
              <p className="hv-story" aria-live="polite">
                <b>Example, not this patient</b> {STORY[storyStep].text}
              </p>
            )}

            {!storyPlaying && (
              <div className="hv-explore">
                <div className="hv-explore-row" role="group" aria-label="Zoom to a body region">
                  <b>Zoom to</b>
                  {(Object.keys(REGIONS) as Region[]).map((key) => (
                    <button key={key} type="button" className="hv-chip" aria-pressed={stop === key && !part} onClick={() => goTo(key)}>
                      {REGIONS[key].label}
                    </button>
                  ))}
                  <button type="button" className="hv-chip" aria-pressed={stop === 'wall'} onClick={() => goTo('wall')}>
                    How plaque forms
                  </button>
                </div>
                {part ? (
                  <p>
                    <strong>{part.name}:</strong> {part.artery}.
                  </p>
                ) : stop in REGIONS ? (
                  <p>{REGIONS[stop as Region].text}</p>
                ) : null}
                {stop === 'wall' && (
                  <p>
                    <strong>Why this matters:</strong> high cholesterol gives these cells more fat to take in, so the plaque grows and narrows the artery.
                  </p>
                )}
                {legView && (
                  <>
                    <p>
                      <strong>Why look at the legs?</strong> The same plaque can block leg arteries. People with leg plaque also have a higher risk of heart attack and stroke.
                    </p>
                    <div className="hv-explore-row" role="group" aria-label="Example severity in the leg artery">
                      <b>Leg plaque</b>
                      {LEG_LEVELS.map((level, i) => (
                        <button key={level.name} type="button" className="hv-chip" aria-pressed={legIndex === i} onClick={() => setLegIndex(i)}>
                          {level.name}
                        </button>
                      ))}
                      {stop === 'legs' && (
                        <button type="button" className="hv-chip go" onClick={() => pickPart({ ...LEG_PLAQUE, point: LEG_PLAQUE.point.clone() })}>
                          Zoom to the plaque
                        </button>
                      )}
                      <button type="button" className="hv-chip go" onClick={() => goTo(stop === 'legInside' ? 'legs' : 'legInside')}>
                        {stop === 'legInside' ? 'Back to the legs' : 'Look inside this artery'}
                      </button>
                    </div>
                    <p>{LEG_LEVELS[legIndex].text}</p>
                    <p className="muted">Example only. This is not read from the patient&apos;s report.</p>
                  </>
                )}
              </div>
            )}

            <div className="hv-panel">
          <div className="hv-sec">
            <h3>ECG visualization</h3>
            <div className="hv-ecgwrap">
              <EcgStrip sync={sync} color={anim.arrest > 0.5 ? '#475569' : '#ff3b4e'} />
            </div>
            <p className="hv-note">
              <strong>{stageHidden ? 'Example waveform' : anim.ecg.label}.</strong> Illustrative waveform synchronised with the 3D heart; not the patient's ECG.
            </p>
          </div>
          <div className="hv-sec">
            <h3>Disease progression</h3>

            <div className="hv-modes">
              <button type="button" className="hv-pill solo" aria-pressed={mode === 'patient'} onClick={() => { setStoryAt(null); setMode('patient'); }}>
                Follow patient values
              </button>
              <button
                type="button"
                className="hv-pill solo"
                aria-pressed={mode === 'manual'}
                onClick={() => {
                  setStoryAt(null);
                  setMode('manual');
                  setPlaying(false);
                }}
              >
                Pick a stage manually
              </button>
            </div>

            <div className="hv-stages">
              {STAGES.map((stage, index) => {
                const active = !stageHidden && anim.stage === index;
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
                    onClick={() => {
                      setStoryAt(null);
                      setManualProgress(MANUAL_PROGRESS[index]);
                    }}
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
              {!stageHidden && <i style={{ left: `${intensityPct}%` }} />}
            </div>

            {mode === 'patient' && testFinding ? (
              <div className="hv-callout">
                {!view.stageUnknown && (
                  <div>
                    <strong>Based on:</strong> {BASIS_TEXT[progression.basis]}
                  </div>
                )}
                <div>
                  <strong>No forecast:</strong> your heart test shows signs of reduced blood flow, so the app does not estimate how the arteries
                  will change. Please discuss the test with your doctor soon.
                </div>
              </div>
            ) : mode === 'patient' ? (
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
                  onChange={(e) => {
                    setStoryAt(null);
                    setManualProgress(Number(e.target.value));
                  }}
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
              heartTestFinding={testFinding}
              drivesStage={progression.basis === 'cad-model'}
              overriddenBy={
                progression.basis === 'ct-angiogram'
                  ? 'the narrowing in your report'
                  : progression.basis === 'calcium-score'
                    ? 'the calcium score in your report'
                    : undefined
              }
              ageFromBand={extracted?.age === undefined && !reportUnmeasured.includes('age')}
            />

            <div className="card">
              <h3>Live readout</h3>
              <div className="hv-metrics">
                {!stageHidden && <Metric label="LAD narrowing" value={`${anim.narrowingPct}%`} source="Modelled, by diameter" />}
                {(!testFinding || exampleStage) && <Metric label="Flow past plaque" value={`${anim.flowPct}%`} />}
                <Metric label={extracted.heartRate === undefined ? "Animation pace (heart rate not in report)" : "Heart rate (animated)"} value={`${animatedHr} bpm`} />
              </div>
              <p className="hv-note">
                {testFinding && !exampleStage
                  ? 'Narrowing and blood flow need your doctor’s review of the heart test; the app does not estimate them here.'
                  : `${exampleStage ? 'Example, not this patient: ' : ''}${anim.stageText}`}
              </p>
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
              {extracted.cac !== undefined && extracted.cac > 0 && (
                <div className="hv-tile">
                  <div className="top">
                    <span className="l">Calcium score</span>
                  </div>
                  <div className="v">{extracted.cac}</div>
                </div>
              )}
              {extracted.stenosisSeverity !== undefined && extracted.stenosisSeverity !== 'none' && (
                <div className="hv-tile">
                  <div className="top">
                    <span className="l">CT stenosis grade</span>
                  </div>
                  <div className="v">{extracted.stenosisSeverity}</div>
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