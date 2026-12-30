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
  const { parseClinicalText, dropOcrValuesWithWrongUnit } = await import('../src/services/clinicalExtractor.ts');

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
  // ApoA1 (measured): mg/dL, g/L, short and roman-numeral names; never read from a ratio line
  assertEqual('ApoA1 mg/dL', parseClinicalText('Apolipoprotein A1    145   mg/dL   110 - 180').fields.apoA1, 145);
  assertEqual('ApoA1 g/L', parseClinicalText('Apolipoprotein A1    1.45   g/L   1.1 - 1.8').fields.apoA1, 145);
  assertEqual('Apo A1 short', parseClinicalText('Apo A1 : 132 mg/dL').fields.apoA1, 132);
  assertEqual('APO A-I spaced roman', parseClinicalText('APO A-I     128   mg/dL').fields.apoA1, 128);
  assertEqual('ApoA-I roman', parseClinicalText('ApoA-I 126 mg/dL').fields.apoA1, 126);
  const ratioOnly = parseClinicalText('ApoB / ApoA-1 Ratio   0.96   < 0.8');
  assertEqual('ratio line: no ApoA1', ratioOnly.fields.apoA1, undefined);
  assertEqual('ratio line: ratio read', ratioOnly.fields.apoBApoa1Ratio, 0.96);
  const allThree = parseClinicalText('Apolipoprotein B 128 mg/dL\nApolipoprotein A1 140 mg/dL\nApo B/Apo A1 Ratio 0.91');
  assertEqual('ApoB + ApoA1 + ratio: ApoA1', allThree.fields.apoA1, 140);
  assertEqual('ApoB + ApoA1 + ratio: ApoB', allThree.fields.apoB, 128);
  assertEqual('ApoB + ApoA1 + ratio: ratio', allThree.fields.apoBApoa1Ratio, 0.91);
  assertEqual('OCR "Apolipoprotein Al"', parseClinicalText('Apolipoprotein Al 134 mg/dL 110 - 180').fields.apoA1, 134);
  // Lp(a) must not be read from an ApoA1 line ("Apo-lipoprotein A1")
  const apoThenLpa = parseClinicalText('Apolipoprotein A1 134 mg/dL 110 - 180\nLipoprotein (a) 62 mg/dL < 30');
  assertEqual('ApoA1 line then Lp(a): Lp(a)', apoThenLpa.fields.lpa, 62);
  assertEqual('ApoA1 line only: no Lp(a)', parseClinicalText('Apolipoprotein A1 134 mg/dL').fields.lpa, undefined);
  assertEqual('Lp(a) short form', parseClinicalText('Lp(a) 48 mg/dL').fields.lpa, 48);
  assertEqual('Lipoprotein(a) no space', parseClinicalText('Lipoprotein(a)  55 mg/dL').fields.lpa, 55);
  assertEqual('ApoB line: no ApoA1', parseClinicalText('Apolipoprotein B 128 mg/dL').fields.apoA1, undefined);
  // Report photos / scans: OCR slips that must not turn into wrong values
  assertEqual('OCR dropped decimal: HbA1c "59 %" is 5.9', parseClinicalText('HbA1c (Glycosylated Hb) 59 % <5.7').fields.hba1c, 5.9);
  assertEqual('HbA1c with no unit is not guessed', parseClinicalText('HbA1c 59').fields.hba1c, undefined);
  assertEqual('HbA1c 48 mmol/mol converted', parseClinicalText('HbA1c 48 mmol/mol (< 42)').fields.hba1c, 6.5);
  assertEqual('leading zero "03 mg/dL" is 0.3 mg/dL (3 mg/L)', parseClinicalText('hs-CRP 03 mg/dL (<0.3)').fields.hsCRP, 3);
  assertEqual('OCR space in "hs -CRP"', parseClinicalText('hs -CRP 3.8 mg/L < 1.0').fields.hsCRP, 3.8);
  const ldlOnly = parseClinicalText('LDL cholesterol 3.9 mmol/L (<3.0)');
  assertEqual('LDL-only report: no total cholesterol', ldlOnly.fields.totalCholesterol, undefined);
  assertEqual('LDL-only report: LDL read', ldlOnly.fields.ldl, 151);
  const unreadableTotal = parseClinicalText('Serum cholesterol 58 mmolL (<5.0)\nLDL cholesterol 3.9 mmol/L (<3.0)');
  assertEqual('unreadable total line: not taken from the LDL line', unreadableTotal.fields.totalCholesterol, undefined);
  const garbled = parseClinicalText('VLDL Cholesterol 43 mg/dL < 30\nDL Cholesterol 152 mg/dL < 100');
  assertEqual('garbled LDL line: VLDL value not used as LDL', garbled.fields.ldl, undefined);
  assertEqual('garbled LDL line: not used as total cholesterol', garbled.fields.totalCholesterol, undefined);
  assertEqual('VLDL still read', garbled.fields.vldl, 43);
  assertEqual('Non-HDL line is not HDL', parseClinicalText('Non-HDL Cholesterol 210 mg/dL < 130').fields.hdl, undefined);
  assertEqual('title read as "Mr:"', parseClinicalText('Patient Name : Mr: Imran Khan Age/Sex : 44 Yrs/M').fields.patientName, 'Imran Khan');
  assertEqual('trailing dot dropped from name', parseClinicalText('Patient Name: Mr. Mohan Das.   Age: 55').fields.patientName, 'Mohan Das');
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

  // ── TEST 8: heart test reports (ECG, echo, MRI, stress test, cath, carotid) ──────
  // test-data/imaging-reports showed these read wrongly before Dec 2026: an ECG's PR interval
  // as the heart rate, "diastolic dysfunction" as blood pressure, a carotid plaque as
  // coronary narrowing, and an old heart attack not read at all.
  console.log('\n--- Test 8: Heart test reports ---');
  const P8 = (t) => parseClinicalText(t).fields;
  assertEqual('ECG: "Rate", not the PR interval', P8('Rate: 76 bpm   PR: 160 ms   QRS: 90 ms').heartRate, 76);
  assertEqual('ECG: ventricular rate', P8('Ventricular rate: 88 bpm   PR: 172 ms').heartRate, 88);
  assertEqual('ECG: PR interval alone is no heart rate', P8('PR interval: 160 ms. QTc 410 ms').heartRate, undefined);
  assertEqual('PR as pulse rate still read', P8('BP: 130/80 mmHg   PR: 78/min').heartRate, 78);
  assertEqual('stress test: max HR is not the resting rate', P8('Max HR achieved: 152 bpm (92% of target)').heartRate, undefined);
  assertEqual('stress test: resting rate read', P8('Max HR achieved: 152 bpm\nResting heart rate: 78 bpm').heartRate, 78);
  assertEqual('stress test: peak BP is not the BP', P8('Peak BP: 178/92 mmHg').systolic, undefined);
  assertEqual('echo: diastolic dysfunction is not BP', P8('Grade II diastolic dysfunction. RVSP 38 mmHg.').diastolic, undefined);
  assertEqual('echo: end-diastolic pressure is not BP', P8('LV end diastolic pressure: 32 mmHg').diastolic, undefined);
  assertEqual('echo: systolic function is not BP', P8('LV systolic function: 55%').systolic, undefined);
  assertEqual('diastolic BP still read', P8('Diastolic BP: 84 mmHg').diastolic, 84);
  const carotid = P8('Small calcified plaque at the left carotid bulb causing <50% stenosis.\nRight ICA: no plaque.');
  assertEqual('carotid plaque: no coronary stenosis', carotid.stenosisSeverity, undefined);
  assertEqual('carotid plaque: no coronary plaque type', carotid.plaqueType, undefined);
  assertEqual('valve: aortic stenosis is not coronary', P8('Severe aortic stenosis, AVA 0.8 cm2.').stenosisSeverity, undefined);
  assertEqual('coronary sentence kept next to a carotid one', P8('Carotids: no plaque. Proximal LAD: 70-99% stenosis.').stenosisSeverity, '>70%');
  assertEqual('LAD territory scar is not LAD plaque', P8('Late gadolinium enhancement (>50% transmural) in the LAD territory.').plaqueLocation, undefined);
  assertEqual('normal angiogram: no stenosis', P8('IMPRESSION: No significant coronary artery disease.').stenosisSeverity, 'none');
  assertEqual('normal epicardial coronaries', P8('LM, LAD, LCx and RCA: normal epicardial coronaries.').stenosisSeverity, 'none');
  const prior = [
    ['IMPRESSION: Old anterior wall myocardial infarction.', true],
    ['LGE in the LAD territory, consistent with prior myocardial infarction.', true],
    ['Known case of CAD, s/p PCI to LAD (2019).', true],
    ['Patent stent in the proximal LAD.', true],
    ['Status post CABG.', true],
    ['No evidence of prior myocardial infarction.', undefined],
    ['Triple vessel disease. Advised CABG.', undefined],
    ['No late gadolinium enhancement.', undefined],
  ];
  for (const [text, want] of prior) assertEqual(`Known heart disease for ${JSON.stringify(text)}`, P8(text).priorCVD, want);
  const unmapped = parseClinicalText('LVEF 60%. No regional wall motion abnormality. TMT negative: no ST changes.').unmappedFields;
  const notValve = parseClinicalText('Patient Name : Mr. Gopal Krishnan\nCoronary Calcium Scoring (non-contrast CT): 285').unmappedFields;
  assertEqual('"Mr." is not a valve finding, calcium scoring is not serum calcium', notValve.includes('Heart Valve Findings') || notValve.includes('Serum Calcium'), false);
  assertEqual('valve finding listed', parseClinicalText('Moderate aortic stenosis. Mild MR.').unmappedFields.includes('Heart Valve Findings'), true);
  assertEqual('heart findings listed as not used', ['Ejection Fraction (LVEF)', 'Wall Motion', 'Stress Test (TMT) Result', 'ECG ST / T / Q-wave Changes'].every((n) => unmapped.includes(n)), true);

  // ── TEST 9: patient history stated in a report ─────────────────────────────────
  // Risk-model inputs; a report that doesn't state them leaves them out (the dashboard says
  // "not in your report" and the model counts no). Interpretation tables never count.
  console.log('\n--- Test 9: Patient history ---');
  const H = (t) => {
    const f = parseClinicalText(t).fields;
    return ['hypertension', 'diabetes', 'smoking', 'familyHistoryCAD', 'chestPain'].filter((k) => f[k] !== undefined).map((k) => `${k}=${f[k]}`).join(' ');
  };
  assertEqual('narrative K/C/O', H('Clinical history: K/C/O type 2 diabetes mellitus and hypertension since 6 years. Current smoker.'), 'hypertension=true diabetes=true smoking=current');
  assertEqual('labelled yes/no', H('Hypertension: Yes\nDiabetes: No\nSmoking: Never\nFamily history of CAD: Positive\nChest pain: Typical'), 'hypertension=true diabetes=false smoking=never familyHistoryCAD=true chestPain=typical');
  assertEqual('stated no', H('Non-smoker, non-diabetic, normotensive. No family history of heart disease.'), 'hypertension=false diabetes=false smoking=never familyHistoryCAD=false');
  assertEqual('symptoms and relatives', H('Complaints of exertional chest pain for 2 months. Ex-smoker. Father had a heart attack at 52.'), 'smoking=former familyHistoryCAD=true chestPain=typical');
  assertEqual('atypical pain, on metformin', H('Atypical chest pain. On metformin.'), 'diabetes=true chestPain=atypical');
  assertEqual('family history not significant', H('Family history: Not significant'), 'familyHistoryCAD=false');
  assertEqual('glucose interpretation table is not history', H('Interpretation: Normal: < 100 mg/dL; Prediabetes: 100 - 125; Diabetes: >= 126 mg/dL'), '');
  assertEqual('HbA1c table is not history', H('HbA1c 5.6 %\nNon-diabetic: < 5.7 %\nPre-diabetic: 5.7 - 6.4 %\nDiabetic: 6.5 % and above'), '');
  assertEqual('BP stage table is not history', H('Stage 1 hypertension: 130-139 / 80-89 mmHg. Hypertensive crisis: > 180/120'), '');
  assertEqual('echo wording is not history', H('Hypertensive heart disease ruled out on echo.'), '');

  // OCR spellings of history: "K/C/0" (O read as zero), "Non - smoker" with spaces
  assertEqual('OCR: K/C/0 and spaced Non - smoker', H('K/C/0 hypertension on amlodipine. Non - smoker .'), 'hypertension=true smoking=never');
  assertEqual('OCR: K/C/0O', H('K/C/0O hypertension on amlodipine.'), 'hypertension=true');

  // ── TEST 10: photos — a lab value with the wrong unit is left out ───────────────
  // A low-resolution photo gave "236 mg/dL" as "216 ng/ar": a garbled unit means the digits
  // can't be trusted, so the value is dropped and the upload box asks for a clearer photo.
  console.log('\n--- Test 10: Photo unit check ---');
  const U = (t) => dropOcrValuesWithWrongUnit(parseClinicalText(t));
  const garbledUnit = U('Total Cholesterol 216 ng/ar\nHDL Cholesterol 41 mg/dL\nTriglycerides 214 mg/dL');
  assertEqual('garbled unit: value left out', garbledUnit.fields.totalCholesterol, undefined);
  assertEqual('good unit: value kept', garbledUnit.fields.hdl, 41);
  assertEqual('one value left out: warning names it', /Total Cholesterol/.test(garbledUnit.qualityWarning ?? ''), true);
  const allBad = U('Total Cholesterol 216 ng/ar\nLDL Cholesterol 152 ng/L\nTriglycerides 214 ng/ar\nApolipoprotein B 128 ng/L');
  assertEqual('most units garbled: "photo too unclear" warning', /too unclear/.test(allBad.qualityWarning ?? ''), true);
  const fine = U('HDL cholesterol 1.1 mmol\nLDL cholesterol 3.9 mmoll\nHbA1c 6.4 A\nTotal Cholesterol 236 H mg/dL\nTriglycerides 150');
  assertEqual('OCR spellings of mmol/L, a stray % character, a flag or no unit are kept', [fine.fields.hdl, fine.fields.ldl, fine.fields.hba1c, fine.fields.totalCholesterol, fine.fields.triglycerides].every((v) => v !== undefined), true);
  assertEqual('nothing left out: no warning', fine.qualityWarning, undefined);

  // ── Own history and a relative's in one sentence, smoking, ages, lab wording ──
  console.log('\n--- Own history next to a relative\'s, and other wordings ---');
  for (const [line, key, want] of [
    ['Known hypertensive, father had heart attack','hypertension',true],
    ['K/C/O T2DM and HTN, family history of CAD','hypertension',true],
    ['K/C/O T2DM and HTN, family history of CAD','diabetes',true],
    ['Known diabetic on metformin; mother diabetic','diabetes',true],
    ['Known diabetic. Family history of diabetes','diabetes',true],
    ['Father is a known diabetic','diabetes',undefined],
    ['No h/o DM, HTN','hypertension',false],['No h/o DM, K/C/O HTN','hypertension',true],['K/C/O HTN, no DM','diabetes',false],
    ['K/C/O HTN not on treatment','hypertension',true],['Known hypertensive, not compliant with medication','hypertension',true],
    ['Known case of hypertension without diabetes','hypertension',true],['Known case of hypertension without diabetes','diabetes',false],
    ['Known diabetic with no complications','diabetes',true],
    ['Patient is not a known case of diabetes','diabetes',false],
    ['Patient is a smoker','smoking','current'],['Smoker','smoking','current'],['Smoker: No','smoking','never'],['Chronic smoker, no alcohol','smoking','current'],['No alcohol. Heavy smoker','smoking','current'],
    ['Ex-smoker, quit 2010','smoking','former'],
    ['Age/Sex : 39 Y / F','age',39],['DOB/Age : 01-05-1987 / 39 Y','age',39],['Age : 40 Y 7 M 3 D/F','sex','female'],['Age : 40 Y 7 M 3 D/F','age',40],['Age: 8 Months','age',undefined],
    ['Name: Mrs Asha Rao 55 years Female','age',55],['Age : 45 - Male','age',45],['Age: 60-Yrs','age',60],
    ['Heart Rate : 72 bpm','heartRate',72],['HR 88/min','heartRate',88],['Pulse: 76 /min','heartRate',76],['Fasting 8 hr sample 91 mg/dL','heartRate',undefined],
    ['Fasting Blood Sugar (8 hr) 91 mg/dL','fastingGlucose',91],['PPBS 2 hrs 140 mg/dL','postprandialGlucose',140],['Glucose Fasting : 12 hrs 99 mg/dL','fastingGlucose',99],['F.B.S. : 110 mg/dL','fastingGlucose',110],
    ['Lipoprotein (a) 120 nmol/L','lpa',undefined],['Lp(a) 45 mg/dL','lpa',45],
    ['LDL CHOLESTEROL - (DIRECT LDL) ,\nSERUM\n122.00 mg/dL','ldl',122],['LDL Cholesterol 130 mg/dL','ldl',130],['LDL/HDL Ratio 3.2','ldl',undefined],
    ['Mother had heart attack at 52','familyHistoryCAD',true],['No family history of heart disease','familyHistoryCAD',false],['Family history of diabetes','diabetes',undefined],
    ['Patients with diabetes should','diabetes',undefined],
    ['Hypertensive patients on follow up. K/C/O HTN','hypertension',true],
    ['Known case of HTN, associated with CKD','hypertension',true],
    ['K/C/O HTN with strong family history of CAD','hypertension',true],['K/C/O HTN with strong family history of CAD','familyHistoryCAD',true],
    ['Family history of diabetes, hypertension','hypertension',undefined],['Family history: father diabetic, mother hypertensive','diabetes',undefined],
    ['Father, known hypertensive, died of MI','hypertension',undefined],['Father had MI, known hypertensive','hypertension',true],['Father had MI, K/C/O T2DM','diabetes',true],
    ['Mother is a known diabetic, father hypertensive','diabetes',undefined],['H/o diabetes in father','diabetes',undefined],['H/o diabetes, hypertension in father','diabetes',undefined],['H/o diabetes, hypertension in father','hypertension',undefined],
    ['K/C/O HTN, h/o diabetes in mother','hypertension',true],['K/C/O HTN, h/o diabetes in mother','diabetes',undefined],
    ['No family history of CAD, known diabetic','diabetes',true],['No family history of CAD, known diabetic','familyHistoryCAD',false],['No family history, h/o HTN','hypertension',true],
    ['Not diabetic, father had MI','familyHistoryCAD',true],['Not diabetic, family history of CAD','familyHistoryCAD',true],['No h/o DM, HTN, family history of CAD','familyHistoryCAD',false],['Not diabetic, father had MI','diabetes',false],
    ['K/C/O DM, no family history of CAD','familyHistoryCAD',false],['K/C/O HTN; no family history of CAD','hypertension',true],
    ['Diabetic mother, known hypertensive','hypertension',true],['Diabetic mother','diabetes',undefined],['Parents both diabetic','diabetes',undefined],
    ['Known hypertensive, mother diabetic','hypertension',true],['Known hypertensive, mother diabetic','diabetes',undefined],
    ['Known case of diabetes, hypertension and father had MI','hypertension',true],["Patient's father is a known diabetic",'diabetes',undefined],
    ['Known hypertensive and diabetic with family history of heart disease','diabetes',true],['No h/o HTN, DM. Father had MI','familyHistoryCAD',true],
    ['Hypertension since 5 years, family history of CAD','familyHistoryCAD',true],['DM (father), K/C/O HTN','hypertension',true],['Known DM, HTN (father)','diabetes',true],
    ['Father is a smoker','smoking',undefined],['Father heavy smoker, patient is a smoker','smoking','current'],['Never smokes','smoking','never'],['Not a current smoker','smoking',undefined],['Patient is a non-smoker','smoking','never'],['Patient is an ex-smoker','smoking','former'],['Patient is not a smoker','smoking','never'],['K/C/O HTN, current smoker, no alcohol','smoking','current'],['No DM, no HTN, current smoker','smoking','current'],
    ['Patients with known case of diabetes are associated with risk','diabetes',undefined],['HbA1c is recommended by American Diabetes Association for known case of diabetes','diabetes',undefined],
    ['Age: 6 weeks','age',undefined],['Age: 45 Y 8 Months','age',45],['Age : 52 M','age',52],
  ]) {
    assertEqual(`${JSON.stringify(line)}: ${key}`, parseClinicalText(line).fields[key], want);
  }

  // ── Several blood pressure readings: resting ones only ──
  const { readingsFromText } = await import('../src/features/bpReadings.ts');
  const B = (t) => readingsFromText(t).map((r) => `${r.systolic}/${r.diastolic}`).join(' ');
  assertEqual('treadmill readings are not averaged', B('BP 130/80\nBP at 3 min 170/90\nBP at 6 min 185/92'), '');
  assertEqual('treadmill report: the resting reading is used', parseClinicalText('BP 130/80\nBP at 3 min 170/90\nBP at 6 min 185/92').fields.systolic, 130);
  assertEqual('reading repeated after TMT is not averaged', B('BP 130/80 repeat after TMT 160/90'), '');
  assertEqual('three resting readings', B('BP Reading 1: 148/92\n2nd BP 142/88\n3rd BP 140/86'), '148/92 142/88 140/86');
  assertEqual('readings after resting, minutes apart', B('BP after 5 min rest 130/80\nBP 2nd reading 1 min later 134/82'), '130/80 134/82');

  // ── TEST 12: signs of reduced blood flow (ischaemia) in a heart test ─────────────
  // These replace the estimate on the dashboard, so a denied finding must never count and a
  // stated one must not be missed.
  console.log('\n--- Test 12: Reduced blood flow in heart tests ---');
  const I = (t) => ['ischaemiaStress', 'ischaemiaEcg', 'ischaemiaPerfusion', 'ischaemiaEcho'].filter((k) => parseClinicalText(t).fields[k]).map((k) => k.slice(9)).join('+');
  const flow = [
    ['TMT is strongly positive.', 'Stress'],
    ['Treadmill test: Positive', 'Stress'],
    ['Impression: Positive stress test at 7 METS.', 'Stress'],
    ['TMT positive for inducible\nmyocardial ischaemia.', 'Stress'],
    ['TMT mildly positive for reversible ischemia.', 'Stress'],
    ['TREADMILL TEST\nNo arrhythmia, 2 mm ST depression in V4-V6 at peak exercise.', 'Stress'],
    ['TREADMILL TEST\nST segment depression of 1.5 mm in II, III, aVF. No chest pain.', 'Stress'],
    ['12-LEAD ECG\nHorizontal ST depression 1.5 mm in V4-V6.', 'Ecg'],
    ['ECG: ischaemic ST-T changes in lateral leads.', 'Ecg'],
    ['ECG IMPRESSION: ? Inferior wall ischemia. Advised TMT.', 'Ecg'],
    ['Final Impression: TMT +ve', 'Stress'],
    ['ECG: ischaemia cannot be excluded', 'Ecg'],
    ['2D ECHO\nNo LV clot, anterior wall hypokinetic', 'Echo'],
    ['Treadmill stress test\nConclusion: Test is positive for effort induced angina', 'Stress'],
    ['TMT\nST depression was not observed at any stage', ''],
    ['ECHOCARDIOGRAPHY\nRWMA (-)', ''],
    ['TMT Report. ST depression max 0 mm', ''],
    ['AHC MALE - TMT - PAN INDIA\nECG: lateral ischaemia, ST depression in V5', 'Ecg'],
    ['AHC MALE - TMT - PAN INDIA\nHBsAg Positive', ''],
    ['TMT -ve for inducible ischemia', ''],
    ['TREADMILL TEST\nThe test is inconclusive for inducible ischemia', ''],
    ['TMT advised to look for inducible ischaemia', ''],
    ['2D ECHO\nNo regional\nwall motion abnormality', ''],
    ['V/Q scan: perfusion defect right lower lobe, reversible, LV normal', ''],
    ['Stress MPI (SPECT): reversible perfusion defect in the LAD territory.', 'Perfusion'],
    ['Myocardial perfusion scan: medium sized defect in the inferior wall, partially reversible.', 'Perfusion'],
    ['2D ECHO: RWMA present in RCA territory. LVEF 45%.', 'Echo'],
    ['ECHO: Hypokinesia of the anterior wall and apex.', 'Echo'],
    ['ECHO: basal inferior segment is akinetic.', 'Echo'],
    // denied, ruled out, or not this patient's result
    ['TMT negative for inducible ischaemia.', ''],
    ['TMT is negative. No significant ST depression.', ''],
    ['TREADMILL TEST\nNo evidence of\nreversible ischaemia.', ''],
    ['TREADMILL TEST\nNo chest pain, ST depression or arrhythmia.', ''],
    ['TREADMILL TEST\nST depression: Nil\nArrhythmia: Nil', ''],
    ['TMT Result: Positive / Negative', ''],
    ['If TMT is positive, coronary angiography is advised.', ''],
    ['Positive criteria: ST depression of 1 mm or more on stress test.', ''],
    ['Indication: TMT positive.\nCT CORONARY ANGIOGRAPHY\nNormal coronary arteries.', ''],
    ['TREADMILL TEST\nUpsloping ST depression at peak exercise, returning to normal.', ''],
    ['ECG done to rule out ischaemia. Normal ECG.', ''],
    ['ECG: normal. MRI brain: chronic small vessel ischaemic changes.', ''],
    ['ECG: non-specific T wave changes.', ''],
    ['No RWMA at rest. LVEF 60%.', ''],
    ['RWMA: Nil', ''],
    ['No regional wall motion abnormality or clot.', ''],
    ['Regional wall motion abnormality: not seen', ''],
    ['ECHO: Global hypokinesia of LV. LVEF 30%.', ''],
    ['Biliary dyskinesia.', ''],
    ['Myocardial perfusion scan: no reversible perfusion defect. Fixed defect in the apex.', ''],
    ['Myocardial perfusion scan: non-reversible defect in the apex.', ''],
    ['HBsAg: Positive. Widal test positive.', ''],
    ['Known case of ischaemic heart disease. ECG normal.', ''],
  ];
  for (const [text, want] of flow) assertEqual(`Reduced blood flow in ${JSON.stringify(text)}`, I(text), want);
  const usedNow = parseClinicalText('TREADMILL TEST. TMT positive: 2 mm ST depression in V5.').unmappedFields;
  assertEqual('a used stress test is not also listed as not used', usedNow.includes('Stress Test (TMT) Result'), false);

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
