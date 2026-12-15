/**
 * ApoB / ApoA1 ratio from measured values only
 * ============================================
 * One rule for every screen and every risk recalculation:
 *   1. the ratio printed on the applied report, else
 *   2. ApoB ÷ the measured ApoA1 from the report, else
 *   3. not available (undefined).
 * ApoA1 is never estimated from HDL (the old HDL × 2 proxy is gone).
 *
 * In case 2 the ApoB is the report's value when it has one, otherwise the
 * Sniderman estimate from non-HDL cholesterol; `apoBMeasured` says which.
 */

export type ApoRatioSource = 'report' | 'measured-apoa1';

export interface ApoRatio {
  value: number;
  source: ApoRatioSource;
}

export function resolveApoBApoA1Ratio(
  reportRatio: number | null | undefined,
  apoA1: number | null | undefined,
  apoB: number
): ApoRatio | undefined {
  if (reportRatio != null && reportRatio > 0) return { value: reportRatio, source: 'report' };
  if (apoA1 != null && apoA1 > 0 && apoB > 0) return { value: apoB / apoA1, source: 'measured-apoa1' };
  return undefined;
}

/** The ratio for the current store state. */
export function apoRatioFromState(s: {
  reportedApoBRatio: number | null;
  apoA1: number | null;
  apoBPanel: { apoB: number };
}): ApoRatio | undefined {
  return resolveApoBApoA1Ratio(s.reportedApoBRatio, s.apoA1, s.apoBPanel.apoB);
}
