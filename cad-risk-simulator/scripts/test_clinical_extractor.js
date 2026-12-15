import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Import clinicalExtractor via tsx or dynamic compile or test directly
async function runTests() {
  console.log('=== Running Clinical Extractor Test Suite ===\n');

  // Let's test parseClinicalText logic directly by importing the transpiled or compiled module
  // Or we can use pdfjs-dist and dynamic import
  const { parseClinicalText } = await import('../src/services/clinicalExtractor.ts');

  let passed = 0;
  let failed = 0;

  function assertEqual(testName, actual, expected) {
    const isDeep = typeof actual === 'object' && actual !== null;
    const match = isDeep
      ? JSON.stringify(actual) === JSON.stringify(expected)
      : actual === expected;

    if (match) {
      console.log(`  ✓ PASS: ${testName} (Got: ${JSON.stringify(actual)})`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${testName} (Expected: ${JSON.stringify(expected)}, Got: ${JSON.stringify(actual)})`);
      failed++;
    }
  }

  // ── TEST 1: Full High-Risk CAD Fixture Extraction ─────────────────────────
  console.log('--- Test 1: Full High-Risk CAD Fixture Extraction ---');
  const fixturePath = path.resolve(__dirname, '../public/fixtures/High_Risk_CAD_Clinical_Report.txt');
  const fixtureText = fs.readFileSync(fixturePath, 'utf-8');
  const res = parseClinicalText(fixtureText);

  assertEqual('Patient Name', res.patientName, 'Rajesh K. Sharma');
  assertEqual('Patient ID', res.patientId, 'CAD-2026-9482');
  assertEqual('Age', res.fields.age, 64);
  assertEqual('Sex', res.fields.sex, 'male');
  assertEqual('Systolic BP', res.fields.systolic, 152);
  assertEqual('Diastolic BP', res.fields.diastolic, 96);
  assertEqual('Heart Rate', res.fields.heartRate, 82);
  assertEqual('BMI', res.fields.bmi, 28.6);
  assertEqual('Total Cholesterol', res.fields.totalCholesterol, 268);
  assertEqual('HDL Cholesterol', res.fields.hdl, 32);
  assertEqual('LDL Cholesterol', res.fields.ldl, 188);
  assertEqual('Triglycerides', res.fields.triglycerides, 220);
  assertEqual('ApoB', res.fields.apoB, 156);
  assertEqual('ApoB/ApoA1 Ratio', res.fields.apoBApoa1Ratio, 1.20);
  assertEqual('Lp(a)', res.fields.lpa, 112);
  assertEqual('hs-CRP', res.fields.hsCRP, 5.6);
  assertEqual('HbA1c', res.fields.hba1c, 6.4);
  assertEqual('Fasting Glucose', res.fields.fastingGlucose, 132);
  assertEqual('CAC Score', res.fields.cac, 620);
  assertEqual('FAI', res.fields.fai, -92);
  assertEqual('Plaque Type', res.fields.plaqueType, 'mixed');
  assertEqual('Plaque Location includes LAD', res.fields.plaqueLocation?.includes('LAD'), true);
  assertEqual('Plaque Location includes RCA', res.fields.plaqueLocation?.includes('RCA'), true);
  assertEqual('Plaque Location includes LCX', res.fields.plaqueLocation?.includes('LCX'), true);
  assertEqual('Stenosis Severity', res.fields.stenosisSeverity, '>70%');

  // ── TEST 2: Reference Range Avoidance ─────────────────────────────────────
  console.log('\n--- Test 2: Reference Range Isolation ---');
  const refRangeText = `
    Total Cholesterol: 210 mg/dL (Reference Range: < 200 mg/dL, Desirable < 150)
    Triglycerides: 175 mg/dL [Biological Ref Interval: < 150 mg/dL]
    HbA1c: 5.9 % (Standard: 4.0 - 5.6 %)
  `;
  const refRes = parseClinicalText(refRangeText);
  assertEqual('Total Cholesterol avoids reference < 200', refRes.fields.totalCholesterol, 210);
  assertEqual('Triglycerides avoids reference < 150', refRes.fields.triglycerides, 175);
  assertEqual('HbA1c avoids standard 4.0 - 5.6', refRes.fields.hba1c, 5.9);

  // ── TEST 3: Deterministic Unit Conversion ─────────────────────────────────
  console.log('\n--- Test 3: Deterministic Unit Conversion ---');
  const siUnitsText = `
    Total Cholesterol: 5.2 mmol/L
    HDL Cholesterol: 1.1 mmol/L
    Triglycerides: 2.1 mmol/L
    Fasting Blood Glucose: 6.5 mmol/L
    Apolipoprotein B: 1.15 g/L
    hs-CRP: 0.35 mg/dL
  `;
  const siRes = parseClinicalText(siUnitsText);
  // 5.2 * 38.67 ≈ 201
  assertEqual('Total Cholesterol mmol/L -> mg/dL', siRes.fields.totalCholesterol, Math.round(5.2 * 38.67));
  // 1.1 * 38.67 ≈ 43
  assertEqual('HDL Cholesterol mmol/L -> mg/dL', siRes.fields.hdl, Math.round(1.1 * 38.67));
  // 2.1 * 88.57 ≈ 186
  assertEqual('Triglycerides mmol/L -> mg/dL', siRes.fields.triglycerides, Math.round(2.1 * 88.57));
  // 6.5 * 18.0182 ≈ 117
  assertEqual('Glucose mmol/L -> mg/dL', siRes.fields.fastingGlucose, Math.round(6.5 * 18.0182));
  // 1.15 g/L * 100 = 115 mg/dL
  assertEqual('ApoB g/L -> mg/dL', siRes.fields.apoB, 115);
  // 0.35 mg/dL * 10 = 3.5 mg/L
  assertEqual('hs-CRP mg/dL -> mg/L', siRes.fields.hsCRP, 3.5);

  // ── TEST 4: Safe Partial Updates (Missing Values Never Fabricated) ─────────
  console.log('\n--- Test 4: Safe Partial Updates & Missing Fields ---');
  const partialText = `
    METROPOLITAN LABS
    Patient: John Doe
    Systolic Blood Pressure: 130 mmHg
    Diastolic Blood Pressure: 84 mmHg
    Total Cholesterol: 195 mg/dL
  `;
  const partialRes = parseClinicalText(partialText);
  assertEqual('Partial Systolic', partialRes.fields.systolic, 130);
  assertEqual('Partial Diastolic', partialRes.fields.diastolic, 84);
  assertEqual('Partial Total Cholesterol', partialRes.fields.totalCholesterol, 195);
  assertEqual('Missing HDL is undefined (never 0)', partialRes.fields.hdl, undefined);
  assertEqual('Missing CAC is undefined (never 0)', partialRes.fields.cac, undefined);
  assertEqual('Missing FAI is undefined (never 0)', partialRes.fields.fai, undefined);
  assertEqual('Missing Triglycerides is undefined', partialRes.fields.triglycerides, undefined);
  assertEqual('Missing hs-CRP is undefined', partialRes.fields.hsCRP, undefined);

  // ── TEST 5: PDF File Parsing via pdfjs-dist ───────────────────────────────
  console.log('\n--- Test 5: Binary PDF Extraction via pdfjs-dist ---');
  const pdfPath = path.resolve(__dirname, '../public/fixtures/High_Risk_CAD_Clinical_Report.pdf');
  const pdfBytes = fs.readFileSync(pdfPath);
  const { extractFromPdf } = await import('../src/services/clinicalExtractor.ts');
  const pdfRes = await extractFromPdf(pdfBytes);

  assertEqual('PDF Patient Name', pdfRes.patientName, 'Rajesh K. Sharma');
  assertEqual('PDF Systolic BP', pdfRes.fields.systolic, 152);
  assertEqual('PDF Diastolic BP', pdfRes.fields.diastolic, 96);
  assertEqual('PDF Total Cholesterol', pdfRes.fields.totalCholesterol, 268);
  assertEqual('PDF HDL', pdfRes.fields.hdl, 32);
  assertEqual('PDF LDL', pdfRes.fields.ldl, 188);
  assertEqual('PDF Triglycerides', pdfRes.fields.triglycerides, 220);
  assertEqual('PDF ApoB', pdfRes.fields.apoB, 156);
  assertEqual('PDF CAC', pdfRes.fields.cac, 620);
  assertEqual('PDF FAI', pdfRes.fields.fai, -92);
  assertEqual('PDF Stenosis', pdfRes.fields.stenosisSeverity, '>70%');

  // ── TEST 6: Sex and age in common Indian lab-report layouts ───────────────
  // Before Dec 2026, combined "Age/Sex : 52 Yrs/F" layouts weren't read, so female
  // patients stayed at the profile default (male).
  console.log('\n--- Test 6: Sex and Age Layouts ---');
  const demographicCases = [
    ['Name : Mrs. Lakshmi R\nAge/Sex : 52 Yrs/F', 'female', 52, 'Lakshmi R'],
    ['Patient Name: Ms. Priya\nAge / Gender : 34 Y / Female', 'female', 34, 'Priya'],
    ['Age/Gender: 45 Years/Female', 'female', 45],
    ['Sex : Female', 'female', undefined],
    ['Gender: FEMALE', 'female', undefined],
    ['Age : 52 Years  Sex : F', 'female', 52],
    ['Sex/Age : F/52', 'female', 52],
    ['Gender/Age : Female / 34 Yrs', 'female', 34],
    ['Age: 52Y/F', 'female', 52],
    ['52 Y / Female', 'female', undefined],
    ['Name: MRS SUNITA DEVI   Age: 58 Yrs', 'female', 58, 'SUNITA DEVI'],
    ['Patient Name : Smt. Kavitha N\nAge : 61 Years', 'female', 61, 'Kavitha N'],
    ['Age/Sex : 47 Yrs/M', 'male', 47],
    ['Patient Name: Mr. Ravi Kumar\nAge: 50', 'male', 50, 'Ravi Kumar'],
    // no sex in the report: must stay unset (never guessed from a doctor's initial)
    ['Age/Sex : 52 Yrs   Ref. By : Dr M Rao', undefined, 52],
    ['Age/Sex : 52 Yrs Ref By: Dr. M. Rao', undefined, 52],
  ];
  for (const [text, sex, age, name] of demographicCases) {
    const r = parseClinicalText(text);
    assertEqual(`Sex for ${JSON.stringify(text)}`, r.fields.sex, sex);
    assertEqual(`Age for ${JSON.stringify(text)}`, r.fields.age, age);
    if (name) assertEqual(`Name for ${JSON.stringify(text)}`, r.fields.patientName, name);
  }

  // more layouts: age in brackets after the name, OCR joining columns with one space
  assertEqual('Bracket age', parseClinicalText('NAME : MR RAJESH KUMAR (52Y/M)').fields.age, 52);
  assertEqual('OCR-joined name', parseClinicalText('Patient Name : Mrs. Deepa S Age/Sex : 39 Yrs/F').fields.patientName, 'Deepa S');
  // OCR often reads the 1 in HbA1c as a lowercase L
  assertEqual('OCR HbAlc', parseClinicalText('HbAlc 6.4 % <5.7').fields.hba1c, 6.4);
  // text PDFs often put two spaces between every word: a double space is not a column break
  assertEqual('PDF double-spaced name', parseClinicalText('Patient  Name  :  Mrs.  Meera  Nair  Age/Sex : 58 Y / F').fields.patientName, 'Meera Nair');
  assertEqual('Name then column', parseClinicalText('Patient Name : Meera Nair        Ward 4').fields.patientName, 'Meera Nair');

  // ── TEST 7: CT stenosis grade and plaque location ─────────────────────────
  // Before Dec 2026 only the first "stenosis" was read and only "50-70"/">70" were
  // understood, so "mixed plaque causing 50-69% stenosis" became 'none', and every vessel
  // named anywhere (even "no significant stenosis") was listed as a plaque location.
  console.log('\n--- Test 7: CT Stenosis and Plaque Location ---');
  const ctCases = [
    ['LAD: proximal segment shows mixed plaque causing 50-69% stenosis.\nLCx and RCA: no significant stenosis.', '50-70%', ['LAD']],
    ['Maximal Stenosis Severity: >70%', '>70%', undefined],
    ['Mid RCA shows 70-99% stenosis with non-calcified plaque.', '>70%', ['RCA']],
    ['Proximal LAD: mild (25-49%) stenosis. LCx normal.', '<50%', ['LAD']],
    ['Impression: CAD-RADS 4A. Severe stenosis of proximal LAD.', '>70%', ['LAD']],
    ['CAD-RADS 3', '50-70%', undefined],
    ['Total occlusion of the mid RCA.', '>70%', ['RCA']],
    ['No significant coronary stenosis. All vessels patent.', 'none', undefined],
    ['Stenosis of 50-69% in the left main.', '50-70%', ['LM']],
    ['LAD: moderately narrowed (50%). RCA: no stenosis.', '50-70%', ['LAD']],
    ['Plaque Location: LAD, LCx', undefined, ['LAD', 'LCX']],
    ['Total Cholesterol 200 mg/dL', undefined, undefined],
  ];
  for (const [text, sev, loc] of ctCases) {
    const r = parseClinicalText(text);
    assertEqual(`Stenosis for ${JSON.stringify(text)}`, r.fields.stenosisSeverity, sev);
    assertEqual(`Location for ${JSON.stringify(text)}`, r.fields.plaqueLocation, loc);
  }

  console.log(`\n===========================================`);
  console.log(`TOTAL PASSED: ${passed}`);
  console.log(`TOTAL FAILED: ${failed}`);
  console.log(`===========================================`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
