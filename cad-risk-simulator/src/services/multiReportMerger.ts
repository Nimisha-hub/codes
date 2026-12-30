// Report validation and extraction fixes: Nimisha (Dec 2026)
/**
 * Multi-Report Merger Service
 * ===========================
 * Deterministic aggregation, conflict detection, and provenance tracking
 * when processing multiple medical reports from different laboratories,
 * hospitals, or diagnostic centers.
 *
 * Strict Clinical Safety Rules:
 * 1. Do NOT silently overwrite one result with another.
 * 2. Preserve both source values, source documents, dates, and units.
 * 3. Never average conflicting values or invent clinical selection rules.
 * 4. Distinct complementary parameters from different reports merge cleanly.
 * 5. Full traceability to source file, report date, facility, and page number.
 */

import type { ReportFields, ExtractedParameterDetail, ParameterConflict, ParameterConflictSource } from '../store/simStore';
import type { ExtractedReportResult } from './clinicalExtractor';

export const FIELD_LABELS: Record<keyof ReportFields, { label: string; defaultUnit?: string }> = {
  totalCholesterol: { label: 'Total Cholesterol', defaultUnit: 'mg/dL' },
  hdl: { label: 'HDL Cholesterol', defaultUnit: 'mg/dL' },
  ldl: { label: 'LDL Cholesterol', defaultUnit: 'mg/dL' },
  vldl: { label: 'VLDL Cholesterol', defaultUnit: 'mg/dL' },
  triglycerides: { label: 'Triglycerides', defaultUnit: 'mg/dL' },
  apoB: { label: 'Apolipoprotein B', defaultUnit: 'mg/dL' },
  apoA1: { label: 'Apolipoprotein A1', defaultUnit: 'mg/dL' },
  apoBApoa1Ratio: { label: 'ApoB / ApoA-1 Ratio', defaultUnit: 'ratio' },
  lpa: { label: 'Lipoprotein(a)', defaultUnit: 'mg/dL' },
  hsCRP: { label: 'High-Sensitivity CRP', defaultUnit: 'mg/L' },
  hba1c: { label: 'HbA1c Glycated Hemoglobin', defaultUnit: '%' },
  fastingGlucose: { label: 'Fasting Blood Glucose', defaultUnit: 'mg/dL' },
  postprandialGlucose: { label: 'Postprandial Blood Glucose', defaultUnit: 'mg/dL' },
  cac: { label: 'Coronary Artery Calcium (CAC)', defaultUnit: 'Agatston' },
  fai: { label: 'Fat Attenuation Index (FAI)', defaultUnit: 'HU' },
  plaqueType: { label: 'Plaque Morphology' },
  plaqueLocation: { label: 'Plaque Location' },
  stenosisSeverity: { label: 'Maximal Stenosis' },
  systolic: { label: 'Systolic Blood Pressure', defaultUnit: 'mmHg' },
  diastolic: { label: 'Diastolic Blood Pressure', defaultUnit: 'mmHg' },
  heartRate: { label: 'Heart Rate', defaultUnit: 'bpm' },
  bmi: { label: 'Body Mass Index (BMI)', defaultUnit: 'kg/m²' },
  patientName: { label: 'Patient Name' },
  patientId: { label: 'Patient ID / MRN' },
  age: { label: 'Age', defaultUnit: 'years' },
  sex: { label: 'Biological Sex' },
  priorCVD: { label: 'Known Heart Disease' },
  ischaemiaStress: { label: 'Reduced Blood Flow (stress test)' },
  ischaemiaEcg: { label: 'Reduced Blood Flow (ECG)' },
  ischaemiaPerfusion: { label: 'Reduced Blood Flow (perfusion scan)' },
  ischaemiaEcho: { label: 'Reduced Blood Flow (echo)' },
  hypertension: { label: 'High Blood Pressure (history)' },
  diabetes: { label: 'Diabetes (history)' },
  smoking: { label: 'Smoking' },
  familyHistoryCAD: { label: 'Family History of Heart Disease' },
  chestPain: { label: 'Chest Pain' },
};

