// Report values with their usual range and status, and general next steps: Nimisha (Dec 2026)
//
// Used by the detailed patient report. Everything comes from the uploaded report's own values;
// a value the report doesn't give is left out, never filled in. Ranges are common adult guide
// values (NCEP ATP III lipids, ADA glucose, 140/90 blood pressure, Asian Indian BMI).
import type { ReportFields } from '@/store/simStore';
import type { HistoryItem } from '@/features/reportView';
import { resolveApoBApoA1Ratio } from '@/features/apoRatio';

export type FindingStatus = 'normal' | 'borderline' | 'high' | 'low' | 'info';

export interface Finding {
  group: 'vitals' | 'blood' | 'scan';
  label: string;
  value: string;
  unit: string;
  range: string;
  status: FindingStatus;
  statusText: string;
}

export const resolvedRatio = (f: ReportFields) => resolveApoBApoA1Ratio(f.apoBApoa1Ratio, f.apoA1, f.apoB ?? 0)?.value;

const show = (v: number, digits = 1) => String(Number(v.toFixed(digits)));
const TEXT: Record<FindingStatus, string> = { normal: 'Normal', borderline: 'Borderline', high: 'High', low: 'Low', info: 'Noted' };

/** under `mid` is normal, `mid` up to `high` is borderline, `high` and over is high */
const upper = (v: number, mid: number, high: number): FindingStatus => (v >= high ? 'high' : v >= mid ? 'borderline' : 'normal');

/** 180/120 or more: the level at which guidelines ask for prompt medical contact */
const veryHighBp = (f: ReportFields) => (f.systolic ?? 0) >= 180 || (f.diastolic ?? 0) >= 120;

/**
 * Values that shouldn't wait for a routine visit, shown before the other next steps.
 * Glucose levels: ADA (under 70 mg/dL is low, under 54 is seriously low).
 */
export function urgentValues(f: ReportFields): string[] {
  const out: string[] = [];
  if (veryHighBp(f))
    out.push(
      'Blood pressure is very high: rest for 5 minutes and measure again. If it is still this high, contact a doctor today. With chest pain, breathlessness, severe headache, weakness, or trouble seeing or speaking, get emergency care now.',
    );
  const sugar = Math.min(f.fastingGlucose ?? Infinity, f.postprandialGlucose ?? Infinity);
  if (sugar < 54)
    out.push('Blood sugar in this report is very low: contact a doctor today. If you feel shaky, sweaty or confused now, take sugar or a sweet drink and get medical help at once.');
  else if (sugar < 70) out.push('Blood sugar is low: contact your doctor soon, especially if you take diabetes medicine.');
  return out;
}

