// Report validation and extraction fixes: Nimisha (Dec 2026)
/**
 * Clinical Extractor Engine
 * =========================
 * Robust, deterministic extraction of laboratory, imaging, and vital clinical
 * biomarkers from electronic medical records, laboratory PDFs, and scan images.
 *
 * Designed to strictly adhere to:
 * 1. Safe extraction (no hallucinated values; values must be present in report text).
 * 2. Distinction between patient result and reference ranges/limits.
 * 3. Deterministic unit normalization (SI <-> conventional where medically standardized).
 * 4. Dual-layer PDF ingestion (PDF text streams + Canvas/OCR for scanned pages across all pages).
 * 5. Full traceability of extracted values to original units and source page numbers.
 */

import { findIschaemia, ISCHAEMIA_LABEL } from './ischaemiaFindings.ts';
import * as pdfjsLib from 'pdfjs-dist';
import Tesseract from 'tesseract.js';
import type { ReportFields, PlaqueType, StenosisSeverity, ExtractedParameterDetail } from '../store/simStore';

// Initialize PDF.js worker using standard URL resolution
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
  } catch {
    // fallback to default
  }
}

export type { ExtractedParameterDetail };

export interface ExtractedReportResult {
  fields: ReportFields;
  extractedCount: number;
  rawText: string;
  patientName?: string;
  patientId?: string;
  reportDate?: string;
  facilityName?: string;
  summaryNote?: string;
  parameterDetails?: ExtractedParameterDetail[];
  unmappedFields?: string[];
  pagesProcessed?: number;
  /** photos / scans: values left out because the image made them unreliable, said in words */
  qualityWarning?: string;
}

/**
 * Common clinical tests that may appear in clinical laboratory panels
 * but are not part of the platform's cardiovascular risk model.
 * These are identified and reported as unmapped rather than erroneously assigned.
 */
export const COMMON_UNSUPPORTED_TESTS: { name: string; pattern: RegExp }[] = [
  { name: 'Serum Creatinine', pattern: /\b(?:Serum\s+)?Creatinine\b/i },
  { name: 'Blood Urea Nitrogen (BUN)', pattern: /\b(?:Blood\s+Urea\s+Nitrogen|BUN)\b/i },
  { name: 'Serum Urea', pattern: /\b(?:Serum\s+)?Urea\b/i },
  { name: 'Serum Potassium', pattern: /\b(?:Serum\s+)?Potassium\b|\bK\+\b/i },
  { name: 'Serum Sodium', pattern: /\b(?:Serum\s+)?Sodium\b(?!\s+(?:fluoride|nitro))|\bNa\+\b/i },
  { name: 'Serum Chloride', pattern: /\b(?:Serum\s+)?Chloride\b|\bCl-\b/i },
  { name: 'Serum Calcium', pattern: /(?<!Coronary\s+(?:Artery\s+)?)\b(?:Serum\s+)?Calcium\b(?!\s+(?:Scor|CAC|Agatston|\())/i },
  { name: 'Hemoglobin (CBC)', pattern: /(?<!Glycated\s+|Glycosylated\s+)\b(?:Total\s+)?Hemoglobin\b(?!\s*A1c|\s+variants?)/i },
  { name: 'Platelet Count', pattern: /\b(?:Platelet\s+Count|Platelets)\b/i },
  { name: 'White Blood Cell Count (WBC)', pattern: /\b(?:White\s+Blood\s+Cell|WBC(?:\s+Count)?|Leukocyte\s+Count)\b/i },
  { name: 'Red Blood Cell Count (RBC)', pattern: /\b(?:Red\s+Blood\s+Cell|RBC(?:\s+Count)?(?!\s+antigen)|Erythrocyte\s+Count)\b/i },
  { name: 'Estimated GFR (eGFR)', pattern: /\b(?:Estimated\s+GFR|eGFR|GFR)\b/i },
  { name: 'Total Bilirubin', pattern: /(?<!Urine\s+)(?<!Total\s+)\b(?:Total\s+)?Bilirubin\b/i },
  { name: 'ALT / SGPT', pattern: /\b(?:ALT|SGPT|Alanine\s+Aminotransferase)\b/i },
  { name: 'AST / SGOT', pattern: /\b(?:AST|SGOT|Aspartate\s+Aminotransferase)\b/i },
  { name: 'Alkaline Phosphatase (ALP)', pattern: /\b(?:Alkaline\s+Phosphatase|ALP)\b/i },
  { name: 'Total Protein', pattern: /\bTotal\s+Protein\b/i },
  { name: 'Serum Albumin', pattern: /\b(?:Serum\s+)?Albumin\b(?!\s*\/)/i },
  { name: 'Troponin (cTnI / cTnT)', pattern: /\b(?:Cardiac\s+)?Troponin(?:\s*[-–]?\s*[IT])?\b/i },
  { name: 'Thyroid Stimulating Hormone (TSH)', pattern: /\b(?:TSH|Thyroid\s+Stimulating\s+Hormone)\b/i },
  { name: 'Serum Uric Acid', pattern: /\b(?:Serum\s+)?Uric\s+Acid\b/i },
  { name: 'Vitamin D (25-OH)', pattern: /\b(?:Vitamin\s+D|25-OH\s+Vitamin\s+D)\b/i },
  { name: 'Vitamin B12', pattern: /\b(?:Vitamin\s+B12|Cobalamin)\b/i },
  { name: 'Prostate-Specific Antigen (PSA)', pattern: /\bPSA\b|\bProstate[- ]Specific\s+Antigen\b/i },
  { name: 'Urine Albumin / Creatinine Ratio (UACR)', pattern: /\b(?:UACR|Microalbumin)\b/i },
  // heart test findings listed as not used, unless they show reduced blood flow (ischaemiaFindings)
  { name: 'Ejection Fraction (LVEF)', pattern: /\b(?:LV)?EF\b|\bEjection\s+Fraction\b/i },
  { name: 'Wall Motion', pattern: /\bwall\s+motion\b|\bRWMA\b|\b(?:hypo|a|dys)kinesi/i },
  { name: 'Scar / Late Gadolinium Enhancement', pattern: /\blate\s+gadolinium\b|\bLGE\b/i },
  { name: 'Stress Perfusion', pattern: /\bperfusion\b/i },
  { name: 'Stress Test (TMT) Result', pattern: /\b(?:TMT|treadmill|stress\s+test|Bruce\s+protocol)\b/i },
  { name: 'ECG ST / T / Q-wave Changes', pattern: /\bST\s+(?:depression|elevation|segment|changes?)\b|\bT[-\s]?wave\s+inversion|\bT\s+inversion|\bQ\s+waves?\b/i },
  { name: 'Carotid Artery Findings', pattern: /\bcarotid\b|\bCIMT\b/i },
  { name: 'Heart Valve Findings', pattern: /\b(?:[Aa]ortic|[Mm]itral|[Tt]ricuspid|[Pp]ulmonary|AORTIC|MITRAL)\s+(?:[Vv]alve|[Ss]tenosis|[Rr]egurgitation|VALVE)\b|\b(?:[Mm]ild|[Mm]oderate|[Ss]evere|[Tt]race)\s+(?:MR|AR|TR)\b/ },
];

/**
 * Standardize and clean unit string extracted from report or OCR text
 */
export function cleanUnitString(rawUnit?: string): string | undefined {
  if (!rawUnit) return undefined;
  const u = rawUnit.trim();
  if (/^mg\s*[\/|.]?\s*d[l1i]|^mgd|^mg[i1l]a[l1]|^mg[i1l]d[l1]|^mgldl|^mglal/i.test(u)) return 'mg/dL';
  if (/^mmol\s*[\/|.]?\s*[l1|]/i.test(u)) return 'mmol/L';
  if (/^g\s*[\/|.]?\s*[ld]/i.test(u)) return 'g/L';
  if (/^mg\s*[\/|.]?\s*[l1]/i.test(u)) return 'mg/L';
  if (/%/i.test(u)) return '%';
  if (/mm\s*hg/i.test(u)) return 'mmHg';
  if (/bpm|beats/i.test(u)) return 'bpm';
  if (/kg\s*[\/|.]?\s*m/i.test(u)) return 'kg/m²';
  if (/hu/i.test(u)) return 'HU';
  if (/au|agatston/i.test(u)) return 'AU';
  return u.split(/\s+/)[0];
}

/**
 * Clean OCR text by fixing common typographical, character artifacts, and unit misreads.
 * Properly handles thousands separators (e.g. 1,200 -> 1200) vs decimal commas (e.g. 5,6 -> 5.6).
 */
export function cleanOcrText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[–—]/g, '-')
    .replace(/[“”"']/g, '"')
    // Remove stray quote/degree characters immediately after numbers (e.g. 156.00" -> 156.00, 84° -> 84)
    .replace(/(\d+)\s*[°*^'"]\s*/g, '$1 ')
    // Normalize OCR misreads of conventional laboratory units
    .replace(/\b(?:mg\/dl|mg\/d[l1i]|mg[i1l]a[l1]|mg[i1l]d[l1]|mgldl|mglal)\b/gi, 'mg/dL')
    .replace(/\b(?:mmol\/[l|1]|mmo\/l)\b/gi, 'mmol/L')
    // Remove thousands separators e.g. 1,200 -> 1200 or 250,000 -> 250000
    .replace(/(\d{1,3}),(\d{3})\b/g, '$1$2')
    // Convert decimal comma e.g. 5,6 -> 5.6 or 28,6 -> 28.6
    .replace(/(\d+)\s*,\s*(\d{1,2})\b/g, '$1.$2');
}

/**
 * Remove reference range columns, historical comparisons, flags, and trailing noise
 * from a line to strictly isolate the current patient result.
 */
export function cleanLineForPatientResult(line: string): string {
  let resultPart = line;

  // 1. Strip bracketed or parenthesized ranges, reference intervals, or historical markers
  // e.g. (< 200), [120 - 200 mg/dL], (4.0 - 5.6%), (Ref: < 200), [Normal: 120-200], (Prior: 210 mg/dL)
  // Ensure we do NOT strip clinical parameter abbreviations such as (Fasting Blood Sugar / FBS) or (PPBS) or (Direct)
  resultPart = resultPart.replace(/\((?!\s*(?:fasting|ppbs|fbs|direct|calculated|cbc|esr|agatston|fai|cac|hdl|ldl|vldl)\b)[^)]*(?:ref|range|interval|norm|desir|optim|stand|limit|prior|prev|hist|base|<|>|≤|≥)[^)]*\)/gi, ' ');
  resultPart = resultPart.replace(/\[(?!\s*(?:fasting|ppbs|fbs|direct|calculated|cbc|esr|agatston|fai|cac|hdl|ldl|vldl)\b)[^\]]*(?:ref|range|interval|norm|desir|optim|stand|limit|prior|prev|hist|base|<|>|≤|≥)[^\]]*\]/gi, ' ');
  // Also strip plain numeric ranges in parentheses/brackets e.g. (120 - 200) or (4.0 - 5.6%)
  resultPart = resultPart.replace(/\(\s*\d+(?:\.\d+)?\s*(?:-|to)\s*\d+(?:\.\d+)?\s*[a-zA-Z%µ/²³^]*\s*\)/gi, ' ');
  resultPart = resultPart.replace(/\[\s*\d+(?:\.\d+)?\s*(?:-|to)\s*\d+(?:\.\d+)?\s*[a-zA-Z%µ/²³^]*\s*\]/gi, ' ');

  // 2. Strip explicit historical / previous measurement phrases (inline or prefixed)
  resultPart = resultPart.replace(/\b(?:previous|prior|historical|prev|past|baseline)(?:\s*(?:value|result|reading))?[\s.:=]+[<>]?\s*\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*[a-zA-Z%µ/²³^]*/gi, ' ');

  // 3. Strip common reference interval headers or indicators
  const refKeywords = [
    /\b(?:biological\s*ref(?:erence)?\s*(?:interval|range|values?|limits?)?|reference\s*(?:interval|range|values?|limits?)?|ref\.?\s*(?:range|interval|values?|limits?)?|normal\s*(?:range|values?|interval)?|norm\.?\s*(?:range)?|desirable|optimal|interval|std\s*range|standard\s*range|cut-?off|limits?|expected\s*(?:range|values?)?|target\s*(?:range|values?)?)\b/i,
  ];

  for (const kw of refKeywords) {
    const idx = resultPart.search(kw);
    if (idx !== -1) {
      const rest = resultPart.slice(idx);
      const afterResultMatch = rest.match(/(?:patient\s*result|result|value|observed|reading)[\s.:=]+(\d+(?:\.\d+)?)/i);
      if (afterResultMatch) {
        resultPart = resultPart.slice(0, idx) + ' ' + rest.replace(kw, '').replace(/[<>]?\s*\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*[a-zA-Z%µ/²³^]*/i, ' ');
      } else {
        resultPart = resultPart.slice(0, idx);
      }
    }
  }

  // 4. Strip reference thresholds preceded by comparison operators (e.g. < 200, <= 150)
  resultPart = resultPart.replace(/[<>≤≥]\s*\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?/g, ' ');

  // 5. Strip unparenthesized reference ranges (e.g. "120 - 200 mg/dL", "60 - 100 bpm", "74-109", "70-140")
  resultPart = resultPart.replace(/\b\d+(?:\.\d+)?\s*(?:-|to)\s*\d+(?:\.\d+)?\s*[a-zA-Z%µ/²³^]*\b/gi, ' ');

  return resultPart;
}

