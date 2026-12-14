// Risk level -> visual state (stenosis 0 / ~0.5 / 1 from the handover doc)
export const LEVELS = {
  1: {
    id: 1,
    name: 'Healthy',
    badge: 'Low risk visualisation',
    stenosis: 0,
    plaque: false,
    tint: 0,
    points: ['Normal-looking heart', 'Open coronary arteries', 'Normal blood flow', 'No visible arterial blockage'],
  },
  2: {
    id: 2,
    name: 'Elevated',
    badge: 'Elevated risk visualisation',
    stenosis: 0.5,
    plaque: true,
    tint: 0.22,
    points: ['Plaque build-up inside the LAD', 'Narrowing of the artery', 'Reduced flow through the affected region', 'Heart remains anatomically intact'],
  },
  3: {
    id: 3,
    name: 'High',
    badge: 'High risk visualisation',
    stenosis: 1,
    plaque: true,
    tint: 0.55,
    points: ['Severe narrowing of the LAD', 'Significantly reduced flow', 'Affected muscle region highlighted', 'Dead-muscle styling only if MI is clinically confirmed'],
  },
}

// PLACEHOLDER cut-offs: replace with your validated CAD model's cut-offs.
export const CUTOFFS = { elevated: 0.2, high: 0.5 }

export function levelFromScore(score) {
  const s = Number(score)
  if (!Number.isFinite(s)) return 1
  if (s >= CUTOFFS.high) return 3
  if (s >= CUTOFFS.elevated) return 2
  return 1
}

// Artery cross-section at the narrowing (handover doc formulas)
export function crossSection(s) {
  const rWall = 1 - 0.65 * s
  const rChannel = (1 - 0.65 * s) * (1 - 0.55 * s)
  return { rWall, rChannel, areaPct: rChannel * rChannel * 100 }
}

// ---- colour ramp: red (normal flow) -> blue -> near-black (flow almost gone)
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
export function lerpHex(a, b, t) {
  const A = hex(a)
  const B = hex(b)
  return (
    '#' +
    A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')
  )
}
export function flowColor(s) {
  const x = Math.min(1, Math.max(0, s))
  return x < 0.5
    ? lerpHex('#ff3b4e', '#5b6cf0', x / 0.5)
    : lerpHex('#5b6cf0', '#1d2440', (x - 0.5) / 0.5)
}

// Visual downstream flow (matches the slow-down used by the particles)
export const distalFlowPct = (s) => Math.round((1 - 0.75 * s) * 100)