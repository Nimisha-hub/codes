/**
 * Removing personal identifiers from a submitted report
 * =====================================================
 * Once a report is applied (submitted), the app keeps only its clinical values. Removed:
 * the patient's name and the report's patient ID (replaced by a random anonymous ID),
 * the original file name (often the patient's name), the browser link to the original
 * file, and notes that quote file names. Before Apply, the upload box still shows the
 * name so the person can check it is the right report (and reports from different
 * patients are not combined).
 */
import type { ParameterConflict, UploadedReport } from '../store/simStore';

const PATIENT_ID_KEY = 'arohan_patient_id';
const ANON_PREFIX = 'ANON-';

/** A random anonymous patient ID such as ANON-7K2QX9 (no link to the report's own ID). */
export function newAnonymousPatientId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return ANON_PREFIX + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/** The anonymous ID for this browser tab's patient (created when a report is submitted). */
export function currentAnonymousPatientId(): string | null {
  try {
    const id = typeof window !== 'undefined' ? window.sessionStorage.getItem(PATIENT_ID_KEY) : null;
    return id?.startsWith(ANON_PREFIX) ? id : null;
  } catch {
    return null;
  }
}

export function setAnonymousPatientId(id: string): void {
  try {
    if (typeof window !== 'undefined') window.sessionStorage.setItem(PATIENT_ID_KEY, id);
  } catch {
    // storage unavailable
  }
}

const KIND_LABEL: Record<UploadedReport['fileType'], string> = {
  pdf: 'PDF',
  image: 'image',
  text: 'text',
};

/** The report without personal identifiers; idempotent. */
export function deidentifyReport(report: UploadedReport, anonymousId: string): UploadedReport {
  if (report.fileUrl?.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(report.fileUrl);
    } catch {
      // already released
    }
  }
  const { patientName: _name, patientId: _id, ...fields } = report.extractedFields ?? {};
  void _name;
  void _id;
  return {
    ...report,
    fileName: `Uploaded ${KIND_LABEL[report.fileType] ?? ''} report`.replace(/\s+/g, ' '),
    fileUrl: '',
    patientName: undefined,
    patientId: anonymousId,
    extractedFields: report.extractedFields ? { ...fields, patientId: anonymousId } : undefined,
    parameterDetails: report.parameterDetails
      ?.filter((d) => d.fieldKey !== 'patientName' && d.fieldKey !== 'patientId')
      // the text each value was read from can hold the name or ID ("Mrs. X is a known case of
      // hypertension"): it is only needed in the upload box before Apply, so it goes too
      .map((d) => ({ ...d, sourceFile: d.sourceFile ? 'Uploaded report' : undefined, rawSnippet: undefined })),
    summaryNote: undefined,
  };
}

/** Discrepancies between submitted reports, with file names replaced by "Report 1", "Report 2"... */
export function deidentifyConflicts(conflicts: ParameterConflict[]): ParameterConflict[] {
  const names = new Map<string, string>();
  const label = (file: string) => {
    if (!names.has(file)) names.set(file, `Report ${names.size + 1}`);
    return names.get(file)!;
  };
  return conflicts.map((c) => ({
    ...c,
    sources: c.sources.map((src) => ({ ...src, sourceFile: label(src.sourceFile) })),
  }));
}
