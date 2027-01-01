// Blood pressure from up to three readings, averaged.
// Systolic and diastolic are averaged separately and rounded to the nearest mmHg.

export interface BpReading {
  systolic: number;
  diastolic: number;
}

/** What is typed in the boxes, before it is checked */
export interface BpRow {
  systolic: string;
  diastolic: string;
}

export const BP_ROWS = 3;
export const emptyRows = (): BpRow[] => Array.from({ length: BP_ROWS }, () => ({ systolic: '', diastolic: '' }));
export const toRow = (r: BpReading): BpRow => ({ systolic: String(r.systolic), diastolic: String(r.diastolic) });

const isValid = (s: number, d: number) => s >= 60 && s <= 260 && d >= 30 && d <= 160 && s > d;

/** undefined = the row is empty or fine; otherwise what to correct (same limits as the report reader) */
export function rowProblem(row: BpRow): string | undefined {
  const s = row.systolic.trim();
  const d = row.diastolic.trim();
  if (!s && !d) return undefined;
  if (!s || !d) return 'Enter both numbers, or clear this reading.';
  const sys = Number(s);
  const dia = Number(d);
  if (!Number.isFinite(sys) || sys < 60 || sys > 260) return 'The upper number should be between 60 and 260.';
  if (!Number.isFinite(dia) || dia < 30 || dia > 160) return 'The lower number should be between 30 and 160.';
  if (sys <= dia) return 'The upper number should be higher than the lower number.';
  return undefined;
}

/** the rows that are complete and sensible */
export function validReadings(rows: BpRow[]): BpReading[] {
  return rows
    .filter((r) => r.systolic.trim() && r.diastolic.trim() && !rowProblem(r))
    .map((r) => ({ systolic: Number(r.systolic), diastolic: Number(r.diastolic) }));
}

export function averageBp(readings: BpReading[]): BpReading | undefined {
  if (readings.length === 0) return undefined;
  const mean = (pick: (r: BpReading) => number) => Math.round(readings.reduce((t, r) => t + pick(r), 0) / readings.length);
  return { systolic: mean((r) => r.systolic), diastolic: mean((r) => r.diastolic) };
}

/**
 * Several resting readings printed in one report: "BP Reading 1: 148/92", "2nd BP 142/88",
 * "BP: 148/92, 142/88, 140/86 mmHg". Exercise readings and reference ranges are left out.
 * Returns [] unless the report prints at least two.
 */
export function readingsFromText(text: string): BpReading[] {
  const found: BpReading[] = [];
  let block = 0; // lines after a BP heading that may still list readings
  for (const line of text.split('\n')) {
    const isBp = /(?:Blood\s+Pressure|\bB\.?P\.?\b|\bNIBP\b)/i.test(line);
    const isReading = /\b(?:reading|measurement|1st|2nd|3rd|first|second|third)\b/i.test(line);
    if (isBp) block = 4;
    else if (block > 0) block--;
    if (!isBp && !(block > 0 && isReading)) continue;
    if (/\b(?:peak|max(?:imum)?|exercise|recovery|stage|standing|target|goal|average|avg|mean|previous|history)\b/i.test(line)) continue;
    // readings taken during or after a treadmill test ("BP at 3 min 170/90") are not resting ones
    if (/\b(?:TMT|treadmill|stress|bruce|METs?)\b|\b(?:at|after)\s+\d+\s*min|\b\d+(?:st|nd|rd|th)?\s*min(?:ute)?s?\b/i.test(line) && !/\b(?:rest(?:ing)?|apart|interval|later|gap)\b/i.test(line)) continue;
    // drop the reference range: "(Normal < 120/80)", "< 120/80", "Ref: 120/80"
    const own = line.replace(/\([^)]*\)/g, ' ').replace(/(?:ref(?:erence)?|normal|range|desirable|optimal)\b.*$/i, ' ').replace(/[<>≤≥]\s*=?\s*\d{2,3}\s*\/\s*\d{2,3}/g, ' ');
    // a date such as 12/08/2026 is not a reading
    for (const m of own.matchAll(/(?<![\d/])(\d{2,3})\s*\/\s*(\d{2,3})(?![\d/])/g)) {
      const s = Number(m[1]);
      const d = Number(m[2]);
      if (isValid(s, d)) found.push({ systolic: s, diastolic: d });
    }
  }
  return found.length >= 2 ? found.slice(0, BP_ROWS) : [];
}