interface ExtractedMetricMatch {
  value: number;
  unit?: string;
  rawSnippet?: string;
}

/**
 * A lab value as printed. OCR often drops the decimal point; a value written with a
 * leading zero ("03", "05") can only be a decimal (0.3, 0.5), never an integer.
 */
function parseLabNumber(token: string): number {
  return /^0\d+$/.test(token) ? parseFloat(`0.${token.slice(1)}`) : parseFloat(token);
}

function matchValueAfterEntity(
  cleanedText: string,
  entityRegex: RegExp,
  min: number,
  max: number,
  unitConverter?: (val: number, unitStr?: string) => number
): ExtractedMetricMatch | undefined {
  const entityMatch = entityRegex.exec(cleanedText);
  if (!entityMatch) return undefined;

  const after = cleanedText.slice(entityMatch.index + entityMatch[0].length);
  // Match the first number, ignoring non-numeric characters (up to 60 chars)
  const numMatch = after.match(/^[^\d<>]{0,60}?([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Z%µ²³^/]+(?:\s*[a-zA-Z%µ²³^/]+)*)?/i);
  if (numMatch) {
    let val = parseLabNumber(numMatch[1]);
    const unitStr = numMatch[2] ? numMatch[2].trim() : undefined;
    if (!isNaN(val)) {
      if (unitConverter) {
        val = unitConverter(val, unitStr);
      }
      if (val >= min && val <= max) {
        return {
          value: Math.round(val * 100) / 100,
          unit: cleanUnitString(unitStr),
          rawSnippet: entityMatch[0] + ' ' + numMatch[0].trim(),
        };
      }
    }
  }
  return undefined;
}

/**
 * Extract numeric value from candidate text matching entity pattern.
 * Supports multiline table rows and columns.
 */
function extractNumericMetric(
  text: string,
  entityRegex: RegExp,
  min: number,
  max: number,
  unitConverter?: (val: number, unitStr?: string) => number
): ExtractedMetricMatch | undefined {
  const lines = text.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!entityRegex.test(line)) continue;

    // Check on current line
    const cleaned = cleanLineForPatientResult(line);
    const match = matchValueAfterEntity(cleaned, entityRegex, min, max, unitConverter);
    if (match !== undefined) return match;

    // Check combining current line with subsequent 1-2 lines (handles multiline table cells)
    for (let j = 1; j <= 2 && i + j < lines.length; j++) {
      const nextLine = lines[i + j].trim();
      // Don't cross into another test item header
      if (/^(?:Total\s+Cholesterol|HDL|LDL|VLDL|Triglycerides|Apolipoprotein|Blood\s+Pressure|Heart\s+Rate|HbA[1lI]c|Glucose|Fast|Calcium|CAC|FAI|IMAGING|VITAL|High-Sensitivity)/i.test(nextLine)) {
        break;
      }
      const combined = cleanLineForPatientResult(lines.slice(i, i + j + 1).join(' '));
      const nextMatch = matchValueAfterEntity(combined, entityRegex, min, max, unitConverter);
      if (nextMatch !== undefined) return nextMatch;
    }
  }

  // Fallback for wrapped text blobs without multiline cross-contamination
  const match = entityRegex.exec(text);
  if (match) {
    const snippet = text.slice(match.index + match[0].length, match.index + match[0].length + 50);
    const firstLine = snippet.split('\n')[0];
    const cleaned = cleanLineForPatientResult(firstLine);
    const numMatch = cleaned.match(/^[^\d<>]{0,25}?([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Z%µ/²^3]+)?/i);
    if (numMatch) {
      let val = parseLabNumber(numMatch[1]);
      const unitStr = numMatch[2];
      if (!isNaN(val)) {
        if (unitConverter) val = unitConverter(val, unitStr);
        if (val >= min && val <= max) {
          return {
            value: Math.round(val * 100) / 100,
            unit: cleanUnitString(unitStr),
            rawSnippet: match[0] + ' ' + numMatch[0].trim(),
          };
        }
      }
    }
  }

  return undefined;
}

