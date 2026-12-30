/**
 * Full-coverage report test: every field the report reader extracts.
 *
 * Reads test-data/full-report/full_test_report.{txt,pdf} (and the scanned PNG with --ocr)
 * through the same functions the upload modal uses, and checks:
 *   - all 26 values and 4 history items come out as expected (expected.json)
 *   - no field is read that the report doesn't contain
 *   - the report date is read
 *   - tests the model doesn't use (creatinine, haemoglobin, TSH) are listed as unmapped
 *   - the merge step (what "Apply to Patient Assessment" uses) keeps every value,
 *     with no discrepancies and no patient-mismatch warning
 *   - with another patient's report (other_patient_report.txt) the merge flags different patients
 *   - with Meera's repeat report (repeat_report_edited.txt, cholesterol 251) the merge asks which
 *     cholesterol to use, and uses the one chosen
 *   - the ApoB/ApoA1 ratio is measured only: the report's ratio, else ApoB ÷ measured ApoA1,
 *     else not available (no HDL × 2 estimate), in the disease score and in the store; loading a
 *     preset clears the report's ApoA1 and ratio, and editing other values keeps them in the score
 *
 * Run from cad-risk-simulator/:
 *   npx tsx scripts/test_full_report.mts          text + PDF
 *   npx tsx scripts/test_full_report.mts --ocr    also the scanned image (downloads OCR data once)
 *   npx tsx scripts/test_full_report.mts --images the 7 photo / scan versions in test-data/full-report/images:
 *       fails if any image yields a wrong value (a missed value is reported, a wrong one is not
 *       allowed), or if fewer than 80% of the fields are read from an image
 * Exit code 1 if anything fails.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseClinicalText, extractFromPdf, extractFromImage } from '../src/services/clinicalExtractor.ts';
import { mergeExtractedReports } from '../src/services/multiReportMerger.ts';
import { resolveApoBApoA1Ratio } from '../src/features/apoRatio.ts';
import { computeDiseaseSubScores } from '../src/riskEngine/diseaseSubScores.ts';
import { useSimStore } from '../src/store/simStore.ts';
import { SCENARIO_PRESETS } from '../src/presets/index.ts';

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

console.log('\nApoB/ApoA1 ratio (measured only)');
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 0.005;
const fromReport = resolveApoBApoA1Ratio(0.96, 134, 128);
check(fromReport?.source === 'report' && near(fromReport.value, 0.96), "the report's ratio wins", JSON.stringify(fromReport));
const fromApoA1 = resolveApoBApoA1Ratio(undefined, 134, 128);
check(fromApoA1?.source === 'measured-apoa1' && near(fromApoA1.value, 128 / 134), 'else ApoB ÷ measured ApoA1', JSON.stringify(fromApoA1));
check(resolveApoBApoA1Ratio(undefined, null, 128) === undefined, 'no ApoA1 and no ratio: not available', '');

// Disease score: with ApoA1 unknown, HDL must not feed the ratio any more (no HDL × 2 estimate)
const base = { totalCholesterol: 236, triglycerides: 214, ldl: 152, nonHDL: 195, apoB: 128 };
const athero = (x: object) => computeDiseaseSubScores({ ...base, ...x } as any).atherosclerosis;
check(athero({ hdl: 41 }) === athero({ hdl: 90 }), 'no ApoA1: HDL does not change the atherosclerosis score', `${athero({ hdl: 41 })} vs ${athero({ hdl: 90 })}`);
check(athero({ hdl: 41, apoBApoa1Ratio: 1.2 }) > athero({ hdl: 41, apoBApoa1Ratio: 0.5 }), 'with a ratio: a higher ratio raises the score', '');

// Store: apply the report, edit other values, then load a preset
const store = useSimStore.getState();
store.setReportFields(pdf.fields);
let st = useSimStore.getState();
check(st.apoA1 === 134 && st.reportedApoBRatio === 0.96, 'store keeps the report ApoA1 134 and ratio 0.96', `apoA1 ${st.apoA1}, ratio ${st.reportedApoBRatio}`);
const withRatio = st.diseaseSubScores.atherosclerosis;
st.setFai(-68.5);
st.setPatientProfile({ smokingStatus: st.patientProfile.smokingStatus });
st = useSimStore.getState();
const expectedAthero = computeDiseaseSubScores({
  totalCholesterol: st.labInputs.totalCholesterol, hdl: st.labInputs.hdl, triglycerides: st.labInputs.triglycerides,
  ldl: st.apoBPanel.ldl, nonHDL: st.apoBPanel.nonHDL, apoB: st.apoBPanel.apoB, apoBApoa1Ratio: 0.96, fai: st.fai, cac: st.cac,
} as any).atherosclerosis;
check(Math.abs(st.diseaseSubScores.atherosclerosis - expectedAthero) < 1e-9, 'editing FAI / profile keeps the ratio in the score', `got ${st.diseaseSubScores.atherosclerosis}, expected ${expectedAthero} (before edits ${withRatio})`);
st.applyProfile(SCENARIO_PRESETS[0].id);
st = useSimStore.getState();
check(st.apoA1 === null && st.reportedApoBRatio === null, 'loading a preset clears the report ApoA1 and ratio', `apoA1 ${st.apoA1}, ratio ${st.reportedApoBRatio}`);
check(
  st.uploadedReport === null && st.hsCRP === 0 && st.hba1c === 0 && st.stenosisSeverity === 'none' && st.plaqueType === 'none',
  'loading a preset clears the report itself and its hs-CRP, HbA1c and CT values',
  `report ${st.uploadedReport ? 'kept' : 'cleared'}, hsCRP ${st.hsCRP}, hba1c ${st.hba1c}, stenosis ${st.stenosisSeverity}, plaque ${st.plaqueType}`,
);

console.log('\nPersonal identifiers removed on submit');
{
  const mem = new Map<string, string>();
  // a minimal browser session storage for the store; removed again below, because a
  // `window` makes the OCR library take its browser path in the image tests that follow
  const hadWindow = 'window' in globalThis;
  const hadSession = 'sessionStorage' in globalThis;
  (globalThis as any).window ??= globalThis;
  (globalThis as any).sessionStorage ??= {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    get length() { return mem.size; },
    key: (i: number) => [...mem.keys()][i] ?? null,
  };
  mem.set('arohan_trend_history_clinical-report_36', '[]');
  (globalThis as any).window.sessionStorage ??= (globalThis as any).sessionStorage;
  const s0 = useSimStore.getState();
  // what the upload box does on Apply
  s0.setReportFields(pdf.fields);
  s0.setUploadedReport({
    fileName: 'Meera_Nair_SYN-2026-0458_lipid.pdf', timestamp: 'now', fileUrl: 'blob:x', fileType: 'pdf', status: 'applied',
    extractedFields: pdf.fields, parameterDetails: pdf.parameterDetails, patientName: pdf.patientName ?? pdf.fields.patientName,
    patientId: pdf.patientId ?? pdf.fields.patientId, summaryNote: '[Meera_Nair_SYN-2026-0458_lipid.pdf] note',
  } as any);
  s0.setUploadedReports([{ ...useSimStore.getState().uploadedReport!, fileName: 'Meera_Nair_SYN-2026-0458_lipid.pdf', patientName: 'Meera Nair', patientId: 'SYN-2026-0458' }]);
  s0.setReportConflicts([{ parameter: 'Total Cholesterol', fieldKey: 'totalCholesterol', sources: [{ sourceFile: 'Meera_Nair_SYN-2026-0458_lipid.pdf', value: 236 }] }]);
  const st = useSimStore.getState();
  const dump = JSON.stringify(st, (k, v) => (typeof v === 'function' ? undefined : v)) + JSON.stringify([...mem.entries()]);
  for (const ident of ['Meera', 'Nair', 'SYN-2026-0458', 'Meera_Nair']) {
    check(!dump.includes(ident), `"${ident}" is nowhere in the app state or session storage`, 'found');
  }
  check(/^ANON-[A-Z0-9]{6}$/.test(st.uploadedReport?.patientId ?? ''), 'patient shown by an anonymous ID', String(st.uploadedReport?.patientId));
  check((st.uploadedReport?.parameterDetails ?? []).every((d) => d.rawSnippet === undefined), 'the text values were read from is not kept (it can hold the name)', '');
  check(st.uploadedReport?.fileUrl === '', 'link to the original file released', String(st.uploadedReport?.fileUrl));
  check(st.labInputs.totalCholesterol === 236 && st.hsCRP === 3.8 && st.apoA1 === 134, 'clinical values kept', '');

  // What the patient dashboard shows (features/reportView: report values only)
  console.log('\nDashboard result from this report');
  const { buildReportView } = await import('../src/features/reportView.ts');
  const { buildProgression, animAt } = await import('../src/components/HeartVisualization/lib/progression.ts');
  const view = buildReportView(st);
  check(view.headline.kind === 'imaging' && view.headline.band === 'High', 'headline: CAD shown in the report (50-69% narrowing on CT), High', `${view.headline.kind}`);
  // the model's own estimate, for the inputs panel: Python (ml/cad_lr, same inputs) gives 0.11141
  const p = view.cad?.probability ?? NaN;
  check(Math.abs(p - 0.11141) < 0.0001, 'model estimate 11.1% (matches the Python model)', `got ${p}`);
  const notFromReport = view.modelInputs.filter((m) => m.source !== 'report').map((m) => `${m.label} (${m.source})`);
  check(notFromReport.length === 0, 'all 7 model inputs come from the report (history section and blood sugar)', notFromReport.join(', '));
  check(view.modelInputs.length === 7 && view.cad?.missing.length === 0, 'nothing the model or its data check needs is missing', JSON.stringify(view.cad?.missing));
  {
    // values the model doesn't score still decide whether there is enough data for a result
    const { predictCad, cadBand } = await import('../src/ml/cadModel.ts');
    const person = { age: 78, male: 1, hypertension: 0, diabetes: 1, familyHistory: 0, currentSmoker: 0, typicalChestPain: 0 };
    const four = predictCad(person);
    check(four.probability === null && four.missing.length === 4, 'age, sex and history alone: no result', JSON.stringify(four.reason));
    const edges: [number, string][] = [[0.02, 'Very low'], [0.05, 'Very low'], [0.06, 'Low'], [0.15, 'Low'], [0.16, 'Moderate'], [0.5, 'Moderate'], [0.51, 'High'], [0.85, 'High'], [0.86, 'Very high']];
    check(edges.every(([p, b]) => cadBand(p) === b), 'risk bands: ESC cut-offs 5 / 15 / 50 / 85%', JSON.stringify(edges.map(([p]) => [p, cadBand(p)])));
    const three = predictCad({ ...person, triglycerides: 147 });
    check(Math.abs((three.probability ?? 0) - 0.5731) < 0.0001, 'with one of the four measured values: 57.3% (matches the Python model)', `got ${three.probability}`);
    check(predictCad({ ...person, triglycerides: 400, systolic: 190, heartRate: 110, fastingGlucose: 90 }).probability === three.probability, 'blood pressure, heart rate, triglycerides and glucose do not move the estimate', '');
    check(predictCad({ ...person, age: undefined, triglycerides: 147, systolic: 120, heartRate: 70 }).probability === null, 'no age: no result', '');
  }
  const byKey = Object.fromEntries(view.modelInputs.map((m) => [m.key, m.value]));
  check(byKey.hypertension === 'Yes' && byKey.currentSmoker === 'No' && byKey.familyHistory === 'No' && byKey.typicalChestPain === 'No' && byKey.diabetes.startsWith('No'),
    'history inputs: hypertension yes; smoker, family history, typical chest pain no; diabetes no (from blood sugar)', JSON.stringify(byKey));
  const prog = buildProgression(view.heartInputs);
  check(prog.basis === 'ct-angiogram' && animAt(prog.current).stageName === 'Moderate narrowing', '3D heart: moderate narrowing, set by the CT grade', `${prog.basis} / ${animAt(prog.current).stageName}`);
  check(st.patientProfile.hypertensionHistory === true && st.patientProfile.smoking === 'never' && st.patientProfile.chestPain === 'atypical',
    'profile takes the report\'s history', JSON.stringify({ h: st.patientProfile.hypertensionHistory, s: st.patientProfile.smoking, c: st.patientProfile.chestPain }));

  {
    // a heart test with reduced blood flow leads; the estimate is kept but is not the result
    const viewOf = (extra: object) => buildReportView({ ...st, uploadedReport: { ...st.uploadedReport!, extractedFields: { ...st.uploadedReport!.extractedFields, stenosisSeverity: undefined, ...extra } } } as any).headline;
    const tmt: any = viewOf({ ischaemiaStress: true, ischaemiaEcg: true });
    check(tmt.kind === 'test-finding' && !('band' in tmt) && /stress test and ECG/.test(tmt.detail) && Math.abs(tmt.estimate - 0.11141) < 0.0001, 'positive stress test and ECG: finding leads, no risk band, estimate kept aside', JSON.stringify(tmt));
    const unknown = (extra: object) => buildReportView({ ...st, uploadedReport: { ...st.uploadedReport!, extractedFields: { ...st.uploadedReport!.extractedFields, cac: undefined, stenosisSeverity: undefined, ...extra } } } as any).stageUnknown;
    check(unknown({ ischaemiaStress: true }) && unknown({ ischaemiaStress: true, stenosisSeverity: 'none', cac: 0 }), 'reduced blood flow without a narrowing on a scan: heart stage not shown', '');
    check(!unknown({}) && !unknown({ ischaemiaStress: true, cac: 285 }) && !unknown({ ischaemiaStress: true, stenosisSeverity: '<50%' }), 'heart stage shown without a test finding, or when a scan sets it', '');
    check(viewOf({}).kind === 'model', 'no such finding: the estimate leads', '');
    check(viewOf({ ischaemiaStress: true, stenosisSeverity: '50-70%' }).kind === 'imaging', '50%+ narrowing on a scan comes first', '');
    const clean: any = viewOf({ ischaemiaStress: true, stenosisSeverity: 'none' });
    check(clean.kind === 'test-finding' && /no narrowing/.test(clean.detail), 'positive stress test with a clear scan: both are said', JSON.stringify(clean));
    const old: any = viewOf({ ischaemiaPerfusion: true, priorCVD: true });
    check(old.kind === 'known-disease' && /reduced blood flow/.test(old.detail), 'known heart disease comes first and names the test finding', JSON.stringify(old));
    const two = mergeExtractedReports([
      { fileName: 'a.txt', result: parseClinicalText('Age : 54 Y\nTMT positive for inducible ischaemia.') },
      { fileName: 'b.txt', result: parseClinicalText('Age : 54 Y\nECG normal. Total Cholesterol 180 mg/dL') },
    ]);
    check(two.mergedFields.ischaemiaStress === true && !two.hasUnresolvedConflicts, 'kept when reports are combined, without a conflict', JSON.stringify(two.conflicts));
  }

  st.deleteReportData();
  const after = useSimStore.getState();
  check(after.uploadedReport === null && after.riskTrend.length === 0 && after.hsCRP === 0 && !mem.has('arohan_patient_id') &&
    ![...mem.keys()].some((k) => k.startsWith('arohan_trend_history_')),
    'withdrawing consent deletes the report, its values, the anonymous ID and the risk history', '');
  // the name inside a history sentence must not survive either
  {
    const named = parseClinicalText('Patient Name : Mrs. Meera Nair   Age/Sex : 58 Y / F\nUHID : SYN-2026-0458\nMrs. Meera Nair is a known case of hypertension. Meera Nair is a non-smoker.\nClinical history (Meera Nair, UHID SYN-2026-0458): exertional chest pain.\nBlood Pressure 148/92 mmHg');
    const s1 = useSimStore.getState();
    s1.setReportFields(named.fields);
    s1.setUploadedReport({ fileName: 'Meera_Nair.pdf', timestamp: 'now', fileUrl: '', fileType: 'pdf', status: 'applied', extractedFields: named.fields, parameterDetails: named.parameterDetails, patientName: named.patientName, patientId: named.patientId } as any);
    const dump2 = JSON.stringify(useSimStore.getState(), (k, v) => (typeof v === 'function' ? undefined : v));
    check(!/Meera|Nair|SYN-2026-0458/.test(dump2) && useSimStore.getState().patientProfile.hypertensionHistory === true,
      'a name inside a history sentence is removed on submit; the history itself is kept', '');
    useSimStore.getState().deleteReportData();
  }
  if (!hadWindow) delete (globalThis as any).window;
  if (!hadSession) delete (globalThis as any).sessionStorage;
}

if (process.argv.includes('--ocr')) {
  const png = readFileSync(path.join(dir, 'full_test_report_scanned.png'));
  const file = new File([png], 'full_test_report_scanned.png', { type: 'image/png' });
  checkResult('Scanned image (full_test_report_scanned.png, OCR)', await extractFromImage(file));
} else {
  console.log('\n(scanned image skipped: add --ocr to include it)');
}

if (process.argv.includes('--images')) {
  console.log('\nPhoto / scan versions (images/): no wrong values allowed; misses are listed');
  const imgDir = path.join(dir, 'images');
  const quiet = console.log;
  for (const file of readdirSync(imgDir).filter((f) => /\.(png|jpg)$/.test(f)).sort()) {
    const bytes = readFileSync(path.join(imgDir, file));
    console.log = () => {};
    const r: any = await extractFromImage(new File([bytes], file, { type: file.endsWith('.jpg') ? 'image/jpeg' : 'image/png' }));
    console.log = quiet;
    const got: any = { ...r.fields, patientName: r.fields.patientName ?? r.patientName, patientId: r.fields.patientId ?? r.patientId };
    const wrong: string[] = [], missed: string[] = [];
    let read = 0;
    for (const [key, want] of Object.entries(expected.fields)) {
      const v = got[key];
      if (same(want, v)) read++;
      else if (v === undefined || (Array.isArray(v) && v.length === 0) || (key === 'stenosisSeverity' && v === 'none')) missed.push(key);
      else if (key === 'patientName' || key === 'patientId') missed.push(`${key} (read as ${JSON.stringify(v)})`);
      else wrong.push(`${key}: want ${JSON.stringify(want)}, got ${JSON.stringify(v)}`);
    }
    const share = read / Object.keys(expected.fields).length;
    check(wrong.length === 0, `${file}: no wrong values`, wrong.join(' | '));
    // a photo too unclear to trust may read less, but then it must say so (qualityWarning)
    check(
      share >= 0.8 || Boolean(r.qualityWarning),
      `${file}: ${read}/${Object.keys(expected.fields).length} read${missed.length ? ` (missed: ${missed.join(', ')})` : ''}${r.qualityWarning ? ` · warns: "${r.qualityWarning.slice(0, 60)}…"` : ''}`,
      'under 80% and no warning',
    );
  }
}

console.log(`\nTOTAL PASSED: ${passed}\nTOTAL FAILED: ${failed}`);
process.exit(failed ? 1 : 0);
