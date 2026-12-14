/**
 * Patient values -> 3D animation state.
 *
 * ILLUSTRATIVE. Thresholds follow common guideline cut-offs (ACC/AHA BP stages,
 * NCEP/ACC lipid bands, ADA HbA1c), but the points and the progression rate are
 * our own visual scaling, not a validated prediction. Needs clinical review.
 *
 * Order of evidence for where the artery is today:
 *   1. CT angiogram stenosis grade (if the report has one)
 *   2. Coronary calcium score (> 0), nudged a little by the risk factors
 *   3. CAD model probability (src/ml/cadModel.ts, runs in the browser), if it has a result
 *   4. Risk factors alone (blood pressure, lipids, glucose, lifestyle, age)
 * The risk factors always set how fast it worsens "if nothing changes".
 */

import { crossSection, distalFlowPct } from './risk'
import { CAD_BANDS } from '../../../ml/cadModel'

export type Smoking = 'never' | 'former' | 'current'
export type Activity = 'sedentary' | 'moderate' | 'active'
export type DietAlcohol = 'balanced' | 'high_risk'
export type StenosisGrade = 'none' | '<50%' | '50-70%' | '>70%'

export interface ProgressionInputs {
  age?: number
  sex?: 'male' | 'female'
  systolic?: number
  diastolic?: number
  totalCholesterol?: number
  hdl?: number
  ldl?: number
  triglycerides?: number
  apoB?: number
  apoBApoa1Ratio?: number
  lpa?: number
  hsCRP?: number
  hba1c?: number
  fastingGlucose?: number
  bmi?: number
  smoking?: Smoking
  activity?: Activity
  dietAlcohol?: DietAlcohol
  diabetes?: boolean
  familyHistoryCAD?: boolean
  hypertensionHistory?: boolean
  /** known heart disease (prior heart attack, stent or bypass) */
  priorCVD?: boolean
  statinTherapy?: boolean
  cac?: number
  /** pericoronary fat attenuation index (HU); above -70.1 means inflamed */
  fai?: number
  stenosisSeverity?: StenosisGrade
  /** P(CAD) from src/ml/cadModel.ts (CAD = at least 50% narrowing on angiography) */
  cadProbability?: number
}

export type FactorStatus = 'normal' | 'borderline' | 'high' | 'very-high' | 'low' | 'present' | 'missing'

export interface Factor {
  key: string
  label: string
  value: string
  status: FactorStatus
  points: number
  modifiable: boolean
}

export type Basis = 'ct-angiogram' | 'calcium-score' | 'cad-model' | 'risk-factors'

export interface WhatIf {
  quitSmoking?: boolean
  getActive?: boolean
  cutAlcohol?: boolean
  treatBP?: boolean
  treatLipids?: boolean
}

export interface Progression {
  factors: Factor[]
  burden: number
  basis: Basis
  /** progress today: 0..1 is the narrowing; above 1 the artery blocks, then the heart stops */
  current: number
  /** progress added per year if nothing changes */
  ratePerYear: number
}

export interface AnimState {
  progress: number
  stage: 0 | 1 | 2 | 3 | 4 | 5
  stageName: string
  stageText: string
  stenosis: number
  plaque: boolean
  /** ischemic zone opacity */
  tint: number
  /** 0..1 artery fully blocked, flow past it stops */
  occlusion: number
  /** 0..1 heart muscle dying in the blocked zone */
  infarct: number
  /** 0..1 heart stopped: no beat, flat ECG, blue */
  arrest: number
  /** multiplies the heart rate (faster while ischemic, 0 at arrest) */
  hrFactor: number
  ecg: { st: number; t: number; amp: number; label: string }
  narrowingPct: number
  flowPct: number
}

// ---------- factors ----------


/** piecewise-linear points through [value, points] knots, flat beyond the ends,
 *  so every change in a value moves the picture a little (not only at band edges) */
const ramp = (v: number, knots: [number, number][]): number => {
  if (v <= knots[0][0]) return knots[0][1]
  for (let i = 1; i < knots.length; i++) {
    const [x1, y1] = knots[i]
    const [x0, y0] = knots[i - 1]
    if (v <= x1) return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0)
  }
  return knots[knots.length - 1][1]
}

/** status from the guideline band, points from the smooth ramp */
const bandStatus = (v: number, cuts: number[], labels: FactorStatus[]): FactorStatus => {
  let i = 0
  while (i < cuts.length && v >= cuts[i]) i++
  return labels[i]
}