const RELATIVE = /\b(?:family|father|mother|brother|sister|parents?|siblings?|maternal|paternal|f\/h)\b/i;
/** Words that start a statement about the patient again: "Father had MI, known hypertensive". */
const PATIENT_AGAIN = /^\s*(?:and\s+|but\s+)?(?:k\/c\/[o0]|known\b|h\/o\b|history\s+of\b|(?:the\s+)?(?:patient|pt)\b(?!['’]s)|self\b|personal\b)/i;

/**
 * The sentence with what it says about relatives replaced by "|", at the same length:
 * "Known hypertensive, father had heart attack" -> "Known hypertensive, |||||||||||||||||||||||".
 * A relative's blood pressure or diabetes is then never read as the patient's, and the patient's
 * own history in the same sentence is still read.
 */
function withoutRelatives(sentence: string): string {
  if (!RELATIVE.test(sentence)) return sentence;
  const parts = sentence.split(/([,;&+])/); // odd positions hold the list marks
  const blank = (t: string) => t.replace(/[^,;&+]/g, '|');
  let relative = false; // inside a list about a relative: "Family history of diabetes, hypertension"
  let bare = false; // only the relative was named so far: "Father, known hypertensive, died of MI"
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i];
    const at = part.search(RELATIVE);
    if (at < 0) {
      if (relative && !bare && PATIENT_AGAIN.test(part)) relative = false;
      if (relative) parts[i] = blank(part);
      bare = false;
      continue;
    }
    const before = part.slice(0, at);
    const after = part.slice(at).replace(RELATIVE, '');
    // the relative comes after the condition: "h/o diabetes in father", "diabetic mother", "DM (father)"
    const belongs = /(?:\b(?:in|of|by|her|his|both|patient['’]s|pt['’]s|diabetic|hypertensive)|[-:(])\s*$/i.test(before) || !/[a-z]{2}/i.test(after.replace(/history|side/gi, ''));
    if (belongs && /\w/.test(before.replace(/\b(?:no|strong|positive|significant|the|her|his)\b/gi, ''))) {
      parts[i] = blank(part);
      // "h/o diabetes, hypertension in father": the start of that list is about him too
      if (!/^\s*(?:k\/c|known|h\/o|history\s+of)/i.test(part))
        for (let j = i - 2; j >= 0 && !/\b(?:k\/c|known)/i.test(parts[j]); j -= 2) {
          const start = /\b(?:h\/o|history\s+of)\b/i.test(parts[j]);
          if (start) for (let k = j; k < i; k += 2) parts[k] = blank(parts[k]);
          if (start) break;
        }
      relative = false;
      continue;
    }
    // a "no" or "with" just before belongs to the relative: "no family history", "with father had MI"
    const own = before.replace(/(?:\b(?:no|nil|denies|any|strong|positive|significant|with|and|but|whose|his|her|the)\s+)+$/i, '');
    parts[i] = own + blank(part.slice(own.length));
    relative = true;
    bare = !/[a-z]{2}/i.test(after);
  }
  return parts.join('');
}

/**
 * Deterministic extraction of all supported clinical parameters from raw text.
 * When pageNumber is provided, records source page metadata for full traceability.
 */
export function parseClinicalText(rawText: string, pageNumber?: number): ExtractedReportResult {
  // Ages printed in years, months and days ("40 Y 7 M 3 D/F") are cut to the years ("40 Y /F"):
  // otherwise the M for months is read as Male and a female patient is shown as male.
  const text = cleanOcrText(rawText).replace(
    /\b(\d{1,3})\s*Y(?:(?:ea)?rs?)?\.?[ ,]*\d{1,2}\s*M(?:onths?|ths?)?\b\.?(?:[ ,]*\d{1,2}\s*D(?:ays?)?\b\.?)?/gi,
    '$1 Y '
  )
  // A long test name can wrap, leaving the sample type on its own line between the name and its
  // value ("LDL CHOLESTEROL - (DIRECT LDL) ," / "SERUM" / "122.00 mg/dL"): join them again.
  .replace(/,[ \t]*\n\s*((?:SERUM|(?:NAF\s+)?PLASMA|WHOLE\s+BLOOD)(?:\s+EDTA)?)[ \t]*\n\s*(?=\d)/gi, ', $1 ');
  const fields: ReportFields = {};
  const parameterDetails: ExtractedParameterDetail[] = [];
  let count = 0;

  // 1. Patient Demographics & Identifiers
  // Patient Name
  // Titles (Mr/Mrs/Ms/Miss/Dr/Smt/Shri/Kumari...) are dropped from the name; see the sex fallback below.
  const nameMatch =
    text.match(/(?:Patient\s*(?:\/\s*Customer\s*)?Name|Patient\s*Full\s*Name|Full\s*Name|Pt\s*Name|Name\s*of\s*Patient)[\s.:|-]+(?:(?:Mrs|Mr|Ms|Miss|Dr|Smt|Shri|Sri|Kum|Kumari|Master)(?:[.:,]\s*|\s+))?([A-Za-z\s.]{3,35})/i) ||
    text.match(/(?:^|\n)\s*Name[\s.:|-]+(?:(?:Mrs|Mr|Ms|Miss|Dr|Smt|Shri|Sri|Kum|Kumari|Master)(?:[.:,]\s*|\s+))?([A-Za-z\s.]{3,35})/i) ||
    text.match(/(?:^|\n)\s*Patient\s*[:|]\s*(?:(?:Mrs|Mr|Ms|Miss|Dr|Smt|Shri|Sri|Kum|Kumari|Master)(?:[.:,]\s*|\s+))?([A-Za-z\s.]{3,35})/i);
  if (nameMatch) {
    // A name ends at a line break, a tab, or the next column: a gap wider than the gap between
    // its words. Text PDFs often put two spaces between every word ("Meera  Nair  Age/Sex"),
    // so a double space alone is not a column break.
    let rawName = nameMatch[1].split(/[\t\n]/)[0].trim();
    const gaps = rawName.match(/ +/g)?.map((g) => g.length) ?? [];
    const wordGap = gaps.length ? Math.min(...gaps) : 1;
    if (gaps.some((g) => g > wordGap)) rawName = rawName.split(new RegExp(` {${wordGap + 1},}`))[0];
    rawName = rawName
      // stop at the next label; "/" too, since OCR joins columns with one space ("Deepa S Age/Sex : 39")
      .replace(/(?:Patient\s*ID|\bPID\b|\bUHID\b|\bAge|\bGender|\bSex|\bCollected|\bReceived|\bDate|\bRef|\bDOB|\bPhone|\bDr)(?:[\s.:|/-].*|$)/i, '')
      .replace(/\s+/g, ' ')
      .replace(/[\s.,:;-]+$/, '')
      .trim();
    if (
      rawName.length >= 2 &&
      !/^(?:No|UFID|UTD|ID|Sample|Test|Hospital|Clinical|Normal|Result|Doctor|Billed|Case|Profile|Investigation)/i.test(rawName)
    ) {
      fields.patientName = rawName;
    }
  }

  // Patient ID (enforce word boundary \bPID\b so LIPID is never confused with PID)
  const idMatch =
    text.match(/(?:Patient\s*No\.?\s*[/\\|]?\s*U[FH]ID|Patient\s*ID|\bPID\b|\bUHID\b(?:\s*\/\s*MR\s*No\.?)?|MRN|Patient\s*#|Reg(?:\.|istration)?\s*(?:No\.?|ID\b)|Case\s*No\.?)[\s.:|=/]+([A-Za-z0-9](?:[A-Za-z0-9_/-]|\.(?=[A-Za-z0-9])){3,34})/i);
  if (idMatch) {
    const rawId = idMatch[1].trim();
    // A prescription prints the doctor's own registration number ("Dr. ..., MBBS / Reg. No: KMC 12345").
    // It is not the patient's ID: skip a "Reg No" on, or up to two lines below, a doctor's line.
    const isRegNo = /^Reg/i.test(idMatch[0]);
    const nearby = text.slice(0, idMatch.index! + idMatch[0].length).split('\n').slice(-3).join('\n');
    const isDoctorReg = isRegNo && (/\b(?:MBBS|DNB|M\.?D|M\.?S|BAMS|BHMS|BDS)\b|\bDr\b/i.test(nearby) || /^(?:KMC|MCI|NMC|TNMC|MMC|DMC|APMC|TSMC)/i.test(rawId));
    if (!isDoctorReg && !/^(?:UTD|UFID|PROFILE|NORMAL|RESULT)$/i.test(rawId)) {
      fields.patientId = rawId;
    }
  }

  // Age: the first "Age" label whose value is a patient's age. Skipped:
  //   - a date of birth in the same field: "DOB/Age : 01-05-1987 / 39 Y" reads 39, not 1
  //   - reference ranges by age: "Age 1 - 9 Years : 145 - 420" (ALP, haemoglobin, lipids)
  //   - a label with no number after it ("Age/Sex : F/39" is read by the combined label below)
  // The label may carry its unit: "Age (Yrs) : 39", "Age(Y)/Sex : 39/F", "Age in years : 39".
  // (?!\d) rather than \b so "Age: 52Y/F" reads 52.
  const AGE_LABEL =
    /(?:^|[\s/\\|(,;]|\b)(?:Patient\s*)?Age(?:\s*\(\s*(?:Y|Yr|Yrs|Years?)\s*\)|\s+in\s+(?:years|yrs))?(?:\s*[/\\|]\s*(?:Gender|Sex)(?:\s*\(\s*[A-Za-z]{1,3}\s*\))?)?[\s.:|+=-]+/gi;
  for (const label of text.matchAll(AGE_LABEL)) {
    let value = text.slice(label.index! + label[0].length, label.index! + label[0].length + 40);
    // a date of birth first: read the age after it, if any
    const dob = value.match(/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\s*[/\\|,(-]?\s*/);
    if (dob) value = value.slice(dob[0].length);
    const num = value.match(/^(\d{1,3})(?!\d)/);
    if (!num) continue;
    // a baby's age in months, weeks or days ("8 Months") is not 8 years
    if (/^\d{1,3}\s*(?:months?|mths?|weeks?|wks?|days?)\b/i.test(value)) continue;
    // a range ("1 - 9", "1 Yr to 10 Yrs") is a reference interval, not this patient's age
    if (/^\d{1,3}\s*(?:Y|Yr|Yrs|Years?)?\.?\s*(?:-|–|to)\s*\d/i.test(value)) continue;
    const age = parseInt(num[1], 10);
    if (age >= 1 && age <= 120) {
      fields.age = age;
      break;
    }
  }

  // Age in brackets after the name: "MR RAJESH KUMAR (52Y/M)"
  if (fields.age === undefined) {
    const bracket = text.match(/\((\d{1,3})\s*(?:Y|Yr|Yrs|Years)\s*[/\\]\s*(?:Male|Female|M|F)\s*\)/i);
    if (bracket) {
      const age = parseInt(bracket[1], 10);
      if (age >= 1 && age <= 120) fields.age = age;
    }
  }

  // Age and sex printed right after the name: "Name: Mrs Asha Rao 55 years Female"
  if (fields.age === undefined) {
    const besideName = text.match(/(?:^|\n)[ \t]*(?:Patient|Pt\.?|Name)\b[^\n\d]{0,60}?\b(\d{1,3})\s*(?:Years?|Yrs?|Y)\b\.?(?:\s*old)?\s*[/\\|,-]?\s*(?:Male|Female|M|F)\b/i);
    const age = besideName ? parseInt(besideName[1], 10) : NaN;
    if (age >= 1 && age <= 120) fields.age = age;
  }

  // Gender / Sex. Checked in order; the first that finds one wins:
  //   1. its own label:         "Sex : Female", "Gender: F"
  //   2. a combined label:      "Age/Sex : 52 Yrs/F", "Age / Gender : 34 Y / Female", "Sex/Age : F/52"
  //   3. age then sex:          "Age: 52Y/F", "52 Y / Female"
  //   4. the name's title:      Mrs/Ms/Miss/Smt/Kumari -> female, Mr/Shri/Sri/Master -> male
  // If none matches, the field stays unset and the patient profile keeps its current sex.
  const toSex = (token: string): 'male' | 'female' => (token.toLowerCase().startsWith('f') ? 'female' : 'male');
  const SEX_TOKEN = /(?:^|[\s/\\|,(-])(Male|Female|M|F)(?=$|[\s/\\|,).-])/i;

  const sexMatch = text.match(/(?:^|\n|\s|\b)(?:Gender|Sex)[\s.:|-]+(Male|Female|\bM\b|\bF\b)/i);
  if (sexMatch) {
    fields.sex = toSex(sexMatch[1]);
  }

  if (!fields.sex || fields.age === undefined) {
    const combined = text.match(/\b(?:Age\s*[/\\|&,]\s*(?:Sex|Gender)|(?:Sex|Gender)\s*[/\\|&,]\s*Age)\b[\s.:|-]*([^\n]{1,40})/i);
    if (combined) {
      // stop at the next column ("   Ref. By: ...") so a later "Dr M. Rao" can't be read as the sex
      const value = combined[1].split(/\s{2,}|\t|\s[A-Za-z][A-Za-z. ]{0,20}:/)[0];
      const sx = value.match(SEX_TOKEN);
      if (sx && !fields.sex) fields.sex = toSex(sx[1]);
      const ag = value.match(/\b(\d{1,3})\s*(?:Y|Yr|Yrs|Years)?\b/i);
      if (ag && fields.age === undefined) {
        const age = parseInt(ag[1], 10);
        if (age >= 1 && age <= 120) fields.age = age;
      }
    }
  }

  if (!fields.sex) {
    const ageThenSex =
      text.match(/(?:Age|Demographics)[\s.:|-]+\d{1,3}\s*(?:Y|Yrs|Years)?\s*[/\\|]\s*(Male|Female|\bM\b|\bF\b)/i) ||
      text.match(/\b\d{1,3}\s*(?:Y|Yr|Yrs|Years)\.?\s*[/\\|]\s*(Male|Female|M|F)\b/i);
    if (ageThenSex) fields.sex = toSex(ageThenSex[1]);
  }

  if (!fields.sex) {
    const title = text.match(/(?:Patient\s*Name|Pt\s*Name|Name\s*of\s*Patient|(?:^|\n)\s*Name|(?:^|\n)\s*Patient)[\s.:|-]+(Mrs|Ms|Miss|Smt|Kumari|Kum|Mr|Shri|Sri|Master)\b\.?/i);
    if (title) fields.sex = /^(?:mrs|ms|miss|smt|kum)/i.test(title[1]) ? 'female' : 'male';
  }

  // Age and sex with no label, as prescriptions print them next to the name: "45/F", "45 yrs F",
  // "45 Y / Female", "F/45". One match must give both, and the age must be 1-120, so a dose
  // ("1/2") or a blood pressure ("130/84") can't match. Only on prescriptions (a doctor's
  // qualifications or "Rx" on the page): elsewhere an unlabelled number is not trusted.
  const looksLikePrescription = /\b(?:MBBS|DNB|BAMS|BHMS|Rx)\b/i.test(text);
  if (looksLikePrescription && (!fields.sex || fields.age === undefined)) {
    const ageFirst = text.match(/(?:^|[\s,(])(\d{1,3})\s*(?:(?:Years?|Yrs?|Y)\b\.?(?:\s*old)?\s*[/\\|,-]?|[/\\|])\s*(Male|Female|M|F)(?=$|[\s,.)])/im);
    const sexFirst = ageFirst ? null : text.match(/(?:^|[\s,(])(Male|Female|M|F)\s*[/\\|]\s*(\d{1,3})(?=$|[\s,.)]|Y)/im);
    const ageText = ageFirst?.[1] ?? sexFirst?.[2];
    const sexText = ageFirst?.[2] ?? sexFirst?.[1];
    const age = ageText ? parseInt(ageText, 10) : NaN;
    if (sexText && age >= 1 && age <= 120) {
      if (fields.age === undefined) fields.age = age;
      if (!fields.sex) fields.sex = toSex(sexText);
    }
  }

  // Report Date extraction
  let reportDate: string | undefined;
  const dateMatch =
    text.match(/(?:Report\s*Date|Collection\s*Date|Sample\s*Date|Test\s*Date|Date\s*of\s*Collection|Date\s*of\s*Report|Date|Collected(?:\s*On)?|Reported(?:\s*On)?)[\s.:|-]+(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[-\s/]+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-\s/]+\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})/i);
  if (dateMatch) {
    reportDate = dateMatch[1].trim();
  }

  // Facility / Laboratory extraction
  let facilityName: string | undefined;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.length < 3) continue;
    // a doctor's qualifications ("MBBS, DNB, PGD (Clinical Endocrinology)") are not a facility
    if (/\b(?:MBBS|DNB|PGD|BAMS|BHMS|BDS)\b/i.test(trimmed)) continue;
    // nor are staff titles and test headings ("LAB TECHNICIAN", "KFT-RENAL PROFILE( clinic )")
    if (/\btechnicians?\b|\bprofile\b|\binvestigation\s+performed\b|\bspecimen\b/i.test(trimmed)) continue;

    const prefixMatch = trimmed.match(/^(?:Laboratory|Lab|Hospital|Diagnostic\s*Centre?|Diagnostics|Clinic|Medical\s*Center)[\s.:|-]+([A-Za-z0-9\s&,.-]{3,40})/i);
    if (prefixMatch) {
      const candidate = prefixMatch[1].trim();
      if (!/^(?:Report|Result|Test|Sample|Patient|Investigation|Department)/i.test(candidate)) {
        facilityName = candidate;
        break;
      }
    }

    if (/(?:Hospitals?|Diagnostics?|Laborator(?:y|ies)|PathLabs?|Healthcare|Clinics?\b|Medical\s*Center)/i.test(trimmed)) {
      if (!/^(?:Report|Patient|Doctor|Normal|Result|Test|Sample|Clinical|Biological|Reference)/i.test(trimmed)) {
        if (!/^(?:Laboratory|Lab|Hospital|Diagnostic)\s*(?:Report|Summary|Investigation|Results?)$/i.test(trimmed)) {
          facilityName = trimmed.replace(/^.*\bperformed\s+at\s+/i, '').replace(/[\s.:|-]+$/, '');
          break;
        }
      }
    }
  }

  // 2. Blood Pressure (Systolic & Diastolic)
  let bpFound = false;
  const lines = text.split('\n');
  for (const line of lines) {
    if (!/(?:Blood\s+Pressure|\bB\.?P\.?\b|\bNIBP\b)/i.test(line)) continue;
    // a stress test's peak / max BP is not the resting blood pressure
    if (/(?:Peak|Max(?:imum|\.)?|Exercise|Recovery)\s+(?:Blood\s+Pressure|\bB\.?P\b)/i.test(line) && !/Rest(?:ing)?\s+(?:Blood\s+Pressure|\bB\.?P\b)/i.test(line)) continue;
    const cleanedLine = cleanLineForPatientResult(line);
    const bpLineMatch = cleanedLine.match(/(?:Blood\s+Pressure|\bB\.?P\.?\b|\bNIBP\b)[^\d/]{0,40}?(\d{2,3})\s*[/\\-]\s*(\d{2,3})/i);
    if (bpLineMatch) {
      const sys = parseFloat(bpLineMatch[1]);
      const dia = parseFloat(bpLineMatch[2]);
      if (sys >= 60 && sys <= 260) {
        fields.systolic = Math.round(sys);
        count++;
      }
      if (dia >= 30 && dia <= 160) {
        fields.diastolic = Math.round(dia);
        count++;
      }
      parameterDetails.push({
        parameter: 'Blood Pressure',
        fieldKey: 'systolic',
        value: `${Math.round(sys)}/${Math.round(dia)}`,
        unit: 'mmHg',
        sourcePage: pageNumber,
        status: sys >= 90 && sys <= 180 && dia >= 60 && dia <= 110 ? 'accepted' : 'review',
        rawSnippet: bpLineMatch[0],
      });
      bpFound = true;
      break;
    }
  }

  if (!bpFound) {
    const sys = extractNumericMetric(text, /(?:(?<!end[\s-]?)Systolic(?!\s+(?:dys|func|murmur|anterior|vol|dimen|diam))(?:\s+Blood)?(?:\s+Pressure)?|\bSBP\b)/i, 60, 260);
    if (sys !== undefined) {
      fields.systolic = Math.round(sys.value);
      count++;
      parameterDetails.push({
        parameter: 'Systolic Blood Pressure',
        fieldKey: 'systolic',
        value: Math.round(sys.value),
        unit: 'mmHg',
        sourcePage: pageNumber,
        status: sys.value >= 90 && sys.value <= 180 ? 'accepted' : 'review',
        rawSnippet: sys.rawSnippet,
      });
    }
    const dia = extractNumericMetric(text, /(?:(?<!end[\s-]?)Diastolic(?!\s+(?:dys|func|fill|relax|murmur|vol|dimen|diam|pressure\s+gradient))(?:\s+Blood)?(?:\s+Pressure)?|\bDBP\b)/i, 30, 160);
    if (dia !== undefined) {
      fields.diastolic = Math.round(dia.value);
      count++;
      parameterDetails.push({
        parameter: 'Diastolic Blood Pressure',
        fieldKey: 'diastolic',
        value: Math.round(dia.value),
        unit: 'mmHg',
        sourcePage: pageNumber,
        status: dia.value >= 60 && dia.value <= 110 ? 'accepted' : 'review',
        rawSnippet: dia.rawSnippet,
      });
    }
  }

  // 3. Heart Rate (bpm)
  // "PR" is the pulse rate on many Indian reports, but on an ECG it is the PR interval
  // (in ms), so a value in ms is never a heart rate. An ECG's "Rate:" / "Ventricular rate"
  // counts; a stress test's max / peak / target heart rate is not the resting rate.
  const NOT_RESTING = String.raw`(?<!(?:Max(?:imum|\.)?|Peak|Target|Predicted|Achieved)\s+)`;
  const hrEntity = new RegExp(
    String.raw`(?:${NOT_RESTING}Heart\s+Rate|Resting\s+(?:Heart\s+Rate|HR)|(?:Vent(?:ricular|\.)?|Atrial)\s+Rate|^\s*Rate\b|Pulse\s+Rate|Pulse|${NOT_RESTING}\bHR\b|\bP\.?R\.?\b(?!\s*interval))`,
    'i'
  );
  // "hr" is also short for hour on blood reports ("8 hr fasting", "24 hrs urine", "2 hr PP"): those
  // are taken out first, and a number printed with a lab unit is never a heart rate.
  const hrText = text.replace(/\b\d+(?:[ \t]*-[ \t]*\d+)?[ \t]*-?[ \t]*(?:hrs?|hours?)\b\.?|\b(?:hrs?|hours?)[ \t]+(?:fasting|urine|post|after|sample|pp)\b/gi, ' ');
  const hr = extractNumericMetric(hrText, hrEntity, 30, 220, (v, unit) =>
    unit && /^m?sec|^ms|^%|^[mµu]?g\b|^(?:[mµun]?g|[mµun]?mol|m?i?u|cells?|mm)\s*\/|^f[lL]\b|^pg\b/i.test(unit) ? NaN : v
  );
  if (hr !== undefined) {
    fields.heartRate = Math.round(hr.value);
    count++;
    parameterDetails.push({
      parameter: 'Heart Rate',
      fieldKey: 'heartRate',
      value: Math.round(hr.value),
      unit: 'bpm',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: hr.rawSnippet,
    });
  }

  // 4. Body Mass Index (BMI) (kg/m²)
  const bmi = extractNumericMetric(text, /(?:Body\s+Mass\s+Index|\bBMI\b)/i, 10, 70);
  if (bmi !== undefined) {
    fields.bmi = bmi.value;
    count++;
    parameterDetails.push({
      parameter: 'Body Mass Index',
      fieldKey: 'bmi',
      value: bmi.value,
      unit: 'kg/m²',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: bmi.rawSnippet,
    });
  }

  // 5. Total Cholesterol (mg/dL or mmol/L)
  // "Cholesterol" alone also appears on HDL / LDL / VLDL / non-HDL lines and ratios: leave
  // those out (also OCR-garbled ones such as "DL Cholesterol", "{DL Cholesterol"), or an
  // LDL value becomes total cholesterol when the total line can't be read.
  const tcText = text
    .split('\n')
    .filter((line) => !/(?:\b(?:V?LDL|HDL)\b|Non[\s-]*HDL|Low\s+Density|High\s+Density|\bratio\b|\/\s*HDL|\S*DL[\s-]*Chol)/i.test(line))
    .join('\n');
  const tc = extractNumericMetric(
    tcText,
    /(?:(?:Total|Serum|S\.?)\s*[-–]?\s*Cholesterol|Cholesterol[,\s\-–]+Total|Cholesterol\s*\(\s*Total\s*\)|T-?Chol\b|\bTC\b|Cholesterol-Total\b|Cholesterol\b)/i,
    50,
    600,
    (val, unit) => (unit && /mmol/i.test(unit) ? val * 38.67 : val)
  );
  if (tc !== undefined) {
    fields.totalCholesterol = Math.round(tc.value);
    count++;
    parameterDetails.push({
      parameter: 'Total Cholesterol',
      fieldKey: 'totalCholesterol',
      value: Math.round(tc.value),
      unit: tc.unit || 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: tc.rawSnippet,
    });
  }

  // 6. HDL Cholesterol (mg/dL or mmol/L)
  const hdl = extractNumericMetric(
    text,
    /(?:High\s+Density\s+Lipoproteins?(?:\s*\(HDL\))?|(?<![A-Za-z]|Non[\s-]{0,2})HDL(?:\s*[-–]?\s*Cholesterol)?(?:\s*[-–]?\s*Direct)?|(?<![A-Za-z]|Non[\s-]{0,2})HDL-?C|(?<!Non[\s-]{0,2})\bHDL\b)/i,
    10,
    150,
    (val, unit) => (unit && /mmol/i.test(unit) ? val * 38.67 : val)
  );
  if (hdl !== undefined) {
    fields.hdl = Math.round(hdl.value);
    count++;
    parameterDetails.push({
      parameter: 'HDL Cholesterol',
      fieldKey: 'hdl',
      value: Math.round(hdl.value),
      unit: hdl.unit || 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: hdl.rawSnippet,
    });
  }

  // 7. LDL Cholesterol (mg/dL or mmol/L)
  const ldl = extractNumericMetric(
    text,
    /(?:(?<!Very\s+)Low\s+Density\s+Lipoproteins?(?:\s*\(LDL\))?|(?<![A-Za-z])LDL(?:\s*[-–]?\s*Cholesterol)?(?:\s*[-–]?\s*(?:Direct|Calculated|\(Direct\)|\(Calculated\)))?|(?<![A-Za-z])LDL-?C|\bLDL\b)/i,
    20,
    450,
    (val, unit) => (unit && /mmol/i.test(unit) ? val * 38.67 : val)
  );
  if (ldl !== undefined) {
    fields.ldl = Math.round(ldl.value);
    count++;
    parameterDetails.push({
      parameter: 'LDL Cholesterol',
      fieldKey: 'ldl',
      value: Math.round(ldl.value),
      unit: ldl.unit || 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: ldl.rawSnippet,
    });
  }

  // 8. Triglycerides (mg/dL or mmol/L)
  const tg = extractNumericMetric(
    text,
    /(?:(?:Serum|S\.?)\s*[-–]?\s*Triglycerides?|Triglycerides?|TRIG\b|TGL\b|\bTG\b)/i,
    20,
    1500,
    (val, unit) => (unit && /mmol/i.test(unit) ? val * 88.57 : val)
  );
  if (tg !== undefined) {
    fields.triglycerides = Math.round(tg.value);
    count++;
    parameterDetails.push({
      parameter: 'Triglycerides',
      fieldKey: 'triglycerides',
      value: Math.round(tg.value),
      unit: tg.unit || 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: tg.rawSnippet,
    });
  }

  // 9. VLDL Cholesterol (mg/dL or mmol/L)
  const vldl = extractNumericMetric(
    text,
    /(?:Very\s+Low\s+Density\s+Lipoproteins?(?:\s*\(VLDL\))?|VLDL(?:\s*[-–]?\s*Cholesterol)?|VLDL-?C|\bVLDL\b)/i,
    2,
    150,
    (val, unit) => (unit && /mmol/i.test(unit) ? val * 38.67 : val)
  );
  if (vldl !== undefined) {
    fields.vldl = Math.round(vldl.value);
    count++;
    parameterDetails.push({
      parameter: 'VLDL Cholesterol',
      fieldKey: 'vldl',
      value: Math.round(vldl.value),
      unit: vldl.unit || 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: vldl.rawSnippet,
    });
  }

  // 10. Apolipoprotein B (ApoB) (mg/dL or g/L)
  const apob = extractNumericMetric(
    text,
    /(?:Apolipoprotein\s*[-–]?\s*B(?:-?100)?(?:\s*\(ApoB\))?|Apo\s*[-–]?\s*B(?:-?100)?\b)/i,
    20,
    350,
    (val, unit) => (unit && /g\/[ld]/i.test(unit) && val < 5 ? val * 100 : val)
  );
  if (apob !== undefined) {
    fields.apoB = Math.round(apob.value);
    count++;
    parameterDetails.push({
      parameter: 'Apolipoprotein B',
      fieldKey: 'apoB',
      value: Math.round(apob.value),
      unit: 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: apob.rawSnippet,
    });
  }

  // 10b. Apolipoprotein A1 (ApoA1) (mg/dL or g/L). Measured only: the app no longer estimates
  // it from HDL. Lines with both ApoB and ApoA1 in ratio form are left to the ratio below.
  // (OCR often reads the 1 in "A1" as a lowercase L)
  const APOA1_NAME = /(?:Apolipoprotein\s*[-–]?\s*A\s*-?\s*(?:1|I|l)\b(?:\s*\(\s*Apo\s*A\s*-?\s*(?:1|I|l)\s*\))?|Apo\s*[-–]?\s*A\s*-?\s*(?:1|I|l)\b)/i;
  const apoA1Text = text
    .split('\n')
    .filter((line) => !(/Apo(?:lipoprotein)?\s*[-–]?\s*B/i.test(line) && APOA1_NAME.test(line) && /ratio|[/\\:]\s*Apo/i.test(line)))
    .join('\n');
  const apoA1 = extractNumericMetric(apoA1Text, APOA1_NAME, 20, 300, (val, unit) =>
    unit && /g\/[ld]/i.test(unit) && val < 5 ? val * 100 : val
  );
  if (apoA1 !== undefined) {
    fields.apoA1 = Math.round(apoA1.value);
    count++;
    parameterDetails.push({
      parameter: 'Apolipoprotein A1',
      fieldKey: 'apoA1',
      value: Math.round(apoA1.value),
      unit: 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: apoA1.rawSnippet,
    });
  }

  // 11. ApoB / ApoA1 Ratio
  const apobRatio = extractNumericMetric(
    text,
    /(?:Apo\s*B\s*[/\\:–-]\s*Apo\s*A-?1(?:\s*Ratio)?)/i,
    0.1,
    4.0
  );
  if (apobRatio !== undefined) {
    fields.apoBApoa1Ratio = apobRatio.value;
    count++;
    parameterDetails.push({
      parameter: 'ApoB / ApoA1 Ratio',
      fieldKey: 'apoBApoa1Ratio',
      value: apobRatio.value,
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: apobRatio.rawSnippet,
    });
  }

  // 12. Lipoprotein(a) [Lp(a)] (mg/dL). Not "Apolipoprotein A1": no letter before
  // "Lipoprotein", and nothing but a bracket or space after the "a".
  const lpa = extractNumericMetric(
    text,
    /(?:(?<![A-Za-z])Lipoprotein\s*[-–]?\s*\(?\s*a\s*\)?(?![A-Za-z0-9|])(?:\s*\[Lp\(a\)\])?|\bLp\s*\(?\s*a\s*\)?(?![A-Za-z0-9|]))/i,
    0,
    400,
    // nmol/L counts particles and mg/dL weighs them: there is no exact conversion, so a value in
    // nmol/L is left out (and listed as not used) instead of being stored as mg/dL
    (val, unit) => (unit && /^nmol/i.test(unit) ? NaN : val)
  );
  const lpaInNmol = lpa === undefined && /(?:Lipoprotein\s*\(?\s*a\s*\)?|\bLp\s*\(?\s*a\s*\)?)[^\n]{0,60}?\d+(?:\.\d+)?\s*nmol/i.test(text);
  if (lpa !== undefined) {
    fields.lpa = Math.round(lpa.value);
    count++;
    parameterDetails.push({
      parameter: 'Lipoprotein(a)',
      fieldKey: 'lpa',
      value: Math.round(lpa.value),
      unit: 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: lpa.rawSnippet,
    });
  }

  // 13. High-Sensitivity CRP (hs-CRP) (mg/L or mg/dL)
  const hscrp = extractNumericMetric(
    text,
    /(?:High[- ]?Sensitivity\s+(?:C[- ]?Reactive\s+Protein|CRP)(?:\s*\(hs[- ]?CRP\))?|hs\s*[-–]?\s*(?:C\s*[-–]?\s*Reactive\s+Protein|CRP)|hsCRP)/i,
    0.05,
    100,
    (val, unit) => (unit && /mg\/dl/i.test(unit) ? val * 10 : val)
  );
  if (hscrp !== undefined) {
    fields.hsCRP = hscrp.value;
    count++;
    parameterDetails.push({
      parameter: 'High-Sensitivity CRP',
      fieldKey: 'hsCRP',
      value: hscrp.value,
      unit: 'mg/L',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: hscrp.rawSnippet,
    });
  }

  // 14. Glycated Hemoglobin (HbA1c) (% or mmol/mol)
  const hba1c = extractNumericMetric(
    text,
    /(?:Hb\s*A[1lI|]c|HbA[1lI|]c(?:\s*\(Glycated\s+Hemoglobin\))?|Glycosylated\s+Hemoglobin|Glycated\s+Hemoglobin|Hemoglobin\s+A1c|A1C\b)/i,
    3.0,
    20.0,
    (val, unit) =>
      unit && /mmol\/mol/i.test(unit)
        ? (val * 0.09148) + 2.152
        : unit && /%/.test(unit) && val >= 20 && val < 200 && Number.isInteger(val)
          ? val / 10 // OCR dropped the decimal point
          : val
  );
  if (hba1c !== undefined) {
    fields.hba1c = Math.round(hba1c.value * 10) / 10;
    count++;
    parameterDetails.push({
      parameter: 'HbA1c',
      fieldKey: 'hba1c',
      value: Math.round(hba1c.value * 10) / 10,
      unit: '%',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: hba1c.rawSnippet,
    });
  }

  // 15. Fasting Blood Glucose (mg/dL or mmol/L)
  // "Fasting (8 hr) 91", "Post prandial 2 hrs 140": the hours are not the result
  // (a lab may break the line inside the hours: "POST PRANDIAL (PP), 2 / HOURS , PLASMA (2 / HR) / 89 mg/dL")
  const sugarText = text.replace(/\(?\s*(?<![\d.])\b(?:1\d|2[0-4]|[1-9])(?:\s*-\s*\d{1,2})?\s*-?\s*(?:hrs?|hours?)\b\.?\s*\)?\s*/gi, ' ')
    // "F.B.S." and "P.P.B.S" are printed with dots by some labs
    .replace(/\bF\.\s?B\.\s?S\b\.?/gi, 'FBS')
    .replace(/\bP\.\s?P\.\s?B\.\s?S\b\.?/gi, 'PPBS');
  const fbs = extractNumericMetric(
    sugarText,
    /(?:Fasting\s+(?:Blood\s+|Plasma\s+)?(?:Glucose|Sugar)|(?:Blood\s+|Plasma\s+)?(?:Glucose|Sugar)[,\s\-–\/(]+\s*(?:Fasting|FBS)|(?:Glucose|Sugar)\s*\(\s*F\s*\)|Glucose\s*\(\s*(?:Fasting|FBS)[^)]*\)|FBS\b|FPG\b)/i,
    30,
    600,
    (val, unit) => (unit && /mmol/i.test(unit) ? val * 18.0182 : val)
  );
  if (fbs !== undefined) {
    fields.fastingGlucose = Math.round(fbs.value);
    count++;
    parameterDetails.push({
      parameter: 'Fasting Glucose',
      fieldKey: 'fastingGlucose',
      value: Math.round(fbs.value),
      unit: fbs.unit || 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: fbs.rawSnippet,
    });
  }

  // 16. Postprandial Blood Glucose (PPBS) (mg/dL or mmol/L)
  const ppbs = extractNumericMetric(
    sugarText,
    /(?:(?:Glucose\s+)?Post\s*[-–]?\s*Prandial(?:\s+(?:Blood\s+|Plasma\s+)?(?:Glucose|Sugar))?|Glucose\s+Post\s*Prandial(?:\s*\(PPBS\))?|PPBS\b|(?:Glucose|Sugar)[,\s\-–(]+PP\b\)?|Postprandial\s+(?:Blood\s+|Plasma\s+)?Glucose)/i,
    40,
    600,
    (val, unit) => (unit && /mmol/i.test(unit) ? val * 18.0182 : val)
  );
  if (ppbs !== undefined) {
    fields.postprandialGlucose = Math.round(ppbs.value);
    count++;
    parameterDetails.push({
      parameter: 'Postprandial Glucose',
      fieldKey: 'postprandialGlucose',
      value: Math.round(ppbs.value),
      unit: ppbs.unit || 'mg/dL',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: ppbs.rawSnippet,
    });
  }

  // 17. Coronary Artery Calcium (CAC) Score (Agatston)
  const cac = extractNumericMetric(
    text,
    /(?:Coronary\s+(?:Artery\s+)?Calcium(?:\s*\(CAC\))?(?:\s+Score)?|(?:Coronary\s+)?Calcium\s+Score|Agatston\s+(?:Calcium\s+)?Score|CAC\s+Score|\bCAC\b)/i,
    0,
    5000
  );
  if (cac !== undefined) {
    fields.cac = Math.round(cac.value);
    count++;
    parameterDetails.push({
      parameter: 'Coronary Calcium Score (CAC)',
      fieldKey: 'cac',
      value: Math.round(cac.value),
      unit: 'AU',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: cac.rawSnippet,
    });
  }

  // 18. Fat Attenuation Index (FAI) (HU)
  let faiVal: number | undefined;
  let faiSnippet: string | undefined;
  for (const line of lines) {
    if (!/(?:Fat\s+Attenuation\s+Index|\bFAI\b)/i.test(line)) continue;
    const cleanedLine = cleanLineForPatientResult(line);
    const m = cleanedLine.match(/(?:Fat\s+Attenuation\s+Index(?:\s*\(FAI\))?|\bFAI\b)[^\d\n-]{0,30}?(-?\s*\d{2,3}(?:\.\d+)?)/i);
    if (m) {
      let v = parseFloat(m[1].replace(/\s+/g, ''));
      if (!isNaN(v)) {
        if (v > 0) v = -v; // FAI is inherently negative in coronary CT
        if (v >= -190 && v <= -30) {
          faiVal = Math.round(v * 10) / 10;
          faiSnippet = m[0];
          break;
        }
      }
    }
  }
  if (faiVal !== undefined) {
    fields.fai = faiVal;
    count++;
    parameterDetails.push({
      parameter: 'Fat Attenuation Index (FAI)',
      fieldKey: 'fai',
      value: faiVal,
      unit: 'HU',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: faiSnippet,
    });
  }

  // Plaque and stenosis below are about the coronary arteries only. A carotid / leg /
  // kidney artery or a heart valve can also have "plaque" or "stenosis" (carotid Doppler,
  // echo: "aortic stenosis"), so sentences about those are left out of coronaryText.
  const NON_CORONARY = /\b(?:carotid|ICA|CCA|ECA|bulb|vertebral|subclavian|femoral|popliteal|tibial|iliac|renal|mesenteric|valv\w*|aortic\s+(?:stenosis|regurg|sclerosis|root)|mitral|tricuspid|pulmon\w*|LVOT)\b/i;
  const coronaryText = text
    .split(/\n|(?<=[.;])\s+/)
    .filter((sentence) => !NON_CORONARY.test(sentence))
    .join('\n');

  // 19. Coronary Plaque Type
  const plaqueMatch = coronaryText.match(
    /(?:Coronary\s+Plaque(?:\s+Morphology)?|Plaque\s+Type|Plaque\s+Morphology)[\s.:|-]*(Mixed|Non[- ]?calcified|Calcified|Soft|Fibrous|None)/i
  );
  if (plaqueMatch) {
    const raw = plaqueMatch[1].toLowerCase();
    let pt: PlaqueType = 'none';
    if (raw.includes('mix')) pt = 'mixed';
    else if (raw.includes('non') || raw.includes('soft') || raw.includes('fibrous')) pt = 'non-calcified';
    else if (raw.includes('calc')) pt = 'calcified';
    fields.plaqueType = pt;
    count++;
    parameterDetails.push({
      parameter: 'Plaque Type',
      fieldKey: 'plaqueType',
      value: pt,
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: plaqueMatch[0],
    });
  } else if (/mixed\s+plaque/i.test(coronaryText)) {
    fields.plaqueType = 'mixed';
    count++;
    parameterDetails.push({
      parameter: 'Plaque Type',
      fieldKey: 'plaqueType',
      value: 'mixed',
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
    });
  } else if (/non[- ]?calcified\s+plaque/i.test(coronaryText)) {
    fields.plaqueType = 'non-calcified';
    count++;
    parameterDetails.push({
      parameter: 'Plaque Type',
      fieldKey: 'plaqueType',
      value: 'non-calcified',
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
    });
  } else if (/calcified\s+plaque/i.test(coronaryText)) {
    fields.plaqueType = 'calcified';
    count++;
    parameterDetails.push({
      parameter: 'Plaque Type',
      fieldKey: 'plaqueType',
      value: 'calcified',
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
    });
  }

  // 20. Plaque Location (Vessels: LAD, RCA, LCX, LM)
  // An explicit "Plaque Location: ..." line wins. Otherwise a vessel counts only when the
  // sentence naming it describes disease (plaque / stenosis / narrowing / occlusion / %)
  // and doesn't say it's normal ("LCx and RCA: no significant stenosis" adds neither).
  const VESSELS: [string, RegExp][] = [
    ['LAD', /\b(?:LAD|Left\s+Anterior\s+Descending)\b/i],
    ['RCA', /\b(?:RCA|Right\s+Coronary\s+Artery)\b/i],
    ['LCX', /\b(?:LCX|Left\s+Circumflex|Circumflex)\b/i],
    ['LM', /\b(?:LM|Left\s+Main)\b/i],
  ];
  const locMatch = coronaryText.match(
    /(?:Plaque\s+Location|Affected\s+Vessels?|Vessel\s+Location)[\s.:|-]*([A-Za-z0-9,\s\+\/-]+)/i
  );
  const detectedLocs = new Set<string>();
  const DISEASE = /plaque|stenos|narrow|occlu|lesion|\d\s*%/i;
  const NORMAL = /\b(?:no|without|nil)\s+(?:significant\s+|obstructive\s+|evidence\s+of\s+)?(?:plaque|stenos|narrow|disease|lesion)|\bnormal\b|\bpatent\b|\bunremarkable\b/i;
  if (locMatch) {
    for (const [name, re] of VESSELS) if (re.test(locMatch[1])) detectedLocs.add(name);
  } else {
    // "LAD territory" is the heart muscle the LAD feeds (a scar or wall-motion finding),
    // not plaque in the LAD
    for (const sentence of coronaryText.split(/[\n.;]+/)) {
      if (!DISEASE.test(sentence) || NORMAL.test(sentence) || /territor/i.test(sentence)) continue;
      for (const [name, re] of VESSELS) if (re.test(sentence)) detectedLocs.add(name);
    }
  }

  if (detectedLocs.size > 0) {
    fields.plaqueLocation = Array.from(detectedLocs);
    count++;
    parameterDetails.push({
      parameter: 'Plaque Location',
      fieldKey: 'plaqueLocation',
      value: Array.from(detectedLocs),
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: Array.from(detectedLocs).join(', '),
    });
  }

  // 21. Maximal Stenosis Severity
  // The worst grade anywhere in the report, from (in this order of trust):
  //   an explicit "Maximal Stenosis Severity: ..." / "Stenosis Severity: ..." line,
  //   then every grade mentioned near stenosis / narrowing / occlusion / CAD-RADS:
  //   % ranges before or after the word ("50-69% stenosis", "stenosis of 70-99%"),
  //   CAD-RADS 0-5, and words (minimal / mild / moderate / severe / occluded).
  // "No significant stenosis" alone gives 'none'. Grades follow CAD-RADS:
  //   < 50% -> '<50%', 50-69% -> '50-70%', >= 70% or occlusion -> '>70%'.
  const RANK: Record<StenosisSeverity, number> = { none: 0, '<50%': 1, '50-70%': 2, '>70%': 3 };
  const byPercent = (pct: number): StenosisSeverity => (pct >= 70 ? '>70%' : pct >= 50 ? '50-70%' : pct > 0 ? '<50%' : 'none');
  const gradeFromText = (raw: string): StenosisSeverity | null => {
    if (/>\s*70|70\s*[-–]\s*99|\b100\s*%|occlu|severe|critical/i.test(raw)) return '>70%';
    if (/50\s*[-–]\s*(?:69|70)|moderate/i.test(raw)) return '50-70%';
    if (/<\s*50|(?:1|25)\s*[-–]\s*(?:24|49)|mild|minimal/i.test(raw)) return '<50%';
    const pct = raw.match(/(\d{1,3})\s*%/);
    return pct ? byPercent(parseInt(pct[1], 10)) : null;
  };

  let stenosis: StenosisSeverity | null = null;
  let stenosisSnippet = '';
  const explicit = coronaryText.match(/(?:Maximal\s+Stenosis\s+Severity|Stenosis\s+Severity)[\s.:|-]*([^\n]{1,40})/i);
  if (explicit) {
    stenosis = gradeFromText(explicit[1]);
    stenosisSnippet = explicit[0];
  }
  if (!stenosis) {
    const consider = (grade: StenosisSeverity | null, snippet: string) => {
      if (grade && (!stenosis || RANK[grade] > RANK[stenosis])) {
        stenosis = grade;
        stenosisSnippet = snippet.trim();
      }
    };
    // percentages within ~40 characters of a stenosis word, on either side
    const near = /([<>]?\s*\d{1,3}\s*(?:[-–]|to)?\s*\d{0,3}\s*%)[^\n%]{0,40}?(?:stenos|narrow|occlu)|(?:stenos\w*|narrow\w*|occlu\w*)[^\n%]{0,40}?([<>]?\s*\d{1,3}\s*(?:[-–]|to)?\s*\d{0,3}\s*%)/gi;
    for (const m of coronaryText.matchAll(near)) consider(gradeFromText((m[1] ?? m[2]).replace(/to/i, '-')), m[0]);
    // words next to the stenosis word ("severe stenosis", "moderately narrowed", "occluded")
    const worded = /(minimal|mild|moderate|severe|critical)(?:ly)?\s+(?:\w+\s+){0,2}?(?:stenos|narrow)\w*|(?:total(?:ly)?\s+)?occlu(?:ded|sion)/gi;
    for (const m of coronaryText.matchAll(worded)) {
      if (/\b(?:no|without)\s+(?:\w+\s+)?$/i.test(coronaryText.slice(Math.max(0, (m.index ?? 0) - 25), m.index))) continue;
      consider(gradeFromText(m[0]), m[0]);
    }
    // CAD-RADS score
    const cadRads = coronaryText.match(/CAD[-\s]?RADS\s*(\d)/i);
    if (cadRads) {
      const n = parseInt(cadRads[1], 10);
      consider(n >= 4 ? '>70%' : n === 3 ? '50-70%' : n >= 1 ? '<50%' : 'none', cadRads[0]);
    }
    // "no significant stenosis", "no significant coronary artery disease" (a normal
    // angiogram), "normal coronary arteries", "normal epicardial coronaries"
    if (
      !stenosis &&
      /\b(?:no|without)\s+(?:significant\s+|obstructive\s+)?(?:coronary\s+)?(?:stenos|artery\s+disease|CAD\b)|\bnormal\s+(?:epicardial\s+)?coronar(?:y|ies)/i.test(coronaryText)
    ) {
      stenosis = 'none';
      stenosisSnippet = 'no significant stenosis';
    }
  }
  if (stenosis) {
    fields.stenosisSeverity = stenosis;
    count++;
    parameterDetails.push({
      parameter: 'Maximal Stenosis',
      fieldKey: 'stenosisSeverity',
      value: stenosis,
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: stenosisSnippet,
    });
  }

  // 21b. Known heart disease: an old heart attack (ECG, MRI scar, echo) or a past stent /
  // bypass. Sets "known heart disease" in the profile, which keeps the heart animation at
  // least at moderate narrowing. A sentence that negates it ("no evidence of prior MI") or
  // only advises it ("advised CABG") doesn't count.
  const PRIOR_CVD = [
    /\b(?:old|prior|previous|past|healed|remote)\s+(?:\w+\s+){0,3}?(?:myocardial\s+infarct\w*|MI\b|infarct\w*)/i,
    /\bconsistent\s+with\s+(?:an?\s+)?(?:old\s+|prior\s+|previous\s+)?(?:myocardial\s+)?infarct/i,
    /\b(?:post|s\/p|status\s+post|h\/o|history\s+of|known\s+case\s+of)\s+(?:\w+\s+){0,2}?(?:PCI|PTCA|stent\w*|CABG|bypass|angioplasty|myocardial\s+infarction|MI\b)/i,
    /\b(?:in[-\s]?stent|patent\s+stent|stent\s+in\s+(?:the\s+)?(?:proximal\s+|mid\s+|distal\s+)?(?:LAD|LCX|RCA|OM|LM)|patent\s+(?:LIMA|SVG|graft))/i,
  ];
  const NEGATED = /\b(?:no|without|nil|negative\s+for|rule[sd]?\s+out|r\/o)\b/i;
  for (const sentence of text.split(/\n|(?<=[.;])\s+/)) {
    const hit = PRIOR_CVD.map((re) => sentence.match(re)).find(Boolean);
    if (!hit || NEGATED.test(sentence.slice(0, hit.index))) continue;
    fields.priorCVD = true;
    count++;
    parameterDetails.push({
      parameter: 'Known heart disease',
      fieldKey: 'priorCVD',
      value: 'yes',
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: hit[0],
    });
    break;
  }

  // 21b-2. Signs of reduced blood flow in a heart test: these lead the dashboard
  const ischaemia = findIschaemia(text);
  for (const { key, snippet } of ischaemia) {
    fields[key] = true;
    count++;
    parameterDetails.push({
      parameter: `Reduced blood flow (${ISCHAEMIA_LABEL[key]})`,
      fieldKey: key,
      value: 'yes',
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: snippet,
    });
  }

  // 21c. Patient history the report states: high blood pressure, diabetes, smoking, family
  // history of heart disease, chest pain. These are risk-model inputs; without them the
  // model counts the item as "no" and says so. Lab reports print interpretation tables
  // ("Diabetes: >= 126 mg/dL", "6.5 % and above"), so a line with a cut-off or unit is never
  // read as history. A negated statement ("no history of hypertension", "non-smoker") is
  // read as a stated "no".
  const REFERENCE_LINE = /(?:≥|>=|<=|≤|[<>]\s*\d|mg\s*\/\s*dl|mmol\s*\/\s*l|\d+(?:\.\d+)?\s*%|\breference\b|\binterval\b|\binterpretation\b|prediabet|pre-diabet|impaired\s+fasting|and\s+above|or\s+(?:more|higher|above))/i;
  // General lab comments talk about patients in general, not this one ("Low HbA1c in non-diabetic
  // patients are associated with...", "as per American Diabetes Association guidelines").
  const LAB_COMMENT = /\bAssociation\b|\bassociated\s+with\b|\bguidelines?\b|\b(?:diabetic|hypertensive)\s+(?:patients|individuals|subjects|adults)\b|\bpatients\s+(?:with|who|having)\b/i;
  // ...unless the sentence is clearly about this patient ("Known case of HTN, associated with CKD")
  const PATIENT_STATEMENT = /\bk\/c\/[o0]|^(?!.*\b(?:patients|Association|guidelines?)\b).*\bknown\s+case\s+of\b/i;
  const HISTORY_NEG = /\b(?:no|not|nil|without|denies|denied|never|negative\s+for)\b/i;
  const LABELLED = /^\s*(?:h\/o\s+|history\s+of\s+)?(hypertension|htn|diabetes(?:\s+mellitus)?|dm|smok(?:er|ing)(?:\s+(?:status|history))?|tobacco(?:\s+use)?|family\s+history(?:\s+of\s+[a-z ]{2,30}?)?|chest\s+pain|angina)\s*[:\-–]\s*([a-z][a-z \-\/]*)/i;
  const yesNo = (v: string): boolean | undefined =>
    /^(?:yes|present|positive|known|k\/c\/[o0]|true|y)\b/i.test(v) ? true : /^(?:no|nil|absent|negative|none|n|false|not\s+(?:known|significant|contributory)|insignificant|non-?contributory)\b/i.test(v) ? false : undefined;
  const history: Partial<Pick<ReportFields, 'hypertension' | 'diabetes' | 'smoking' | 'familyHistoryCAD' | 'chestPain'>> = {};
  const historySnippets: Partial<Record<keyof typeof history, string>> = {};
  const setHistory = <K extends keyof typeof history>(key: K, value: (typeof history)[K], snippet: string) => {
    if (value === undefined || history[key] !== undefined) return; // first statement wins
    history[key] = value;
    historySnippets[key] = snippet.trim().slice(0, 80);
  };
  for (const raw of text.split(/\n|(?<=[.;])\s+/)) {
    const sentence = raw.replace(/\s+/g, ' ').trim();
    if (!sentence || REFERENCE_LINE.test(sentence) || (LAB_COMMENT.test(sentence) && !PATIENT_STATEMENT.test(sentence))) continue;
    // "Hypertension: Yes", "Smoking: Never", "Family history: Positive", "Chest pain: Typical"
    const lab = sentence.match(LABELLED);
    if (lab) {
      const name = lab[1].toLowerCase();
      const value = lab[2].trim();
      if (/^(?:hypertension|htn)/.test(name)) setHistory('hypertension', yesNo(value), sentence);
      else if (/^(?:diabetes|dm)/.test(name)) setHistory('diabetes', yesNo(value), sentence);
      else if (/^(?:smok|tobacco)/.test(name)) {
        const v = /^(?:current|yes|active|smoker|smokes|present)\b/i.test(value) ? 'current'
          : /^(?:former|ex|past|quit|stopped)\b/i.test(value) ? 'former'
          : /^(?:never|no|non|nil|none)\b/i.test(value) ? 'never' : undefined;
        setHistory('smoking', v, sentence);
      } else if (/^family/.test(name)) {
        // a labelled family history counts only when it is about the heart
        const aboutHeart = /heart|cardiac|coronary|cad|ihd|\bmi\b/i;
        const stated = yesNo(value);
        // "Family history: Not significant" is a stated no; a "yes" counts only when about the heart
        if (stated === false) setHistory('familyHistoryCAD', false, sentence);
        else if (aboutHeart.test(name) || aboutHeart.test(value)) setHistory('familyHistoryCAD', stated ?? (aboutHeart.test(value) ? true : undefined), sentence);
      } else if (/^(?:chest|angina)/.test(name)) {
        const v = /^typical\b/i.test(value) ? 'typical' : /^atypical\b/i.test(value) ? 'atypical'
          : /^(?:no|nil|none|absent|negative)\b/i.test(value) ? 'none' : undefined;
        setHistory('chestPain', v, sentence);
      }
      continue;
    }
    // After "is" only words that lead to the condition may follow ("is a known diabetic"): lab
    // comments such as "HbA1c is recommended by American Diabetes Association" are not history.
    // Narrative: "K/C/O type 2 diabetes and hypertension", "non-smoker", "typical angina"
    // A "no" counts when it stands before the condition ("no h/o DM, HTN") or inside the list
    // ("K/C/O HTN, no DM"). "K/C/O" / "known" starts a new statement: "No h/o DM, K/C/O HTN".
    const neg = (m: RegExpMatchArray | null) => {
      if (!m) return false;
      const before = own.slice(0, m.index);
      const scope = /^(?:k\/c|known)/i.test(m[0]) ? before.split(/[,;]|\bbut\b/i).pop()! : before;
      return HISTORY_NEG.test(scope) || HISTORY_NEG.test(m[0]);
    };
    // blood pressure or diabetes of a relative is not the patient's own: those words are blanked out
    const own = withoutRelatives(sentence);
    // the same text with list marks as spaces, so every item of "HTN, DM & CKD" is seen
    const list = own.replace(/[,&+]/g, ' ');
    let m: RegExpMatchArray | null;
    if (/\b(?:non\s*-?\s*hypertensive|not\s+(?:a\s+)?(?:known\s+)?hypertensive|normotensive)\b/i.test(own)) setHistory('hypertension', false, sentence);
    else if ((m = list.match(/\b(?:known\s+(?:case\s+of\s+)?|k\/c\/[o0]{1,2}\s+|h\/o\s+|history\s+of\s+|known\s+)(?:\w+\s+){0,6}?(?:systemic\s+)?(?:hypertension|hypertensive|HTN)\b|\bis\s+(?:(?:a|an|also|known|case|of|and|type|1|2|I|II|hypertensive|diabetic|systemic)\s+){0,6}?(?:hypertension|hypertensive|HTN)\b|\bhypertensive\s+(?:on|since|for)\b|\bon\s+anti-?hypertensive/i)))
      setHistory('hypertension', !neg(m), sentence);
    if (/\bnon\s*-?\s*diabetic\b|\bnot\s+(?:a\s+)?(?:known\s+)?diabetic\b/i.test(own)) setHistory('diabetes', false, sentence);
    else if ((m = list.match(/\b(?:known\s+(?:case\s+of\s+)?|k\/c\/[o0]{1,2}\s+|h\/o\s+|history\s+of\s+|known\s+(?:a\s+)?)(?:\w+\s+){0,6}?(?:type\s*(?:2|II|1|I)\s+)?(?:diabetes(?:\s+mellitus)?|diabetic|T2DM|T1DM|DM)\b|\bis\s+(?:(?:a|an|also|known|case|of|and|type|1|2|I|II|hypertensive|diabetic|systemic)\s+){0,6}?(?:diabetic|T2DM|T1DM)\b|\bdiabetic\s+(?:on|since|for)\b|\bon\s+(?:metformin|insulin|oral\s+hypoglyc\w*|OHAs?)\b/i)))
      setHistory('diabetes', !neg(m), sentence);
    // a "no" about something else in the sentence ("Chronic smoker, no alcohol") doesn't count
    const smoker = own.match(/\b(?:current|active|chronic|heavy)\s+smoker\b|^smoker(?=\s*(?:$|[,.;]|since\b|for\b|x\b))|\bis\s+(?:an?\s+)?smoker\b|\bsmokes\b|\bsmoking\s+\d+/i);
    if (smoker && !HISTORY_NEG.test(own.slice(0, smoker.index).split(/[,;]|\bbut\b/i).pop()!)) setHistory('smoking', 'current', sentence);
    else if (/\b(?:ex|former|past)\s*-?\s*smoker\b|\b(?:quit|stopped)\s+smoking\b/i.test(own)) setHistory('smoking', 'former', sentence);
    else if (/\bnot\s+(?:a\s+)?smoker\b|\bnon\s*-?\s*smoker\b|\bnever\s+smok\w*|\bdoes\s+not\s+smoke\b|\bden(?:ies|ied)\s+smoking\b|\bno\s+(?:h\/o\s+|history\s+of\s+)?(?:smoking|tobacco)\b/i.test(own)) setHistory('smoking', 'never', sentence);
    if ((m = sentence.match(/\bfamily\s+history\s+(?:of\s+)?(?:\w+\s+){0,2}?(?:CAD|coronary|heart\s+(?:disease|attack)|IHD|MI\b|myocardial|cardiac)|\b(?:father|mother|brother|sister|parent)\s+(?:had|has|with|died\s+of)\s+(?:an?\s+)?(?:\w+\s+){0,2}?(?:heart\s+attack|MI\b|myocardial|CAD|coronary)/i)))
{
      // "Not diabetic, father had MI" is a yes; "No h/o DM, HTN or family history of CAD" is a no
      const before = sentence.slice(0, m.index);
      const negated = /^family/i.test(m[0])
        ? HISTORY_NEG.test(before.replace(/\bnot\s+[^,;]*[,;]/gi, '').split(/\bk\/c\/[o0]|\bknown\b/i).pop()!)
        : HISTORY_NEG.test(before.split(/[,;]/).pop()!);
      setHistory('familyHistoryCAD', !negated, sentence);
    }
    if ((m = sentence.match(/\batypical\s+(?:angina|chest\s+pain)\b|\bnon-?cardiac\s+chest\s+pain\b/i))) setHistory('chestPain', neg(m) ? undefined : 'atypical', sentence);
    else if ((m = sentence.match(/\btypical\s+(?:angina|chest\s+pain)\b|\b(?:exertional|effort)\s+(?:chest\s+pain|angina)\b|\bchest\s+pain\s+on\s+exertion\b|\bstable\s+angina\b/i)))
      setHistory('chestPain', neg(m) ? 'none' : 'typical', sentence);
    else if (/\bno\s+(?:h\/o\s+|history\s+of\s+|complaints?\s+of\s+)?(?:chest\s+pain|angina)\b|\bden(?:ies|ied)\s+chest\s+pain\b/i.test(sentence)) setHistory('chestPain', 'none', sentence);
  }
  const HISTORY_LABELS: Record<keyof typeof history, string> = {
    hypertension: 'High blood pressure (history)',
    diabetes: 'Diabetes (history)',
    smoking: 'Smoking',
    familyHistoryCAD: 'Family history of heart disease',
    chestPain: 'Chest pain',
  };
  for (const key of Object.keys(history) as (keyof typeof history)[]) {
    const value = history[key];
    (fields as Record<string, unknown>)[key] = value;
    count++;
    parameterDetails.push({
      parameter: HISTORY_LABELS[key],
      fieldKey: key,
      value: typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value),
      unit: '',
      sourcePage: pageNumber,
      status: 'accepted',
      rawSnippet: historySnippets[key],
    });
  }

  // 22. Summary Impression / Clinical Note
  const summaryMatch = text.match(/Summary\s*(?:Impression|Note)?[\s.:|-]+([\s\S]*?)(?:===|Dr\.|Date:|$)/i);
  const summaryNote = summaryMatch ? summaryMatch[1].trim().slice(0, 300) : undefined;

  // 23. Detect common unsupported clinical parameters and report as unmapped
  const unmappedDetected: string[] = lpaInNmol ? ['Lipoprotein(a) in nmol/L (app needs mg/dL)'] : [];
  // findings that were used above are not also listed as "not used"
  const used = new Set<string>();
  if (fields.ischaemiaStress) ['Stress Test (TMT) Result', 'ECG ST / T / Q-wave Changes'].forEach((n) => used.add(n));
  if (fields.ischaemiaEcg) used.add('ECG ST / T / Q-wave Changes');
  if (fields.ischaemiaPerfusion) used.add('Stress Perfusion');
  if (fields.ischaemiaEcho) used.add('Wall Motion');
  // Not proof that a test was done: the package or sponsor line ("AHC MALE - TMT - PAN INDIA") and,
  // for blood tests, the lab's explanations ("...and abnormal vitamin D and protein levels").
  const withoutPackage = text.split('\n').filter((l) => !/\bPAN\s+INDIA\b|\bSponsor\b/i.test(l));
  const wholeText = withoutPackage.join('\n');
  const resultLines = withoutPackage.filter((l) => (l.match(/\b[a-z]{3,}\b/g) ?? []).length < 5).join('\n');
  const firstHeartTest = COMMON_UNSUPPORTED_TESTS.findIndex((t) => t.name.startsWith('Ejection Fraction'));
  for (const [i, testItem] of COMMON_UNSUPPORTED_TESTS.entries()) {
    if (used.has(testItem.name)) continue;
    if (testItem.pattern.test(i < firstHeartTest ? resultLines : wholeText)) {
      unmappedDetected.push(testItem.name);
    }
  }

  return {
    fields,
    extractedCount: count,
    rawText,
    patientName: fields.patientName,
    patientId: fields.patientId,
    reportDate,
    facilityName,
    summaryNote,
    parameterDetails,
    unmappedFields: unmappedDetected,
  };
}

/**
 * Preprocess image bitmap on an HTML5 canvas for high-accuracy OCR.
 */
async function preprocessImageForOcr(file: File): Promise<string | File> {
  if (typeof window === 'undefined' || !window.createImageBitmap) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    const scale = bitmap.width < 1200 ? 1200 / bitmap.width : 1;
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);

    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;

    const contrast = 1.25;
    const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));

    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const c = factor * (gray - 128) + 128;
      const finalVal = Math.min(255, Math.max(0, c));
      data[i] = finalVal;
      data[i + 1] = finalVal;
      data[i + 2] = finalVal;
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } catch (err) {
    console.warn('Image preprocessing fallback:', err);
    return file;
  }
}

