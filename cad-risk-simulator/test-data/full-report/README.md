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
| `make_full_report.py` | Rebuilds all of the above (`pip install reportlab pillow`) |

## Automated test

From `cad-risk-simulator/`:

```
npx tsx scripts/test_full_report.mts          # text + PDF (about 86 checks)
npx tsx scripts/test_full_report.mts --ocr    # also the scanned image (downloads OCR data once)
```

It runs the files through the same reader functions the upload box uses. It checks all 26 fields, that nothing extra is read, the report date, and that creatinine, haemoglobin and TSH are listed as unmapped. It also runs the merge step behind "Apply" and checks that all values survive, with no discrepancies and no different-patient warning. Then it checks that Arjun's report is flagged as a different patient, and that the repeat report raises one cholesterol discrepancy. The exit code is 1 if anything fails.

## Manual check on the website

Upload `full_test_report.pdf` (or the PNG) from the landing page, click **Upload & Analyze**, then **Apply to Patient Assessment**. Start from a fresh page load: the profile values that aren't in a report (smoking, family history, chest pain and so on) affect the risk %.

| Where | What it should show |
|---|---|
| Upload box | "Patient: Meera Nair", 22 values listed; unmapped: Serum Creatinine, Hemoglobin (CBC), TSH; Apply enabled; no red warning |
| Landing page | Patient ID SYN-2026-0458 · Age 50-59 · Gender **Female** · CAC 186 · FAI -68.0 · HR 84 |
| Patient Profile | Name Meera Nair · Sex Female · BMI 29.4 · Age shows 55 (the profile only stores the 50-59 band; the model uses 58) |
| Lab Report | TC 236 · HDL 41 · LDL 152 · VLDL 43 · TG 214 · ApoB 128 (from report) · ApoA1 134 · ApoB/ApoA1 0.96 (from report) · Lp(a) 62 · hs-CRP 3.8 · HbA1c 6.4 · FBS 118 · PPBS 176 · CAC 186 · FAI -68 · Plaque mixed · Stenosis 50-70% · BP 148/92 · HR 84 · BMI 29.4 |
| Dashboard | BP 148/92 (the live value moves by about 1 mmHg) · cholesterol 236 · triglycerides 214 |
| Risk Engine | Metabolic-Vascular row: `…/… · 214 · 236` (measured lipids, not the PPG estimate) |
| 3D Heart | Meera Nair · 50-59 · female · **Stage 2: Moderate narrowing**, "Based on: CT angiogram stenosis grade"; the narrowing tag climbs to **60%** over about 6 seconds |
| Patient Report | Gender Female · mixed plaque in LAD, LCX · CAC 186 · BP 148/92 · BMI 29.4 · hs-CRP 3.8 · LDL 152 · HbA1c 6.4 · ApoB 128 |
| Risk % (gauge, landing, heart card, report) | The same number on all four. With a fresh profile: **36%, Moderate** |

After loading any preset, ApoA1 and the ApoB/ApoA1 ratio should say **Not available** (the report's values belong to Meera, not the preset patient).

Two extra checks:
- Upload `full_test_report.pdf` and `other_patient_report.txt` together: a red "different patients" warning naming Meera Nair and Arjun Shetty should appear, and Apply should be disabled.
- Upload `full_test_report.pdf` and `repeat_report_edited.txt` together: a single Total Cholesterol discrepancy (236 vs 251) should appear. Apply should stay disabled until you choose one; after Apply, the Lab Report page shows the value you chose.
