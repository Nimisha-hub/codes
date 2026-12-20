# Full-coverage synthetic report

One invented patient (Mrs. Meera Nair, 58, female) with **every value the report reader extracts** (26 fields), a clinical history section (hypertension, non-smoker, no family history of heart disease, atypical chest pain), plus three tests the CVD model does not use. The patient, lab, doctor and ID are fictional. This is not a real medical report.

| File | What it tests |
|---|---|
| `full_test_report.pdf` | 2-page text PDF: lab page and CT angiography page |
| `full_test_report_scanned.png` | The same report as a slightly skewed scan (tests OCR) |
| `full_test_report.txt` | The same text (tests the text path) |
| `expected.json` | The value each field must come out as |
| `other_patient_report.txt` | A different patient (Mr. Arjun Shetty, 61, male) |
| `repeat_report_edited.txt` | Meera again, with total cholesterol 251 instead of 236 |
| `images/` | The report as 7 images: clean scan, low resolution, heavy JPEG, tilted, blurred, phone photo, faded copy |
| `make_report_images.py` | Rebuilds `images/` (`pip install opencv-python-headless pillow`, plus poppler's `pdftoppm`) |
| `make_full_report.py` | Rebuilds all of the above (`pip install reportlab pillow`) |

## Automated test

From `cad-risk-simulator/`:

```
npx tsx scripts/test_full_report.mts          # text + PDF (about 130 checks)
npx tsx scripts/test_full_report.mts --ocr    # also the scanned image (downloads OCR data once)
npx tsx scripts/test_full_report.mts --images # also the 7 photo / scan versions
```

With `--images`, every image must give **no wrong values**: a value OCR can't read is listed as missed (the model then uses a typical value and says so), but a misread number fails the test. Each image must also give at least 80% of the fields, or say that it is too unclear: OCR that garbles a lab value's unit ("216 ng/ar") has usually garbled its digits too, so those values are left out and the upload box asks for a sharper photo or the PDF.

It runs the files through the same reader functions the upload box uses. It checks all 26 fields and the 4 history items, that nothing extra is read, the report date, and that creatinine, haemoglobin and TSH are listed as unmapped. It also runs the merge step behind "Apply" and checks that all values survive, with no discrepancies and no different-patient warning. Then it checks that Arjun's report is flagged as a different patient, and that the repeat report raises one cholesterol discrepancy. Finally it applies the report and checks what the dashboard shows: the headline (CAD shown in the report), the model's own estimate (60.9%, the same as the Python model), that all 11 model inputs come from the report, and the 3D heart's stage. The exit code is 1 if anything fails.

## Manual check on the website

On the landing page, tick the **Patient consent** box (Upload Report and Open Dashboard stay disabled until you do), then upload `full_test_report.pdf` (or the PNG), click **Upload & Analyze**, then **Apply to Patient Assessment**. Everything the dashboard shows comes from the report.

| Where | What it should show |
|---|---|
| Upload box | "Patient: Meera Nair", values listed with ApoA1 134 and the history items; unmapped: Serum Creatinine, Hemoglobin (CBC), TSH; Apply enabled; no red warning |
| Patient Overview (landing) | Patient ID **ANON-…** (name and UHID removed) · Age 58 years · Gender Female · headline **Coronary artery disease shown in your report**, High · From your report: BP 148/92, HR 84, BMI 29.4, CAC 186, narrowing 50–69%, FAI -68.0 · Blood tests: TC 236, LDL 152, HDL 41, TG 214, fasting glucose 118, HbA1c 6.4, ApoB 128, Lp(a) 62, hs-CRP 3.8 · Read from your report: history High blood pressure Yes, Smoking Never smoked, Family history No, Chest pain Atypical; found, not used: creatinine, haemoglobin, TSH |
| Dashboard | The same, plus the 3D heart preview at **Moderate narrowing**, "Narrowing in report 50–69%", heart rate 84 |
| Patient Profile | Anonymous ID · 58 years · Female · BMI 29.4 · history as above; Diabetes "Not in report" (the model reads it from HbA1c and glucose) |
| Lab Report | TC 236 · LDL 152 · HDL 41 · TG 214 · non-HDL 195 (calculated) · VLDL 43 · ApoB 128 · ApoA1 134 · ApoB/ApoA1 0.96 · Lp(a) 62 · fasting glucose 118 · post-meal glucose 176 · HbA1c 6.4 · hs-CRP 3.8 · BP 148/92 · HR 84 · BMI 29.4 · CAC 186 · narrowing 50–69% · plaque mixed, LAD, LCX · FAI -68.0 |
| Risk Engine | Result **High risk**, "Coronary artery disease shown in your report" · model inputs table: all 11 **From your report** (hypertension Yes, diabetes No from blood sugar, smoker No, family history No, typical chest pain No) |
| 3D Heart | **Stage 2: Moderate narrowing** (set by the CT grade) · CAD Model card **61%**, "not used for the stage: the narrowing in your report takes priority" |
| Patient Report | Result "From report", High risk · BP 148/92 · HR 84 · BMI 29.4. **Open full report (PDF)**: the values table, the heart stage, the model inputs and next steps (LDL 160 or more not triggered; triglycerides 214, BP 148/92 and BMI 29.4 flagged) |

Two extra checks:
- Upload `full_test_report.pdf` and `other_patient_report.txt` together: a red "different patients" warning naming Meera Nair and Arjun Shetty should appear, and Apply should be disabled.
- Upload `full_test_report.pdf` and `repeat_report_edited.txt` together: a single Total Cholesterol discrepancy (236 vs 251) should appear. Apply should stay disabled until you choose one; after Apply, the Lab Report page shows the value you chose.
