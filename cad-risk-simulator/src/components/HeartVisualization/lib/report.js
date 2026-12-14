// Blood-report values -> status chips + a placeholder risk estimate.
// The REAL risk should come from your CAD model (report.score, or VITE_PREDICT_URL).

export const DEFAULT_REPORT = {
  sbp: 118, dbp: 76, tc: 178, tg: 120, apoa: 140, apob: 80, crp: 0.8,
  smoking: 'no', activity: 'moderate', diet: 'average', family: 'no', hr: 72,
}

// rule(v) -> 'ok' | 'watch' | 'flag'.  Typical ranges: confirm against the lab's own reference ranges.
export const NUMERIC = [
  { key: 'sbp', label: 'Systolic BP', unit: 'mmHg', min: 70, max: 240, rule: (v) => (v >= 140 ? 'flag' : v >= 120 ? 'watch' : 'ok') },
  { key: 'dbp', label: 'Diastolic BP', unit: 'mmHg', min: 40, max: 150, rule: (v) => (v >= 90 ? 'flag' : v >= 80 ? 'watch' : 'ok') },
  { key: 'tc', label: 'Total cholesterol', unit: 'mg/dL', min: 80, max: 400, rule: (v) => (v >= 240 ? 'flag' : v >= 200 ? 'watch' : 'ok') },
  { key: 'tg', label: 'Triglycerides', unit: 'mg/dL', min: 30, max: 800, rule: (v) => (v >= 200 ? 'flag' : v >= 150 ? 'watch' : 'ok') },
  { key: 'apoa', label: 'ApoA-I', unit: 'mg/dL', min: 50, max: 250, rule: (v) => (v < 100 ? 'flag' : v < 120 ? 'watch' : 'ok') },
  { key: 'apob', label: 'ApoB', unit: 'mg/dL', min: 30, max: 220, rule: (v) => (v >= 120 ? 'flag' : v >= 90 ? 'watch' : 'ok') },
  { key: 'crp', label: 'hs-CRP', unit: 'mg/L', min: 0, max: 30, step: 0.1, rule: (v) => (v > 3 ? 'flag' : v >= 1 ? 'watch' : 'ok') },
]

export const SELECTS = [
  { key: 'smoking', label: 'Smoking', options: ['no', 'yes'], rule: (v) => (v === 'yes' ? 'flag' : 'ok') },
  { key: 'activity', label: 'Activity', options: ['low', 'moderate', 'high'], rule: (v) => (v === 'low' ? 'watch' : 'ok') },
  { key: 'diet', label: 'Diet', options: ['poor', 'average', 'good'], rule: (v) => (v === 'poor' ? 'watch' : 'ok') },
  { key: 'family', label: 'Family history', options: ['no', 'yes'], rule: (v) => (v === 'yes' ? 'watch' : 'ok') },
]

const POINTS = { ok: 0, watch: 1, flag: 2 }
const MAX_POINTS = NUMERIC.length * 2 + 2 + 1 + 1 + 1

export function assess(report) {
  const status = {}
  let points = 0
  for (const f of [...NUMERIC, ...SELECTS]) {
    const v = report[f.key]
    const s = v === undefined || v === '' || Number.isNaN(v) ? 'ok' : f.rule(v)
    status[f.key] = s
    points += POINTS[s]
  }
  // Several parameters together drive the estimate: one abnormal value alone never means a blocked artery.
  return { status, estimate: points / MAX_POINTS }
}

// ---- parsing (URL params / postMessage / form) -------------------------------------------
const ALIAS = { smoker: 'smoking', bpm: 'hr', heartrate: 'hr', systolic: 'sbp', diastolic: 'dbp', apo_a: 'apoa', apo_b: 'apob', cholesterol: 'tc', triglycerides: 'tg', familyhistory: 'family' }
const YES = (v) => (v === true || v === 1 || /^(1|y|yes|true)$/i.test(String(v)) ? 'yes' : 'no')

export function parseReport(raw = {}) {
  const src = {}
  for (const [k, v] of Object.entries(raw)) src[ALIAS[k.toLowerCase()] ?? k.toLowerCase()] = v
  const out = {}
  for (const f of NUMERIC) {
    const n = Number(src[f.key])
    if (src[f.key] !== undefined && src[f.key] !== '' && Number.isFinite(n)) out[f.key] = Math.min(f.max, Math.max(f.min, n))
  }
  const hr = Number(src.hr)
  if (Number.isFinite(hr) && hr > 0) out.hr = Math.min(140, Math.max(40, hr))
  if (src.smoking !== undefined) out.smoking = YES(src.smoking)
  if (src.family !== undefined) out.family = YES(src.family)
  if (['low', 'moderate', 'high'].includes(String(src.activity).toLowerCase())) out.activity = String(src.activity).toLowerCase()
  if (['poor', 'average', 'good'].includes(String(src.diet).toLowerCase())) out.diet = String(src.diet).toLowerCase()
  const score = Number(src.score ?? src.risk_score)
  if (src.score !== undefined || src.risk_score !== undefined) if (Number.isFinite(score)) out.score = Math.min(1, Math.max(0, score > 1 ? score / 100 : score))
  if (Array.isArray(src.ecg) && src.ecg.length > 20) out.ecg = src.ecg.map(Number).filter(Number.isFinite)
  return out
}

export function reportFromUrl() {
  const q = Object.fromEntries(new URLSearchParams(window.location.search))
  const parsed = parseReport(q)
  return Object.keys(parsed).length ? { ...DEFAULT_REPORT, ...parsed } : null
}

// Origins allowed to push a report into this page with window.postMessage
export const ALLOWED_ORIGINS = [
  'https://simulator-kohl-five.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]

// Bar scales + zone limits for the lab-metric range bars (typical ranges: confirm with the lab report)
export const ZONES = {
  sbp: { scale: [90, 180], watch: 120, flag: 140 },
  dbp: { scale: [50, 110], watch: 80, flag: 90 },
  tc: { scale: [120, 300], watch: 200, flag: 240 },
  tg: { scale: [50, 300], watch: 150, flag: 200 },
  apoa: { scale: [60, 200], watch: 120, flag: 100, inverse: true },
  apob: { scale: [40, 160], watch: 90, flag: 120 },
  crp: { scale: [0, 6], watch: 1, flag: 3 },
}