/**
 * Helper to create standard uncompressed BMP buffer from raw RGB image data in Node.js test environment.
 */
export function createBmpFromImageData(width: number, height: number, data: Uint8Array | Uint8ClampedArray, kind: number): any {
  const nodeBuf = (globalThis as any).Buffer;
  if (!nodeBuf) return null;

  const rowBytes = width * 3;
  const padding = (4 - (rowBytes % 4)) % 4;
  const stride = rowBytes + padding;
  const pixelArraySize = stride * height;
  const fileSize = 54 + pixelArraySize;
  const buf = nodeBuf.alloc(fileSize);

  buf.write('BM', 0);
  buf.writeUInt32LE(fileSize, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(-height, 22); // top-down
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(0, 30);
  buf.writeUInt32LE(pixelArraySize, 34);

  let srcOffset = 0;
  let dstOffset = 54;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      buf[dstOffset] = data[srcOffset + 2];     // B
      buf[dstOffset + 1] = data[srcOffset + 1]; // G
      buf[dstOffset + 2] = data[srcOffset];     // R
      srcOffset += 3;
      dstOffset += 3;
    }
    for (let p = 0; p < padding; p++) {
      buf[dstOffset++] = 0;
    }
  }
  return buf;
}

/**
 * Extract text from PDF document supporting both selectable text PDFs and scanned/image PDFs.
 * Accurately analyzes all pages, preserves page boundaries, tags parameters with source page numbers,
 * and skips OCR on pages that already contain readable text.
 */
