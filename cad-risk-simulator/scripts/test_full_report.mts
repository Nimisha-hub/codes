/**
 * Full-coverage report test: every field the report reader extracts.
 *
 * Reads test-data/full-report/full_test_report.{txt,pdf} (and the scanned PNG with --ocr)
 * through the same functions the upload modal uses, and checks:
 *   - all 25 fields come out with the expected value (expected.json)
 *   - no field is read that the report doesn't contain
 *   - the report date is read
 *   - tests the model doesn't use (creatinine, haemoglobin, TSH) are listed as unmapped
 *   - the merge step (what "Apply to Patient Assessment" uses) keeps every value,
 *     with no discrepancies and no patient-mismatch warning
 *   - with another patient's report (other_patient_report.txt) the merge flags different patients
 *   - with Meera's repeat report (repeat_report_edited.txt, cholesterol 251) the merge asks which
 *     cholesterol to use, and uses the one chosen
 *
 * Run from cad-risk-simulator/:
 *   npx tsx scripts/test_full_report.mts          text + PDF
 *   npx tsx scripts/test_full_report.mts --ocr    also the scanned image (downloads OCR data once)
 * Exit code 1 if anything fails.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseClinicalText, extractFromPdf, extractFromImage } from '../src/services/clinicalExtractor.ts';
import { mergeExtractedReports } from '../src/services/multiReportMerger.ts';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-data', 'full-report');
const expected = JSON.parse(readFileSync(path.join(dir, 'expected.json'), 'utf8')) as {
  fields: Record<string, unknown>;
  unmapped: string[];
  reportDate: string;
};

let passed = 0;
let failed = 0;
const check = (ok: boolean, label: string, detail = '') => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${ok || !detail ? '' : '  ->  ' + detail}`);
};

function same(want: unknown, got: unknown): boolean {
  if (Array.isArray(want)) return Array.isArray(got) && [...got].sort().join(',') === [...want].sort().join(',');
  if (typeof want === 'number') return typeof got === 'number' && Math.abs(got - want) < 1e-6;
  return got === want;
}

function checkResult(label: string, r: any) {
  console.log(`\n${label}`);
  const fields = { ...r.fields, patientName: r.fields.patientName ?? r.patientName, patientId: r.fields.patientId ?? r.patientId };
  for (const [key, want] of Object.entries(expected.fields)) {
    check(same(want, fields[key]), `${key} = ${JSON.stringify(want)}`, `got ${JSON.stringify(fields[key])}`);
  }
  const extra = Object.keys(r.fields).filter((k) => !(k in expected.fields) && r.fields[k] !== undefined);
  check(extra.length === 0, 'no fields read that the report does not contain', extra.map((k) => `${k}=${JSON.stringify(r.fields[k])}`).join(', '));
  check(r.reportDate === expected.reportDate, `report date = ${expected.reportDate}`, `got ${JSON.stringify(r.reportDate)}`);
  const unmapped: string[] = r.unmappedFields ?? [];
  for (const name of expected.unmapped) {
    check(unmapped.some((u) => u.toLowerCase().includes(name.toLowerCase())), `"${name}" listed as not used by the model`, `unmapped: ${JSON.stringify(unmapped)}`);
  }
  return r;
}

function checkMerge(fileName: string, r: any) {
  console.log(`\nMerge step for ${fileName} (what Apply uses)`);
  const m = mergeExtractedReports([{ fileName, result: r, reportDate: r.reportDate, facilityName: r.facilityName }]);
  for (const [key, want] of Object.entries(expected.fields)) {
    if (key === 'patientName' || key === 'patientId') continue;
    check(same(want, (m.mergedFields as any)[key]), `merged ${key}`, `got ${JSON.stringify((m.mergedFields as any)[key])}`);
  }
  check(m.patientName === expected.fields.patientName, 'merged patient name', `got ${JSON.stringify(m.patientName)}`);
  check(m.conflicts.length === 0 && !m.hasUnresolvedConflicts, 'no discrepancies', JSON.stringify(m.conflicts.map((c) => c.fieldKey)));
  check(m.patientMismatch.length === 0, 'no different-patient warning', JSON.stringify(m.patientMismatch));
}

const text = readFileSync(path.join(dir, 'full_test_report.txt'), 'utf8');
checkResult('Text report (full_test_report.txt)', parseClinicalText(text));

const pdf = checkResult('PDF report (full_test_report.pdf)', await extractFromPdf(new Uint8Array(readFileSync(path.join(dir, 'full_test_report.pdf')))));
checkMerge('full_test_report.pdf', pdf);

console.log('\nTwo reports together');
const other = parseClinicalText(readFileSync(path.join(dir, 'other_patient_report.txt'), 'utf8'));
const mixed = mergeExtractedReports([
  { fileName: 'full_test_report.pdf', result: pdf },
  { fileName: 'other_patient_report.txt', result: other },
]);
check(mixed.patientMismatch.length >= 2, 'another patient\'s report: different name and sex flagged', JSON.stringify(mixed.patientMismatch));

const repeat = parseClinicalText(readFileSync(path.join(dir, 'repeat_report_edited.txt'), 'utf8'));
const pair = [
  { fileName: 'full_test_report.pdf', result: pdf },
  { fileName: 'repeat_report_edited.txt', result: repeat },
];
const unresolved = mergeExtractedReports(pair);
check(unresolved.patientMismatch.length === 0, 'repeat report: same patient, no different-patient warning', JSON.stringify(unresolved.patientMismatch));
check(
  unresolved.conflicts.length === 1 && unresolved.conflicts[0].fieldKey === 'totalCholesterol' && unresolved.hasUnresolvedConflicts,
  'repeat report: total cholesterol 236 vs 251 flagged, nothing else',
  JSON.stringify(unresolved.conflicts.map((c) => c.fieldKey)),
);
check(unresolved.mergedFields.totalCholesterol === undefined, 'repeat report: no cholesterol used until one is chosen', `got ${unresolved.mergedFields.totalCholesterol}`);
const chosen = mergeExtractedReports(pair, { totalCholesterol: 1 });
check(chosen.mergedFields.totalCholesterol === 251 && !chosen.hasUnresolvedConflicts, 'repeat report: chosen value 251 used', `got ${chosen.mergedFields.totalCholesterol}`);
check(chosen.mergedFields.ldl === 152 && chosen.mergedFields.hdl === 41, 'repeat report: other values kept', `ldl ${chosen.mergedFields.ldl}, hdl ${chosen.mergedFields.hdl}`);

if (process.argv.includes('--ocr')) {
  const png = readFileSync(path.join(dir, 'full_test_report_scanned.png'));
  const file = new File([png], 'full_test_report_scanned.png', { type: 'image/png' });
  checkResult('Scanned image (full_test_report_scanned.png, OCR)', await extractFromImage(file));
} else {
  console.log('\n(scanned image skipped: add --ocr to include it)');
}

console.log(`\nTOTAL PASSED: ${passed}\nTOTAL FAILED: ${failed}`);
process.exit(failed ? 1 : 0);