export interface ProcessedReportInput {
  fileName: string;
  result: ExtractedReportResult;
  reportDate?: string;
  facilityName?: string;
}

export interface MergedReportsResult {
  mergedFields: ReportFields;
  parameterDetails: ExtractedParameterDetail[];
  conflicts: ParameterConflict[];
  unmappedFields: string[];
  totalExtractedCount: number;
  patientName?: string;
  patientId?: string;
  summaryNotes: string[];
  sourceReportsCount: number;
  hasUnresolvedConflicts: boolean;
  /**
   * Why the reports look like they belong to different patients (empty if not):
   * different names, or a different sex. Applying such a set would mix two people.
   */
  patientMismatch: string[];
}

/** Lower-case name words of 2+ letters, without titles ("Smt. Anjali Rao" -> ["anjali", "rao"]). */
function nameWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !/^(?:mr|mrs|ms|miss|dr|smt|shri|sri|kum|kumari|master)$/.test(w));
}

/** Same word, allowing one OCR slip ("anita" / "anlta"). */
function similarWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length !== b.length || a.length < 4) return false;
  return [...a].filter((ch, i) => ch !== b[i]).length <= 1;
}

/**
 * Family members share a surname ("Anita Rao" and "Sunita Rao"). The names differ when neither
 * first name appears in the other name. Word order ("Rao Anita"), extra middle names and
 * initials ("A. Rao") don't count as a difference.
 */
function differentFirstName(a: string[], b: string[]): boolean {
  if (a.length < 2 || b.length < 2) return false;
  return !b.some((w) => similarWord(w, a[0])) && !a.some((w) => similarWord(w, b[0]));
}

/**
 * Reports that look like they belong to different patients. Names differ when they share
 * no word ("Anjali Rao" vs "Suresh Gowda"; "Rajesh K. Sharma" and "RAJESH SHARMA" match).
 * Patient IDs are not compared: each lab issues its own. Ages are not compared either:
 * reports can be years apart.
 */
export function detectPatientMismatch(reports: ProcessedReportInput[]): string[] {
  const reasons: string[] = [];
  const named = reports
    .map((r) => ({ file: r.fileName, name: r.result.patientName ?? r.result.fields.patientName }))
    .filter((r): r is { file: string; name: string } => Boolean(r.name));
  for (let i = 1; i < named.length; i++) {
    const a = nameWords(named[0].name);
    const b = nameWords(named[i].name);
    if (a.length && b.length && (!a.some((w) => b.includes(w)) || differentFirstName(a, b))) {
      reasons.push(`Different names: "${named[0].name}" (${named[0].file}) and "${named[i].name}" (${named[i].file})`);
    }
  }
  const sexed = reports.filter((r) => r.result.fields.sex);
  const firstSex = sexed[0]?.result.fields.sex;
  const other = sexed.find((r) => r.result.fields.sex !== firstSex);
  if (other) {
    reasons.push(`Different sex: ${firstSex} (${sexed[0].fileName}) and ${other.result.fields.sex} (${other.fileName})`);
  }
  return reasons;
}

/**
 * Compare two biomarker values for clinical equivalence
 */
export function areValuesEqual(
  a: number | string | string[] | undefined,
  b: number | string | string[] | undefined
): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;

  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) < 0.001;
  }

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    const sortedA = [...a].sort();
    const sortedB = [...b].sort();
    return sortedA.every((v, i) => v.toLowerCase() === sortedB[i].toLowerCase());
  }

  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

/**
 * Detect conflicting biomarker measurements across multiple extracted reports
 */