export function clinicalFindings(f: ReportFields, ratio: number | undefined): Finding[] {
  const out: Finding[] = [];
  const add = (
    group: Finding['group'], label: string, value: string, unit: string, range: string, status: FindingStatus, statusText = TEXT[status],
  ) => out.push({ group, label, value, unit, range, status, statusText });
  const female = f.sex === 'female';

  // vital signs
  if (f.systolic !== undefined) {
    const d = f.diastolic;
    const st: FindingStatus =
      f.systolic >= 140 || (d ?? 0) >= 90 ? 'high' : f.systolic >= 120 || (d ?? 0) >= 80 ? 'borderline' : f.systolic < 90 ? 'low' : 'normal';
    add('vitals', 'Blood pressure', d !== undefined ? `${show(f.systolic, 0)}/${show(d, 0)}` : show(f.systolic, 0), 'mmHg', 'under 120/80', st, veryHighBp(f) ? 'Very high' : undefined);
  }
  if (f.heartRate !== undefined)
    add('vitals', 'Heart rate', show(f.heartRate, 0), 'bpm', '60 to 100', f.heartRate > 100 ? 'high' : f.heartRate < 60 ? 'low' : 'normal');
  if (f.bmi !== undefined)
    add('vitals', 'BMI', show(f.bmi), 'kg/m²', '18.5 to 22.9', f.bmi < 18.5 ? 'low' : upper(f.bmi, 23, 25));

  // blood tests
  if (f.totalCholesterol !== undefined)
    add('blood', 'Total cholesterol', show(f.totalCholesterol), 'mg/dL', 'under 200', upper(f.totalCholesterol, 200, 240));
  if (f.ldl !== undefined) add('blood', 'LDL cholesterol', show(f.ldl), 'mg/dL', 'under 100', upper(f.ldl, 100, 160));
  if (f.hdl !== undefined) {
    // the cut-off depends on sex; without it only values clear for both are judged
    const range = f.sex === undefined ? '40 or more (men), 50 or more (women)' : female ? '50 or more' : '40 or more';
    const st: FindingStatus = f.sex === undefined ? (f.hdl < 40 ? 'low' : f.hdl < 50 ? 'info' : 'normal') : f.hdl < (female ? 50 : 40) ? 'low' : 'normal';
    add('blood', 'HDL cholesterol', show(f.hdl), 'mg/dL', range, st, st === 'info' ? 'Depends on sex' : undefined);
  }
  if (f.triglycerides !== undefined) add('blood', 'Triglycerides', show(f.triglycerides), 'mg/dL', 'under 150', upper(f.triglycerides, 150, 200));
  if (f.vldl !== undefined) add('blood', 'VLDL cholesterol', show(f.vldl), 'mg/dL', '30 or less', f.vldl > 30 ? 'high' : 'normal');
  if (f.apoB !== undefined) add('blood', 'ApoB', show(f.apoB), 'mg/dL', 'under 90', upper(f.apoB, 90, 130));
  if (f.apoA1 !== undefined) add('blood', 'ApoA1', show(f.apoA1), 'mg/dL', 'see your lab’s range', 'info');
  if (ratio !== undefined) add('blood', 'ApoB / ApoA1 ratio', show(ratio, 2), '', 'see your lab’s range', 'info');
  if (f.lpa !== undefined) add('blood', 'Lipoprotein(a)', show(f.lpa), 'mg/dL', 'under 30', upper(f.lpa, 30, 50));
  if (f.hsCRP !== undefined) add('blood', 'hs-CRP', show(f.hsCRP, 2), 'mg/L', 'under 1', f.hsCRP > 3 ? 'high' : f.hsCRP >= 1 ? 'borderline' : 'normal');
  if (f.hba1c !== undefined) add('blood', 'HbA1c', show(f.hba1c), '%', 'under 5.7', upper(f.hba1c, 5.7, 6.5));
  if (f.fastingGlucose !== undefined) add('blood', 'Fasting glucose', show(f.fastingGlucose), 'mg/dL', '70 to 99', f.fastingGlucose < 70 ? 'low' : upper(f.fastingGlucose, 100, 126), f.fastingGlucose < 54 ? 'Very low' : undefined);
  if (f.postprandialGlucose !== undefined)
    add('blood', 'Glucose after food (2 hours)', show(f.postprandialGlucose), 'mg/dL', '70 to 139', f.postprandialGlucose < 70 ? 'low' : upper(f.postprandialGlucose, 140, 200), f.postprandialGlucose < 54 ? 'Very low' : undefined);

  // heart scan
  if (f.cac !== undefined)
    add('scan', 'Coronary calcium score', show(f.cac), 'AU', '0', f.cac >= 100 ? 'high' : f.cac > 0 ? 'borderline' : 'normal', f.cac > 0 && f.cac < 100 ? 'Some calcium' : undefined);
  if (f.stenosisSeverity !== undefined) {
    const NARROWING: Record<string, [string, FindingStatus, string]> = {
      none: ['None', 'normal', 'Normal'],
      '<50%': ['Under 50%', 'borderline', 'Mild'],
      '50-70%': ['50 to 69%', 'high', 'Moderate'],
      '>70%': ['70% or more', 'high', 'Severe'],
    };
    const n = NARROWING[f.stenosisSeverity];
    if (n) add('scan', 'Heart artery narrowing', n[0], '', 'None', n[1], n[2]);
  }
  if (f.plaqueType && String(f.plaqueType) !== 'none') add('scan', 'Plaque type', String(f.plaqueType), '', 'No plaque', 'info', 'Present');
  if (f.plaqueLocation?.length) add('scan', 'Arteries named', f.plaqueLocation.join(', '), '', 'No plaque', 'info');
  if (f.fai !== undefined) add('scan', 'Fat attenuation index (FAI)', show(f.fai), 'HU', 'below −70.1', f.fai >= -70.1 ? 'high' : 'normal');
  return out;
}

export interface RecommendedActions {
  doctor: string[];
  lifestyle: string[];
  monitoring: string[];
}

