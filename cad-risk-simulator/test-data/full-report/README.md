# Full-coverage synthetic report

One invented patient (Mrs. Meera Nair, 58, female) with **every value the report reader extracts** (26 fields), plus three tests the CVD model does not use. The patient, lab, doctor and ID are fictional. This is not a real medical report.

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
npx tsx scripts/test_full_report.mts          # text + PDF (about 86 checks)
npx tsx scripts/test_full_report.mts --ocr    # also the scanned image (downloads OCR data once)
npx tsx scripts/test_full_report.mts --images # also the 7 photo / scan versions
```

With `--images`, every image must give **no wrong values**: a value OCR can't read is listed as missed (the model then uses a typical value and says so), but a misread number fails the test. Each image must also give at least 80% of the fields.

It runs the files through the same reader functions the upload box uses. It checks all 26 fields, that nothing extra is read, the report date, and that creatinine, haemoglobin and TSH are listed as unmapped. It also runs the merge step behind "Apply" and checks that all values survive, with no discrepancies and no different-patient warning. Then it checks that Arjun's report is flagged as a different patient, and that the repeat report raises one cholesterol discrepancy. The exit code is 1 if anything fails.

## Manual check on the website

On the landing page, tick the **Patient consent** box (upload stays locked until you do), then upload `full_test_report.pdf` (or the PNG), click **Upload & Analyze**, then **Apply to Patient Assessment**. Start from a fresh page load: the profile values that aren't in a report (smoking, family history, chest pain and so on) affect the risk %.

| Where | What it should show |
|---|---|
| Upload box | "Patient: Meera Nair", values listed with ApoA1 134; unmapped: Serum Creatinine, Hemoglobin (CBC), TSH; Apply enabled; no red warning |
| Patient Overview (landing) | Patient ID SYN-2026-0458 · Age 50-59 · Gender **Female** · **36% Moderate Risk** · CAC 186 · FAI -68.0 · HR 84 |
| Dashboard | Same header and 36% · BP about 148/92 (the live value moves by about 1 mmHg) · heart preview "Stenosis grade 50-70%" · key findings TC 236, LDL 152, HDL 41, TG 214, ApoB 128, Lp(a) 62 · "Recent Risk Trend" from recorded readings |
| Patient Profile | Name Meera Nair · Sex Female · BMI 29.4 · Age shows 55 (the profile only stores the 50-59 band; the model uses 58) |
| Lab Report | TC 236 · HDL 41 · TG 214 · Lp(a) 62 · FAI -68 · CAC 186 · LDL 152 (reported) · ApoB 128 (reported) · ApoA1 134 · ApoB/ApoA1 0.96 (reported) · hs-CRP 3.8 · HbA1c 6.4 · fasting glucose 118 · post-meal glucose 176 · stenosis 50–70% · plaque mixed · location LAD, LCX. **Manual entry** opens the entry panel with these values |
| Risk Engine | Trained CAD model **36%** Moderate, with what raises and lowers it · rule-based score shown separately "for reference" · Metabolic / vascular row `…/… mmHg · 236 mg/dL` (measured, not the PPG estimate) |
| 3D Heart | Meera Nair · 50-59 · female · **Stage 2: Moderate narrowing** (CT angiogram grade takes priority); the narrowing tag climbs to **60%** over about 6 seconds; CAD Model card 36% |
| Patient Report | Chance of CAD 36% · Moderate risk · trained model · Sex Female. **Open full report (PDF)**: mixed plaque in LAD, LCX · CAC 186 · BP 148/92 · BMI 29.4 · hs-CRP 3.8 · LDL 152 · HbA1c 6.4 · ApoB 128 |
| Risk % (landing, dashboard, Risk Engine, heart card, report) | The same number everywhere. With a fresh page: **36%, Moderate** |

After loading any preset (Scenario menu), the report is cleared: the Lab Report shows **Not reported** for ApoA1, hs-CRP, glucose and the CT values, ApoB is **estimated**, the patient ID changes, and the overview goes back to "Upload a report".

Two extra checks:
- Upload `full_test_report.pdf` and `other_patient_report.txt` together: a red "different patients" warning naming Meera Nair and Arjun Shetty should appear, and Apply should be disabled.
- Upload `full_test_report.pdf` and `repeat_report_edited.txt` together: a single Total Cholesterol discrepancy (236 vs 251) should appear. Apply should stay disabled until you choose one; after Apply, the Lab Report page shows the value you chose.