export async function extractFromPdf(
  fileOrBuffer: File | ArrayBuffer | Uint8Array,
  onProgress?: (progress: number, status: string) => void
): Promise<ExtractedReportResult> {
  onProgress?.(10, 'Loading PDF document structure...');

  let uint8Data: Uint8Array;
  if (typeof File !== 'undefined' && fileOrBuffer instanceof File) {
    if (fileOrBuffer.size === 0) {
      throw new Error(`PDF file "${fileOrBuffer.name}" is empty (0 bytes).`);
    }
    const ab = await fileOrBuffer.arrayBuffer();
    uint8Data = new Uint8Array(ab);
  } else if (fileOrBuffer instanceof Uint8Array) {
    if (fileOrBuffer.byteLength === 0) {
      throw new Error('PDF byte buffer is empty (0 bytes).');
    }
    uint8Data = new Uint8Array(
      fileOrBuffer.buffer.slice(
        fileOrBuffer.byteOffset,
        fileOrBuffer.byteOffset + fileOrBuffer.byteLength
      )
    );
  } else if (fileOrBuffer instanceof ArrayBuffer) {
    if (fileOrBuffer.byteLength === 0) {
      throw new Error('PDF ArrayBuffer is empty (0 bytes).');
    }
    uint8Data = new Uint8Array(fileOrBuffer);
  } else {
    const b = fileOrBuffer as any;
    uint8Data = new Uint8Array(
      b.buffer ? b.buffer.slice(b.byteOffset || 0, (b.byteOffset || 0) + (b.byteLength || b.length)) : b
    );
  }

  let pdfDoc: any;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: uint8Data,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err: any) {
    console.error('PDF document structure load failed:', err);
    throw new Error(`Corrupted or invalid PDF file: ${err?.message || 'Unable to parse PDF structure'}`);
  }

  const numPages = pdfDoc.numPages;
  if (!numPages || numPages === 0) {
    throw new Error('PDF document contains 0 pages.');
  }

  onProgress?.(15, `Inspecting text layers across ${numPages} page(s)...`);

  // Step 1: Read text layer for each page and identify scanned vs readable pages
  const pageEntries: Array<{ pageNumber: number; text: string; isScanned: boolean }> = [];
  let totalTextChars = 0;

  for (let i = 1; i <= numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const textContent = await page.getTextContent();
    let pageText = '';
    let lastY: number | undefined = undefined;

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const currentY = item.transform ? item.transform[5] : undefined;
      if (lastY !== undefined && currentY !== undefined && Math.abs(currentY - lastY) > 4) {
        pageText += '\n';
      } else if (pageText.length > 0 && !pageText.endsWith('\n') && !pageText.endsWith(' ')) {
        pageText += ' ';
      }
      pageText += item.str;
      if (item.hasEOL) {
        pageText += '\n';
      }
      lastY = currentY;
    }

    const meaningfulChars = pageText.replace(/\s+/g, '').length;
    totalTextChars += meaningfulChars;
    // If page has >= 35 characters of text content, it has readable text
    let isScanned = meaningfulChars < 35;
    // A page can have a typed header over a scanned or handwritten body. If the typed text gives no
    // clinical value and the page contains an image, read the page with OCR as well.
    if (!isScanned) {
      const found = parseClinicalText(pageText, i).fields;
      if (!Object.keys(found).some((k) => k !== 'patientName' && k !== 'patientId')) {
        const ops = await page.getOperatorList();
        isScanned = ops.fnArray.some(
          (fn: number) => fn === pdfjsLib.OPS.paintImageXObject || fn === pdfjsLib.OPS.paintInlineImageXObject
        );
      }
    }
    pageEntries.push({ pageNumber: i, text: pageText, isScanned });
  }

  const scannedCount = pageEntries.filter((p) => p.isScanned).length;

  // Step 2: For scanned pages, run OCR using a shared Tesseract worker
  let ocrWorker: any = null;

  if (scannedCount > 0) {
    onProgress?.(25, `Scanned pages detected (${scannedCount} of ${numPages}). Initializing clinical OCR...`);
    try {
      ocrWorker = await Tesseract.createWorker('eng');
    } catch (err) {
      console.warn('Tesseract worker initialization fallback:', err);
    }

    for (let idx = 0; idx < pageEntries.length; idx++) {
      const entry = pageEntries[idx];
      if (!entry.isScanned) continue;

      const pageNum = entry.pageNumber;
      const currentPct = Math.round(25 + ((idx + 1) / numPages) * 60);
      onProgress?.(currentPct, `Running clinical OCR on page ${pageNum} of ${numPages}...`);

      const page = await pdfDoc.getPage(pageNum);
      let pageOcrText = '';

      try {
        if (typeof document !== 'undefined') {
          // Browser environment: render page to canvas
          // About 300 dpi for an A4 page: at a lower size small print and decimal points are misread.
          // The longer side is limited so phones don't run out of memory.
          const size = page.getViewport({ scale: 1.0 });
          const viewport = page.getViewport({
            scale: Math.min(2480 / Math.min(size.width, size.height), 3600 / Math.max(size.width, size.height)),
          });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            await (page.render({ canvasContext: ctx, viewport } as any)).promise;
            const dataUrl = canvas.toDataURL('image/png');
            if (ocrWorker) {
              const res = await ocrWorker.recognize(dataUrl);
              pageOcrText = res.data.text;
            } else {
              const res = await Tesseract.recognize(dataUrl, 'eng');
              pageOcrText = res.data.text;
            }
          }
        } else {
          // Node.js test environment: extract embedded image from operator list
          const ops = await page.getOperatorList();
          for (let j = 0; j < ops.fnArray.length; j++) {
            if (ops.fnArray[j] === pdfjsLib.OPS.paintImageXObject) {
              const objId = ops.argsArray[j][0];
              const img: any = await new Promise((resolve) => page.objs.get(objId, resolve));
              if (img && img.data) {
                const bmp = createBmpFromImageData(img.width, img.height, img.data, img.kind);
                if (bmp) {
                  if (ocrWorker) {
                    const res = await ocrWorker.recognize(bmp);
                    pageOcrText = res.data.text;
                  } else {
                    const res = await Tesseract.recognize(bmp, 'eng');
                    pageOcrText = res.data.text;
                  }
                }
                break;
              }
            }
          }
        }
      } catch (ocrErr: any) {
        console.error(`OCR processing failed on page ${pageNum}:`, ocrErr);
        throw new Error(`OCR processing failed on page ${pageNum}: ${ocrErr?.message || 'Optical character recognition error'}`);
      }

      // keep any typed text the page has, and add what OCR read
      entry.text = entry.text.trim() ? `${entry.text}\n${pageOcrText}` : pageOcrText;
    }

    if (ocrWorker) {
      await ocrWorker.terminate();
    }
  }

  // Step 3: Parse parameters page by page, preserving source page traceability
  onProgress?.(90, 'Aggregating and validating clinical parameters across all pages...');

  const aggregatedFields: ReportFields = {};
  const allParameterDetails: ExtractedParameterDetail[] = [];
  const unmappedSet = new Set<string>();
  let fullAccumulatedText = '';
  const unclearPages: number[] = [];
  let patientName: string | undefined;
  let patientId: string | undefined;
  let summaryNote: string | undefined;
  let reportDate: string | undefined;
  let facilityName: string | undefined;

  for (const entry of pageEntries) {
    fullAccumulatedText += `\n--- Page ${entry.pageNumber} ---\n` + entry.text;
    // a page read with OCR gets the same wrong-unit check as a photo
    const parsedPage = parseClinicalText(entry.text, entry.pageNumber);
    const pageResult = entry.isScanned ? dropOcrValuesWithWrongUnit(parsedPage) : parsedPage;
    if (pageResult.qualityWarning) unclearPages.push(entry.pageNumber);

    if (pageResult.patientName && !patientName) {
      patientName = pageResult.patientName;
    }
    if (pageResult.patientId && !patientId) {
      patientId = pageResult.patientId;
    }
    if (pageResult.summaryNote && !summaryNote) {
      summaryNote = pageResult.summaryNote;
    }
    if (pageResult.reportDate && !reportDate) {
      reportDate = pageResult.reportDate;
    }
    if (pageResult.facilityName && !facilityName) {
      facilityName = pageResult.facilityName;
    }

    if (pageResult.unmappedFields) {
      for (const u of pageResult.unmappedFields) {
        unmappedSet.add(u);
      }
    }

    for (const [key, val] of Object.entries(pageResult.fields)) {
      if ((aggregatedFields as any)[key] === undefined && val !== undefined) {
        (aggregatedFields as any)[key] = val;
      }
    }

    if (pageResult.parameterDetails) {
      for (const pd of pageResult.parameterDetails) {
        // Only keep first occurrence per parameter key to avoid duplicates across pages
        if (!allParameterDetails.some((existing) => existing.fieldKey === pd.fieldKey)) {
          allParameterDetails.push(pd);
        }
      }
    }
  }

  if (patientName && !aggregatedFields.patientName) aggregatedFields.patientName = patientName;
  if (patientId && !aggregatedFields.patientId) aggregatedFields.patientId = patientId;

  // Total count of verified parameters
  const totalExtractedCount = Object.keys(aggregatedFields).filter(
    (k) => k !== 'patientName' && k !== 'patientId'
  ).length;

  onProgress?.(100, `Successfully processed ${numPages} page(s) (${totalExtractedCount} values recognized).`);

  return {
    fields: aggregatedFields,
    extractedCount: totalExtractedCount,
    rawText: fullAccumulatedText,
    patientName: aggregatedFields.patientName,
    patientId: aggregatedFields.patientId,
    reportDate,
    facilityName,
    summaryNote,
    parameterDetails: allParameterDetails,
    unmappedFields: Array.from(unmappedSet),
    pagesProcessed: numPages,
    qualityWarning: unclearPages.length
      ? `Some blood test values on page ${unclearPages.join(', ')} were unclear in the scan and were left out. Upload a clearer scan to include them.`
      : undefined,
  };
}