/** General next steps from the result and the report's own values (fixed rules, not advice). */
export function recommendedActions(
  f: ReportFields, band: 'Low' | 'Moderate' | 'High' | undefined, kind: string, history: HistoryItem[],
): RecommendedActions {
  const doctor: string[] = [];
  const lifestyle: string[] = [];
  const monitoring: string[] = [];
  const highBp = f.systolic !== undefined && (f.systolic >= 140 || (f.diastolic ?? 0) >= 90);
  const diabeticRange = (f.hba1c ?? 0) >= 6.5 || (f.fastingGlucose ?? 0) >= 126 || (f.postprandialGlucose ?? 0) >= 200;
  const preDiabetic = !diabeticRange && ((f.hba1c ?? 0) >= 5.7 || (f.fastingGlucose ?? 0) >= 100 || (f.postprandialGlucose ?? 0) >= 140);
  const lipids = (f.ldl ?? 0) >= 100 || (f.totalCholesterol ?? 0) >= 200 || (f.triglycerides ?? 0) >= 150;

  if (kind === 'imaging' || kind === 'known-disease') doctor.push('Your report shows heart disease: follow up with your cardiologist about treatment and next tests.');
  else if (band === 'High') doctor.push('High estimated risk: see a doctor soon to discuss further heart tests.');
  else if (band === 'Moderate') doctor.push('Moderate estimated risk: discuss this result and your risk factors.');
  else if (band === 'Low') doctor.push('Low estimated risk: show this report at your next routine visit.');
  else doctor.push('There are not enough values for a result. Ask which heart checks you need.');
  if (f.chestPain === 'typical') doctor.push('Your report mentions chest pain on exertion: have it checked soon.');
  if (highBp) doctor.push('Blood pressure is high: have it rechecked.');
  if ((f.ldl ?? 0) >= 160) doctor.push('LDL cholesterol is high: ask about lowering it.');
  if ((f.triglycerides ?? 0) >= 200) doctor.push('Triglycerides are high: ask about lowering them.');
  if (diabeticRange) doctor.push('Blood sugar is in the diabetic range: ask about diagnosis or control.');
  if ((f.lpa ?? 0) >= 50) doctor.push('Lipoprotein(a) is high: ask what this means for you.');
  if ((f.cac ?? 0) > 0 && kind !== 'imaging') doctor.push('Calcium was found in the heart arteries: discuss the score.');
  if (f.stenosisSeverity === '<50%') doctor.push('Mild artery narrowing was found: discuss the scan.');

  if (f.smoking === 'current') lifestyle.push('Stop smoking: this is one of the most useful steps for your heart.');
  if (lipids) lifestyle.push('Cut down on fried food, bakery items and sugary drinks.');
  if (highBp || f.hypertension) lifestyle.push('Use less salt, pickles and packaged snacks.');
  if (diabeticRange || preDiabetic || f.diabetes) lifestyle.push('Limit sweets and refined carbohydrates.');
  if (f.bmi !== undefined && f.bmi >= 23) lifestyle.push(`BMI is ${f.bmi.toFixed(1)}: a gradual weight loss can help. Ask your doctor for a target.`);
  lifestyle.push('Ask your doctor how much exercise is safe for you.');

  if (f.systolic !== undefined) monitoring.push(highBp ? 'Blood pressure: as often as your doctor advises.' : 'Blood pressure: at routine visits.');
  if (lipids) monitoring.push('Lipid profile: repeat when your doctor advises.');
  if (diabeticRange || preDiabetic || f.diabetes) monitoring.push('Blood sugar and HbA1c: repeat when your doctor advises.');
  const unknown = history.filter((h) => h.value === undefined && h.key !== 'priorCVD');
  if (unknown.length) monitoring.push(`Tell your doctor about: ${unknown.map((h) => h.label.replace(' (history)', '').toLowerCase()).join(', ')} (not in this report).`);
  monitoring.push('For chest pain, breathlessness or fainting, get emergency care at once.');
  // an urgent value comes first; "at your next routine visit" and "have it rechecked" are not said beside it
  const urgent = urgentValues(f);
  return { doctor: urgent.length ? [...urgent, ...doctor.filter((d) => !/routine visit/i.test(d) && !(veryHighBp(f) && /^Blood pressure is high/.test(d)))] : doctor, lifestyle, monitoring };
}
