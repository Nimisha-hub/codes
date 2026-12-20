/**
 * Heart test reports: CT coronary angiography, calcium score, cardiac MRI, echo, ECG,
 * treadmill test, invasive angiogram and carotid Doppler (test-data/imaging-reports).
 *
 * Each report is read as a text PDF and as a phone photo (OCR), through the same function
 * the upload box uses, then applied to the store the way "Apply" does. Checks:
 *   - every expected value is read, with the right value
 *   - nothing else is read (no carotid plaque as coronary narrowing, no PR interval as heart rate)
 *   - the heart animation's stage today (expected.json "heartStage")
 *   - whether the CAD model gives a result: it needs the report's values, not the demo
 *     patient's, so an imaging-only report gives none ("modelResult")
 *
 * Run from cad-risk-simulator/ (the photos need OCR data: eng.traineddata, downloaded once):
 *   npx tsx scripts/test_imaging_reports.mts            all 36 files (about a minute)
 *   npx tsx scripts/test_imaging_reports.mts --pdf      the text PDFs only (fast)
 * Exit code 1 if anything fails.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractClinicalReport } from '../src/services/clinicalExtractor.ts';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-data', 'imaging-reports');
const expected: Record<string, { kind: string; fields: Record<string, unknown>; heartStage: string | null; modelResult: boolean | null; note?: string }> =
  JSON.parse(readFileSync(path.join(dir, 'expected.json'), 'utf8'));
const pdfOnly = process.argv.includes('--pdf');
const files = readdirSync(dir).filter((f) => expected[f] && (!pdfOnly || f.endsWith('.pdf'))).sort();
const IGNORED = new Set(['patientName', 'patientId']);

let failed = 0;
const fail = (f: string, msg: string) => { failed++; console.log(`  ✗ ${f}: ${msg}`); };
const same = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? [...a].sort().join() === [...b].sort().join()
  : typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.6 : a === b;

// 1. reading
const quiet = { log: console.log, warn: console.warn, error: console.error };
const results: Record<string, any> = {};
console.log(`Reading ${files.length} heart test reports`);
for (const f of files) {
  const type = f.endsWith('.pdf') ? 'application/pdf' : f.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  console.log = console.warn = console.error = () => {};
  try {
    results[f] = await extractClinicalReport(new File([readFileSync(path.join(dir, f))], f, { type }));
  } catch (e: any) {
    results[f] = { error: String(e?.message ?? e) };
  } finally {
    Object.assign(console, quiet);
  }
  const want = expected[f].fields;
  const got = results[f].fields ?? {};
  const before = failed;
  if (results[f].error) fail(f, results[f].error);
  for (const [k, v] of Object.entries(want)) {
    if (!(k in got)) fail(f, `${k} not read (is ${JSON.stringify(v)})`);
    else if (!same(got[k], v)) fail(f, `${k} read as ${JSON.stringify(got[k])}, is ${JSON.stringify(v)}`);
  }
  for (const k of Object.keys(got)) if (!IGNORED.has(k) && !(k in want)) fail(f, `${k} read as ${JSON.stringify(got[k])} but the report doesn't give it`);
  if (failed === before) console.log(`  ✓ ${f}: ${Object.keys(want).length} values`);
}

// 2. the app: apply each report to a fresh store, then the heart stage and the CAD model
const mem = new Map<string, string>();
(globalThis as any).window = globalThis; // the store keeps the anonymous ID in session storage
(globalThis as any).sessionStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k), get length() { return mem.size; }, key: (i: number) => [...mem.keys()][i] ?? null,
};
const { useSimStore } = await import('../src/store/simStore.ts');
const { cadFromStore, AGE_FROM_RANGE } = await import('../src/ml/cadModel.ts');
const { buildProgression, animAt } = await import('../src/components/HeartVisualization/lib/progression.ts');
const initial = useSimStore.getState();

console.log('\nHeart stage and model after Apply');
for (const f of files) {
  const exp = expected[f];
  const r = results[f];
  if (r.error || !Object.keys(r.fields ?? {}).length) {
    if (exp.heartStage !== null) fail(f, 'nothing to apply');
    else console.log(`  ✓ ${f}: no clinical values, nothing to apply`);
    continue;
  }
  useSimStore.setState(initial, true);
  const s0 = useSimStore.getState();
  s0.setReportFields(r.fields);
  s0.setUploadedReport({ fileName: f, timestamp: 'now', fileUrl: '', fileType: 'pdf', status: 'applied', extractedFields: r.fields, parameterDetails: r.parameterDetails } as any);
  const s: any = useSimStore.getState();
  const x = s.uploadedReport?.extractedFields;
  const cad = cadFromStore(s);
  // the inputs HeartVisualizationPage gives the animation
  const prog = buildProgression({
    age: x?.age ?? AGE_FROM_RANGE[s.patientProfile.ageRange], sex: s.patientProfile.sex, systolic: s.params.systolic, diastolic: s.params.diastolic,
    totalCholesterol: s.labInputs.totalCholesterol, hdl: s.labInputs.hdl, triglycerides: s.labInputs.triglycerides,
    ldl: x?.ldl ?? (s.apoBPanel.friedewaldValid ? s.apoBPanel.ldl : undefined), apoB: s.apoBPanel.apoB, lpa: s.labInputs.lpa,
    hsCRP: x?.hsCRP, hba1c: x?.hba1c, fastingGlucose: x?.fastingGlucose, smoking: s.patientProfile.smoking, activity: s.patientProfile.activity,
    dietAlcohol: s.patientProfile.dietAlcohol, diabetes: s.patientProfile.diabetes, familyHistoryCAD: s.patientProfile.familyHistoryCAD,
    hypertensionHistory: s.patientProfile.hypertensionHistory, priorCVD: s.patientProfile.priorCVD, statinTherapy: s.patientProfile.statinTherapy,
    cac: s.cac, fai: s.fai, stenosisSeverity: s.stenosisSeverity, cadProbability: cad.probability ?? undefined,
  });
  const stage = animAt(prog.current).stageName;
  const before = failed;
  if (stage !== exp.heartStage) fail(f, `heart shows "${stage}" (${prog.basis}), expected "${exp.heartStage}"`);
  if ((cad.probability !== null) !== exp.modelResult)
    fail(f, `model ${cad.probability === null ? `gave no result (${cad.reason})` : `gave ${Math.round(cad.probability * 100)}%`}, expected ${exp.modelResult ? 'a result' : 'none'}`);
  // no demo value may reach the model unannounced: anything the report lacks is listed as assumed
  for (const k of ['systolic', 'heartRate', 'triglycerides'] as const) {
    if (r.fields[k] === undefined && !cad.filled.some((q: any) => q.key === k)) fail(f, `${k} not in the report but not listed as assumed`);
  }
  if (failed === before) console.log(`  ✓ ${f}: ${stage}${cad.probability === null ? ', no model result' : `, model ${Math.round(cad.probability * 100)}%`}`);
}

console.log(failed ? `\n${failed} FAILED` : '\nAll passed');
process.exit(failed ? 1 : 0);