const statusOf = (pts: number, max: number): FactorStatus =>
  pts <= 0 ? 'normal' : pts < max * 0.4 ? 'borderline' : pts < max * 0.8 ? 'high' : 'very-high'

const fmt = (v: number | undefined, unit: string, digits = 0) =>
  v === undefined || v === null || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)} ${unit}`.trim()

/** among related factors, only the one with the most points counts toward the burden */
function keepWorst(f: Factor[], keys: string[]) {
  const group = f.filter((q) => keys.includes(q.key))
  if (!group.length) return
  const worst = Math.max(...group.map((q) => q.points))
  let kept = false
  group.forEach((q) => {
    if (!kept && q.points === worst) kept = true
    else q.points = 0
  })
}

export function scoreFactors(x: ProgressionInputs): Factor[] {
  const f: Factor[] = []
  const add = (
    key: string,
    label: string,
    value: string,
    points: number,
    max: number,
    modifiable: boolean,
    present = true,
  ) =>
    f.push({
      key,
      label,
      value,
      points: present ? points : 0,
      status: present ? statusOf(points, max) : 'missing',
      modifiable,
    })

  // Age (not modifiable)
  if (x.age !== undefined) {
    add('age', 'Age', `${Math.round(x.age)} y`, ramp(x.age, [[35, 0], [45, 0.5], [55, 1], [65, 1.5], [75, 2]]), 2, false)
  }
  add('sex', 'Sex', x.sex ?? '—', x.sex === 'male' ? 0.5 : 0, 1, false, x.sex !== undefined)
  add('family', 'Family history of CAD', x.familyHistoryCAD ? 'Yes' : 'No', x.familyHistoryCAD ? 0.5 : 0, 0.5, false)
  if (x.priorCVD) add('prior', 'Prior heart disease', 'Yes', 1, 1, false)

  // Blood pressure: ACC/AHA normal <120, elevated 120-129, stage 1 130-139, stage 2 >=140, >=160 severe
  const bpPts =
    x.systolic === undefined
      ? 0
      : Math.max(
          ramp(x.systolic, [[115, 0], [125, 0.5], [135, 1], [150, 2], [170, 3]]),
          x.diastolic === undefined ? 0 : ramp(x.diastolic, [[75, 0], [85, 1], [95, 2], [105, 3]]),
        )
  // a history of hypertension still counts a little when today's reading is normal (treated)
  const bpWithHistory = x.hypertensionHistory ? Math.max(bpPts, 0.5) : bpPts
  add(
    'bp',
    'Blood pressure',
    (x.systolic === undefined ? '—' : `${Math.round(x.systolic)}/${x.diastolic === undefined ? '—' : Math.round(x.diastolic)} mmHg`) +
      (x.hypertensionHistory ? ' · hypertension history' : ''),
    bpWithHistory,
    3,
    true,
    x.systolic !== undefined,
  )

  // Lipids: LDL, total cholesterol, ApoB move together, so only the worst one counts
  const statin = x.statinTherapy ? 0.7 : 1
  const ldlPts = x.ldl === undefined ? 0 : ramp(x.ldl, [[90, 0], [115, 0.5], [145, 1], [175, 2], [200, 3]])
  const tcPts = x.totalCholesterol === undefined ? 0 : ramp(x.totalCholesterol, [[190, 0], [220, 1], [260, 2], [300, 3]])
  const apoBPts = x.apoB === undefined ? 0 : ramp(x.apoB, [[85, 0], [100, 0.5], [120, 1], [145, 2], [170, 3]])
  // Friedewald LDL is not valid above TG 400, same as the Lab Report page
  const ldlText = x.ldl === undefined && (x.triglycerides ?? 0) > 400 ? 'N/A (TG over 400)' : fmt(x.ldl, 'mg/dL')
  add('ldl', 'LDL cholesterol', ldlText, ldlPts * statin, 3, true, x.ldl !== undefined)
  add('tc', 'Total cholesterol', fmt(x.totalCholesterol, 'mg/dL'), tcPts * statin, 3, true, x.totalCholesterol !== undefined)
  add('apob', 'ApoB', fmt(x.apoB, 'mg/dL'), apoBPts * statin, 3, true, x.apoB !== undefined)
  // keep only the worst lipid line in the burden
  keepWorst(f, ['ldl', 'tc', 'apob'])

  // Low HDL / high ApoB:ApoA-I ratio (low ApoA-I = more risk)
  const lowHdl = x.hdl !== undefined && x.hdl < (x.sex === 'female' ? 50 : 40)
  add('hdl', 'HDL cholesterol', fmt(x.hdl, 'mg/dL'), lowHdl ? 1 : 0, 1, true, x.hdl !== undefined)
  if (x.apoBApoa1Ratio !== undefined) {
    const hi = x.apoBApoa1Ratio > (x.sex === 'female' ? 0.8 : 0.9)
    add('aporatio', 'ApoB : ApoA-I', x.apoBApoa1Ratio.toFixed(2), hi ? 1 : 0, 1, true)
  }
  // low HDL and a high ApoB:ApoA-I ratio say the same thing; count only one
  keepWorst(f, ['hdl', 'aporatio'])

  // Triglycerides: <150 normal, 150-199 borderline, 200-499 high, >=500 very high
  add(
    'tg',
    'Triglycerides',
    fmt(x.triglycerides, 'mg/dL'),
    x.triglycerides === undefined ? 0 : ramp(x.triglycerides, [[140, 0], [175, 0.5], [350, 1], [550, 1.5]]),
    1.5,
    true,
    x.triglycerides !== undefined,
  )

  if (x.lpa !== undefined) add('lpa', 'Lp(a)', fmt(x.lpa, 'mg/dL'), x.lpa >= 50 ? 1 : 0, 1, false)
  if (x.hsCRP !== undefined) add('crp', 'hs-CRP', fmt(x.hsCRP, 'mg/L', 1), x.hsCRP >= 2 ? 0.5 : 0, 0.5, true)
  // CRISP-CT cut-off: FAI above -70.1 HU marks coronary inflammation
  if (x.fai !== undefined) add('fai', 'FAI (coronary inflammation)', `${Math.round(x.fai)} HU`, x.fai > -70.1 ? 1 : 0, 1, false)

  // Glucose: diabetes if HbA1c >= 6.5 or fasting >= 126; prediabetes 5.7-6.4 / 100-125
  const diab =
    x.diabetes || (x.hba1c !== undefined && x.hba1c >= 6.5) || (x.fastingGlucose !== undefined && x.fastingGlucose >= 126)
  const pre =
    !diab &&
    ((x.hba1c !== undefined && x.hba1c >= 5.7) || (x.fastingGlucose !== undefined && x.fastingGlucose >= 100))
  add(
    'glucose',
    'Blood sugar',
    x.hba1c !== undefined ? `HbA1c ${x.hba1c.toFixed(1)}%` : x.diabetes ? 'Diabetes' : fmt(x.fastingGlucose, 'mg/dL'),
    Math.max(diab ? 1.5 : pre ? 0.5 : 0, x.hba1c !== undefined ? ramp(x.hba1c, [[5.4, 0], [6.0, 0.5], [6.6, 1.5]]) : 0),
    1.5,
    true,
  )

  if (x.bmi !== undefined) add('bmi', 'BMI', x.bmi.toFixed(1), ramp(x.bmi, [[24, 0], [28, 0.25], [32, 0.5], [37, 1]]), 1, true)

  // Lifestyle
  add(
    'smoking',
    'Smoking',
    x.smoking ?? '—',
    x.smoking === 'current' ? 2 : x.smoking === 'former' ? 0.5 : 0,
    2,
    true,
    x.smoking !== undefined,
  )
  add(
    'activity',
    'Physical activity',
    x.activity ?? '—',
    x.activity === 'sedentary' ? 1 : x.activity === 'moderate' ? 0.25 : 0,
    1,
    true,
    x.activity !== undefined,
  )
  add(
    'alcohol',
    'Diet / alcohol',
    x.dietAlcohol === 'high_risk' ? 'High risk' : x.dietAlcohol === 'balanced' ? 'Balanced' : '—',
    x.dietAlcohol === 'high_risk' ? 0.75 : 0,
    0.75,
    true,
    x.dietAlcohol !== undefined,
  )

  // status labels follow the guideline bands, not the smooth points
  const H: FactorStatus[] = ['normal', 'borderline', 'high', 'very-high']
  const setStatus = (key: string, v: number | undefined, cuts: number[], labels = H) => {
    const q = f.find((r) => r.key === key)
    if (q && v !== undefined && q.status !== 'missing') q.status = bandStatus(v, cuts, labels)
  }
  if (x.systolic !== undefined) {
    const sys = bandStatus(x.systolic, [120, 130, 160], H)
    const dia = x.diastolic === undefined ? 'normal' : bandStatus(x.diastolic, [80, 90, 100], ['normal', 'high', 'high', 'very-high'])
    const order = H
    const bp = f.find((r) => r.key === 'bp')
    if (bp) bp.status = order[Math.max(order.indexOf(sys), order.indexOf(dia))]
  }
  setStatus('ldl', x.ldl, [100, 160, 190])
  setStatus('tc', x.totalCholesterol, [200, 240, 280])
  setStatus('apob', x.apoB, [90, 130, 160])
  setStatus('tg', x.triglycerides, [150, 200, 500])
  setStatus('bmi', x.bmi, [25, 30, 35])

  // wording: demographics are 'risk factor' rather than 'high'; HDL is 'low' when it counts
  f.forEach((q) => {
    if (q.status === 'missing' || q.status === 'normal') return
    if (['age', 'sex', 'family', 'prior', 'smoking', 'activity', 'alcohol'].includes(q.key)) q.status = 'present'
    else if (q.key === 'hdl') q.status = 'low'
  })
  return f
}

// ---------- today + rate ----------

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number) => {
  const t = clamp01(v)
  return t * t * (3 - 2 * t)
}

/** stenosis value whose channel diameter is narrowed by `pct` (0..1) */
function sForDiameterNarrowing(pct: number): number {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (1 - crossSection(mid).rChannel < pct) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

const FROM_BURDEN = (b: number) => clamp01((b - 2) / 16)
// Without imaging, risk factors alone never show more than a severe narrowing today
const RISK_ONLY_MAX = 0.85

function applyWhatIf(x: ProgressionInputs, w: WhatIf): ProgressionInputs {
  const y = { ...x }
  if (w.quitSmoking && y.smoking === 'current') y.smoking = 'former'
  if (w.getActive) y.activity = 'active'
  if (w.cutAlcohol) y.dietAlcohol = 'balanced'
  if (w.treatBP) {
    if (y.systolic !== undefined) y.systolic = Math.min(y.systolic, 125)
    if (y.diastolic !== undefined) y.diastolic = Math.min(y.diastolic, 79)
  }
  if (w.treatLipids) y.statinTherapy = true
  return y
}

export function buildProgression(inputs: ProgressionInputs, whatIf: WhatIf = {}): Progression {
  const factors = scoreFactors(inputs)
  const burden = factors.reduce((a, q) => a + q.points, 0)

  // where the artery is today
  let basis: Basis = 'risk-factors'
  let current = Math.min(RISK_ONLY_MAX, FROM_BURDEN(burden))
  // known heart disease means plaque is already there: at least a moderate narrowing
  if (inputs.priorCVD) current = Math.max(current, S_MODERATE)
  const grade = inputs.stenosisSeverity
  if (grade && grade !== 'none') {
    basis = 'ct-angiogram'
    const pct = grade === '<50%' ? 0.35 : grade === '50-70%' ? 0.6 : 0.8
    current = sForDiameterNarrowing(pct)
  } else if (inputs.cac !== undefined && inputs.cac > 0) {
    basis = 'calcium-score'
    // calcium 1-99 / 100-399 / 400+ picks the early / moderate / severe band (by diameter);
    // the risk factors place it inside that band, so lab and BP changes still move it
    const [lo, hi] = inputs.cac >= 400 ? [0.7, 0.84] : inputs.cac >= 100 ? [0.5, 0.69] : [0.1, 0.49]
    const within = clamp01(burden / 16)
    current = sForDiameterNarrowing(lo + (hi - lo) * within)
  } else if (inputs.cadProbability !== undefined && Number.isFinite(inputs.cadProbability)) {
    basis = 'cad-model'
    current = cadModelCurrent(inputs.cadProbability, current)
    if (inputs.priorCVD) current = Math.max(current, S_MODERATE)
  }

  // how fast it worsens: modifiable factors count fully, fixed ones a little
  const projected = scoreFactors(applyWhatIf(inputs, whatIf))
  const mod = projected.filter((q) => q.modifiable).reduce((a, q) => a + q.points, 0)
  const fixed = projected.filter((q) => !q.modifiable).reduce((a, q) => a + q.points, 0)
  const ratePerYear = 0.003 + 0.009 * (mod + 0.3 * fixed)

  return { factors, burden, basis, current, ratePerYear }
}

/**
 * Today's narrowing when the CAD model answered. The model was trained on angiography,
 * where CAD means 50%+ narrowing, so it answers one question: is there 50%+ narrowing?
 *   P >= CAD_BANDS.high (0.5): moderate band, 50% at P = 0.5 up to 69% at P = 1. It can't
 *                            tell moderate from severe, so without imaging never more.
 *   P <  0.5:                the risk factors place it, kept under 50% narrowing.
 * Illustrative mapping; needs clinical review.
 */
export function cadModelCurrent(p: number, riskFactorCurrent: number): number {
  const q = clamp01(p)
  const { high } = CAD_BANDS
  if (q >= high) return sForDiameterNarrowing(0.5 + 0.19 * ((q - high) / (1 - high)))
  return Math.min(riskFactorCurrent, sForDiameterNarrowing(0.49))
}

// ---------- progress -> what the 3D scene shows ----------

export const STAGES = [
  { name: 'Healthy', text: 'Open coronary arteries and normal flow.' },
  { name: 'Early plaque', text: 'Fatty plaque starting to line the LAD.' },
  { name: 'Moderate narrowing', text: 'The channel is narrowing; flow past the plaque drops.' },
  { name: 'Severe narrowing', text: 'Little blood gets past; the heart muscle beyond it is short of oxygen.' },
  { name: 'Artery blocked', text: 'The LAD is closed. No blood reaches the muscle beyond it (heart attack).' },
  { name: 'Cardiac arrest', text: 'The heart stops pumping. ECG goes flat; blood turns dark blue.' },
] as const

/** diameter narrowing (0..1) of the channel at stenosis s, the way CT/angiography grade it */
export const diameterNarrowing = (s: number) => 1 - crossSection(clamp01(s)).rChannel

// stage edges follow CAD-RADS diameter bands: <50% mild, 50-69% moderate, >=70% severe
const S_MODERATE = sForDiameterNarrowing(0.5)
const S_SEVERE = sForDiameterNarrowing(0.7)

const OCCLUDE_AT = 1.0 // progress where the artery starts closing
const BLOCKED_AT = OCCLUDE_AT + 0.075 // fully closed from here
const INFARCT_AT = 1.15
const ARREST_AT = 1.3
export const MAX_PROGRESS = 1.4

export function animAt(progress: number): AnimState {
  const p = Math.max(0, progress)
  const stenosis = clamp01(p)
  const occlusion = smooth((p - OCCLUDE_AT) / (BLOCKED_AT - OCCLUDE_AT))
  const infarct = smooth((p - INFARCT_AT) / 0.15)
  const arrest = smooth((p - ARREST_AT) / 0.1)

  const stage: AnimState['stage'] =
    p >= ARREST_AT ? 5 : p >= BLOCKED_AT ? 4 : p >= S_SEVERE ? 3 : p >= S_MODERATE ? 2 : p >= 0.05 ? 1 : 0

  // ischaemia shows on the ECG as ST depression, a closed artery as ST elevation
  const ischaemia = smooth((stenosis - 0.55) / 0.45)
  const st = -0.12 * ischaemia * (1 - occlusion) + 0.32 * occlusion * (1 - 0.6 * infarct)
  const t = 1 - 1.4 * ischaemia * (1 - occlusion) + 0.6 * occlusion
  const amp = 1 - arrest
  const ecgLabel =
    arrest > 0.5
      ? 'Flat line (asystole)'
      : p >= BLOCKED_AT
        ? 'ST elevation'
        : ischaemia > 0.3
          ? 'ST depression, flattened T'
          : 'Normal sinus rhythm'

  const flowPct = Math.round(distalFlowPct(stenosis) * (1 - occlusion) * (1 - arrest))

  return {
    progress: p,
    stage,
    stageName: STAGES[stage].name,
    stageText: STAGES[stage].text,
    stenosis,
    plaque: p >= 0.03,
    tint: clamp01(0.55 * Math.pow(stenosis, 1.6) + 0.35 * occlusion),
    occlusion,
    infarct,
    arrest,
    hrFactor: (1 + 0.15 * occlusion) * (1 - arrest),
    ecg: { st, t, amp, label: ecgLabel },
    narrowingPct: p >= BLOCKED_AT ? 100 : Math.round(100 * diameterNarrowing(stenosis)),
    flowPct,
  }
}

/** years until progress reaches `target` (Infinity if it never does within 100 years) */
export function yearsUntil(prog: Progression, target: number): number {
  if (prog.current >= target) return 0
  const y = (target - prog.current) / prog.ratePerYear
  return y > 100 ? Infinity : y
}

export const STAGE_STARTS = [0, 0.05, S_MODERATE, S_SEVERE, BLOCKED_AT, ARREST_AT]