export function detectReportConflicts(reports: ProcessedReportInput[]): ParameterConflict[] {
  const conflicts: ParameterConflict[] = [];
  const fieldKeys = Object.keys(FIELD_LABELS) as (keyof ReportFields)[];

  for (const key of fieldKeys) {
    if (key === 'patientName' || key === 'patientId') continue;

    const occurrences: {
      sourceFile: string;
      sourceDate?: string;
      sourceFacility?: string;
      value: number | string | string[];
      unit?: string;
      sourcePage?: number;
    }[] = [];

    for (const report of reports) {
      const val = report.result.fields[key];
      if (val !== undefined) {
        // Find parameter detail for unit and page if available
        const detail = report.result.parameterDetails?.find(pd => pd.fieldKey === key);
        occurrences.push({
          sourceFile: report.fileName,
          sourceDate: report.reportDate || report.result.reportDate,
          sourceFacility: report.facilityName || report.result.facilityName,
          value: typeof val === 'boolean' ? (val ? 'yes' : 'no') : val,
          unit: detail?.unit || FIELD_LABELS[key]?.defaultUnit,
          sourcePage: detail?.sourcePage,
        });
      }
    }

    if (occurrences.length > 1) {
      // Check if all values are equal
      const firstVal = occurrences[0].value;
      const hasConflict = occurrences.some(occ => !areValuesEqual(occ.value, firstVal));

      if (hasConflict) {
        conflicts.push({
          parameter: FIELD_LABELS[key]?.label || String(key),
          fieldKey: key,
          sources: occurrences,
        });
      }
    }
  }

  return conflicts;
}

/**
 * Merge multiple extracted reports into a single unified patient assessment,
 * respecting user-selected conflict resolutions and preserving complete provenance.
 */