/**
 * Extract parameters from image file (JPG, PNG, WEBP) using Tesseract.js OCR.
 */
export async function extractFromImage(
  file: File,
  onProgress?: (progress: number, status: string) => void
): Promise<ExtractedReportResult> {
  if (file.size === 0) {
    throw new Error(`Image file "${file.name}" is empty (0 bytes).`);
  }

  try {
    onProgress?.(20, 'Enhancing image for optical recognition...');
    let preprocessed: any = await preprocessImageForOcr(file);

    if (typeof window === 'undefined' && typeof File !== 'undefined' && preprocessed instanceof File) {
      const ab = await preprocessed.arrayBuffer();
      const nodeBuf = (globalThis as any).Buffer;
      preprocessed = nodeBuf ? nodeBuf.from(ab) : ab;
    }

    onProgress?.(45, 'Scanning optical characters (OCR)...');
    const ocrResult = await Tesseract.recognize(preprocessed, 'eng', {
      logger: (m) => {
        if (m.status === 'recognizing text' && m.progress) {
          onProgress?.(45 + Math.round(m.progress * 45), `Recognizing text: ${Math.round(m.progress * 100)}%`);
        }
      },
    });

    onProgress?.(95, 'Extracting and validating clinical parameters...');
    const result = dropOcrValuesWithWrongUnit(parseClinicalText(ocrResult.data.text, 1));
    onProgress?.(100, `Extracted ${result.extractedCount} parameters successfully.`);
    return result;
  } catch (err: any) {
    console.error('Image OCR failed:', err);
    throw new Error(`Image processing failed: ${err?.message || 'Could not process image file'}`);
  }
}

