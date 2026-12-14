export function crossSection(s: number): { rWall: number; rChannel: number; areaPct: number }
export function flowColor(s: number): string
export function lerpHex(a: string, b: string, t: number): string
export function distalFlowPct(s: number): number
export function levelFromScore(score: number): 1 | 2 | 3
export const CUTOFFS: { elevated: number; high: number }
export const LEVELS: Record<1 | 2 | 3, {
  id: number
  name: string
  badge: string
  stenosis: number
  plaque: boolean
  tint: number
  points: string[]
}>