export function mergeExtractedReports(
  reports: ProcessedReportInput[],
  conflictResolutions?: Record<string, number>
): MergedReportsResult {
  const mergedFields: ReportFields = {};
  const allParameterDetails: ExtractedParameterDetail[] = [];
  const unmappedSet = new Set<string>();
  const summaryNotes: string[] = [];

  // 1. Detect all conflicts across reports
  const rawConflicts = detectReportConflicts(reports);
  const conflicts: ParameterConflict[] = rawConflicts.map(c => {
    const chosenIndex = conflictResolutions ? conflictResolutions[c.fieldKey] : undefined;
    if (chosenIndex !== undefined && c.sources[chosenIndex]) {
      return {
        ...c,
        resolvedValue: c.sources[chosenIndex].value,
        selectedSourceIndex: chosenIndex,
      };
    }
    return c;
  });

  const conflictKeySet = new Set(conflicts.map(c => c.fieldKey));
  let hasUnresolvedConflicts = false;

  // 2. Handle demographic fields (patientName, patientId, age, sex)
  let resolvedPatientName: string | undefined;
  let resolvedPatientId: string | undefined;
  let resolvedAge: number | undefined;
  let resolvedSex: 'male' | 'female' | undefined;

  for (const report of reports) {
    if (!resolvedPatientName && report.result.patientName) {
      resolvedPatientName = report.result.patientName;
    }
    if (!resolvedPatientId && report.result.patientId) {
      resolvedPatientId = report.result.patientId;
    }
    if (resolvedAge === undefined && report.result.fields.age !== undefined) {
      resolvedAge = report.result.fields.age;
    }
    if (!resolvedSex && report.result.fields.sex) {
      resolvedSex = report.result.fields.sex;
    }
    if (report.result.summaryNote) {
      summaryNotes.push(`[${report.fileName}] ${report.result.summaryNote}`);
    }
    if (report.result.unmappedFields) {
      report.result.unmappedFields.forEach(u => unmappedSet.add(u));
    }
  }

  if (resolvedPatientName) mergedFields.patientName = resolvedPatientName;
  if (resolvedPatientId) mergedFields.patientId = resolvedPatientId;
  // Age and sex: when reports disagree, use the value the user chose. Until one is chosen the
  // field is left out and marked unresolved, so the first report never wins silently.
  for (const key of ['age', 'sex'] as const) {
    const conflict = conflicts.find(c => c.fieldKey === key);
    if (conflict) {
      if (conflict.resolvedValue !== undefined) {
        (mergedFields as any)[key] = conflict.resolvedValue;
      } else {
        hasUnresolvedConflicts = true;
      }
    } else if (key === 'age') {
      if (resolvedAge !== undefined) mergedFields.age = resolvedAge;
    } else if (resolvedSex) {
      mergedFields.sex = resolvedSex;
    }
  }

  // 3. Process each biomarker parameter
  const fieldKeys = Object.keys(FIELD_LABELS) as (keyof ReportFields)[];

  for (const key of fieldKeys) {
    if (key === 'patientName' || key === 'patientId' || key === 'age' || key === 'sex') continue;

    const isConflicting = conflictKeySet.has(key);

    if (isConflicting) {
      const conflict = conflicts.find(c => c.fieldKey === key);
      if (conflict && conflict.resolvedValue !== undefined) {
        // User has explicitly resolved this conflict. Yes/no items (diabetes, hypertension...) are
        // listed as "yes" / "no" text but stored as true / false: the text "no" would count as true.
        const isYesNo = reports.some(r => typeof r.result.fields[key] === 'boolean');
        (mergedFields as any)[key] = isYesNo ? conflict.resolvedValue === 'yes' : conflict.resolvedValue;

        const chosenSource = conflict.sources[conflict.selectedSourceIndex ?? 0];
        allParameterDetails.push({
          parameter: conflict.parameter,
          fieldKey: key,
          value: conflict.resolvedValue,
          unit: chosenSource?.unit || FIELD_LABELS[key]?.defaultUnit,
          sourcePage: chosenSource?.sourcePage,
          sourceFile: chosenSource?.sourceFile,
          sourceDate: chosenSource?.sourceDate,
          sourceFacility: chosenSource?.sourceFacility,
          status: 'accepted',
          rawSnippet: `Resolved from ${chosenSource?.sourceFile} (value: ${conflict.resolvedValue})`,
        });
      } else {
        // Flagged for user review: do NOT guess, average, or arbitrarily overwrite
        hasUnresolvedConflicts = true;
      }
    } else {
      // Non-conflicting parameter (either present in 1 report, or identical in multiple)
      for (const report of reports) {
        const val = report.result.fields[key];
        if (val !== undefined && (mergedFields as any)[key] === undefined) {
          (mergedFields as any)[key] = val;

          const detail = report.result.parameterDetails?.find(pd => pd.fieldKey === key);
          allParameterDetails.push({
            parameter: detail?.parameter || FIELD_LABELS[key]?.label || String(key),
            fieldKey: key,
            value: typeof val === 'boolean' ? (val ? 'yes' : 'no') : val,
            unit: detail?.unit || FIELD_LABELS[key]?.defaultUnit,
            sourcePage: detail?.sourcePage,
            sourceFile: report.fileName,
            sourceDate: report.reportDate || report.result.reportDate,
            sourceFacility: report.facilityName || report.result.facilityName,
            status: detail?.status || 'accepted',
            rawSnippet: detail?.rawSnippet,
          });
        }
      }
    }
  }

  // Count unique clinical parameters successfully populated
  const totalExtractedCount = Object.keys(mergedFields).filter(
    k => k !== 'patientName' && k !== 'patientId'
  ).length;

  return {
    mergedFields,
    parameterDetails: allParameterDetails,
    conflicts,
    unmappedFields: Array.from(unmappedSet),
    totalExtractedCount,
    patientName: resolvedPatientName,
    patientId: resolvedPatientId,
    summaryNotes,
    sourceReportsCount: reports.length,
    hasUnresolvedConflicts,
    patientMismatch: detectPatientMismatch(reports),
  };
}