/**
 * Photos and scans only: a lab value whose printed unit is wrong for that test is dropped
 * (read as missing), because OCR that garbles the unit has usually garbled the digits too
 * (a low-resolution photo gave "236 mg/dL" as "216 ng/ar" and ApoA1 "134 mg/dL" as
 * "130 ng/L"). A missing value is filled with a typical value and announced; a wrong one is
 * not. Values with no unit, or a high / low flag before the unit, are kept.
 */
const OCR_UNITS: Partial<Record<keyof ReportFields, string[]>> = {
  totalCholesterol: ['mg/dL', 'mmol/L'],
  hdl: ['mg/dL', 'mmol/L'],
  ldl: ['mg/dL', 'mmol/L'],
  vldl: ['mg/dL', 'mmol/L'],
  triglycerides: ['mg/dL', 'mmol/L'],
  apoB: ['mg/dL', 'g/L'],
  apoA1: ['mg/dL', 'g/L'],
  lpa: ['mg/dL', 'nmol/L'],
  fastingGlucose: ['mg/dL', 'mmol/L'],
  postprandialGlucose: ['mg/dL', 'mmol/L'],
  hsCRP: ['mg/L', 'mg/dL'],
  hba1c: ['%', 'mmol/mol'],
};

export function dropOcrValuesWithWrongUnit(result: ExtractedReportResult): ExtractedReportResult {
  const dropped = new Set<string>();
  for (const d of result.parameterDetails ?? []) {
    const allowed = OCR_UNITS[d.fieldKey as keyof ReportFields];
    if (!allowed || !d.rawSnippet) continue;
    // the first number in the snippet is the result; the token after it is its unit
    const m = d.rawSnippet.match(/(\d+(?:[.,]\d+)?)\s*([^\s\d<>()[\]]{1,12})?/);
    const token = m?.[2];
    if (!token || /^(?:h|l|high|low|\*+|[-–:|.,])$/i.test(token)) continue;
    // HbA1c's "%" often comes out as one stray character ("6.4 A"); the range check guards it
    if (d.fieldKey === 'hba1c' && token.length === 1) continue;
    // OCR spellings: "mmol" / "mmoll" (the "/L" split off or merged) are mmol/L, a bare "mg" is mg/…
    const unit = /^nmol/i.test(token)
      ? 'nmol/L'
      : /^mmol\s*\/?\s*mol/i.test(token)
        ? 'mmol/mol'
        : /^mmol/i.test(token)
          ? 'mmol/L'
          : /^mg$/i.test(token)
            ? allowed[0]
            : cleanUnitString(token);
    if (unit && !allowed.includes(unit)) dropped.add(d.fieldKey);
  }
  if (dropped.size === 0) return result;
  const fields = { ...result.fields } as Record<string, unknown>;
  dropped.forEach((k) => delete fields[k]);
  const checked = (result.parameterDetails ?? []).filter((d) => OCR_UNITS[d.fieldKey as keyof ReportFields]).length;
  const names = (result.parameterDetails ?? []).filter((d) => dropped.has(d.fieldKey)).map((d) => d.parameter);
  const qualityWarning =
    dropped.size >= 3 && dropped.size * 2 >= checked
      ? 'This photo is too unclear to read the blood test results reliably, so they were left out. Upload a sharper photo or the PDF of the report.'
      : `Left out because the photo made them unclear: ${names.join(', ')}. Upload a sharper photo or the PDF to include them.`;
  return {
    ...result,
    qualityWarning,
    fields: fields as ReportFields,
    parameterDetails: (result.parameterDetails ?? []).filter((d) => !dropped.has(d.fieldKey)),
    extractedCount: Math.max(0, result.extractedCount - dropped.size),
  };
}

