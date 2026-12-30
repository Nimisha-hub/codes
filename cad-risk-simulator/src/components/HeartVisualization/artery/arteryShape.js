import { crossSection } from '../lib/risk'

// Shape of the cutaway artery, in scene units (1 unit is roughly 1 mm).
// The vessel runs along X; blood flows from -X to +X. Angle 0 faces the camera (+Z), 90 degrees is up (+Y).

export const R = 1.5 // open channel radius of the healthy artery
export const R_CORE = 1.6 // outer edge of the inner lining: plaque grows inward from here
export const R_MEDIA = 1.98 // muscle layer
export const R_OUTER = 2.16 // outer coat
export const HALF_LEN = 10
export const CUT = 4.7 // the wall is cut away between x = -CUT and x = +CUT

const DEG = Math.PI / 180
export const TH_TOP = 104 * DEG // upper cut edge
export const TH_BOT = -56 * DEG // lower cut edge
export const TH_FRONT = (TH_TOP + TH_BOT) / 2
export const BACK_ARC = 2 * Math.PI - (TH_TOP - TH_BOT)

// where the cap tears (on the lower plaque, just upstream of the tightest point)
export const TEAR_X = -0.45

const clamp01 = (v) => Math.min(1, Math.max(0, v))
export const smooth = (v) => {
  const t = clamp01(v)
  return t * t * (3 - 2 * t)
}

/** how much of the full narrowing applies at x (1 at the middle of the plaque) */
export const along = (x) => Math.exp(-Math.pow(Math.abs(x + 0.12 * Math.sin(x * 1.3)) / 2.05, 2.7))

const angDist = (a, b) => {
  const d = Math.abs(a - b) % (2 * Math.PI)
  return d > Math.PI ? 2 * Math.PI - d : d
}

/** plaque is thickest at the two cut edges, so the cut shows it best */
export function around(theta) {
  const d = Math.min(angDist(theta, TH_TOP), angDist(theta, TH_BOT))
  return 0.66 + 0.34 * Math.exp(-((d / 0.85) ** 2))
}

const lumps = (x, th) =>
  0.5 * Math.sin(x * 4.1 + th * 3) + 0.3 * Math.sin(x * 7.3 - th * 5 + 1.7) + 0.2 * Math.sin(x * 11.9 + th * 7)

/** diameter narrowing (0..1): the same formula as the "LAD narrowing" number on the page */
export const narrowing = (s) => 1 - crossSection(s).rChannel

/** channel radius at (x, theta) for narrowing A (0..1) and tear 0..1 */
export function channelRadius(x, theta, A, tear = 0) {
  const g = along(x)
  let r = R * (1 - A * g * around(theta)) + 0.05 * A * g * lumps(x, theta)
  if (tear > 0) {
    const d = angDist(theta, TH_BOT)
    const side = Math.exp(-((d / 0.55) ** 2))
    const depth = Math.min(0.62, 0.8 * A * R * g)
    const q = (x - TEAR_X) / 0.24
    // a V-shaped tear with slightly raised lips
    r += tear * side * depth * (Math.exp(-q * q * 1.6) * 1.15 - 0.28 * Math.exp(-((Math.abs(q) - 1.7) ** 2) * 3))
  }
  return Math.max(0.12, r)
}

/** thickness of the lining / fibrous cap: thicker over the plaque, gone inside the tear */
export function capThickness(x, theta, A, tear = 0) {
  const g = along(x) * A
  const t = 0.085 + 0.06 * g
  if (tear <= 0 || angDist(theta, TH_BOT) > 0.6) return t
  return t * (1 - tear * Math.exp(-(((x - TEAR_X) / 0.26) ** 4)))
}

/** gentle bend of the whole vessel */
export const bend = (x) => -0.012 * x * x

export function place(x, theta, r, out, i) {
  out[i] = x
  out[i + 1] = bend(x) + r * Math.sin(theta)
  out[i + 2] = r * Math.cos(theta)
}

/** mean open area at x compared with the healthy artery */
export function areaRatio(x, A) {
  const g = along(x) * A
  const k = 1 - g * 0.78
  return Math.max(0.06, k * k)
}