/**
 * Universal Entry Point: Handles PDF, image (JPG/PNG), or plain text clinical reports.
 */
export async function extractClinicalReport(
  file: File,
  onProgress?: (progress: number, status: string) => void
): Promise<ExtractedReportResult> {
  if (!file) {
    throw new Error('No file provided for report extraction.');
  }

  // 1. Validate file size (detect empty / 0-byte files)
  if (file.size === 0) {
    throw new Error(`The selected file "${file.name}" is empty (0 bytes). Please upload a valid clinical report.`);
  }

  // 2. Validate file type / format
  const fileName = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || fileName.endsWith('.pdf');
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(fileName);
  const isText = file.type === 'text/plain' || fileName.endsWith('.txt');

  if (!isPdf && !isImage && !isText) {
    const ext = fileName.includes('.') ? '.' + fileName.split('.').pop() : 'unknown';
    throw new Error(
      `Unsupported file format "${ext}". Supported formats are PDF, PNG, JPG, JPEG, and TXT.`
    );
  }

  let result: ExtractedReportResult;

  if (isPdf) {
    result = await extractFromPdf(file, onProgress);
  } else if (isImage) {
    result = await extractFromImage(file, onProgress);
  } else {
    // Plain text fallback
    try {
      onProgress?.(40, 'Reading report text...');
      const text = await file.text();
      if (!text || text.trim().length === 0) {
        throw new Error(`Report file "${file.name}" contains no readable text.`);
      }
      onProgress?.(85, 'Extracting clinical values...');
      result = parseClinicalText(text, 1);
      onProgress?.(100, `Extracted ${result.extractedCount} parameters.`);
    } catch (err: any) {
      console.error('Text file read failed:', err);
      if (err instanceof Error) throw err;
      throw new Error(`Failed to read plain text report: ${String(err)}`);
    }
  }

  // Preserve sourceFile, reportDate, and facilityName across all parameterDetails
  if (result && result.parameterDetails) {
    for (const pd of result.parameterDetails) {
      if (!pd.sourceFile) pd.sourceFile = file.name;
      if (!pd.sourceDate && result.reportDate) pd.sourceDate = result.reportDate;
      if (!pd.sourceFacility && result.facilityName) pd.sourceFacility = result.facilityName;
    }
  }

  return result;
}
