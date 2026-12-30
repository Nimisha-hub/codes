# Heart test reports (synthetic)

Fictional patients only. 17 heart test reports, each as a text PDF and a phone photo
(`__photo.jpg`, for the OCR path), plus two scan pictures with no report text:

| File | Test | What it checks |
|---|---|---|
| CT01–CT04 | CT coronary angiography (normal, mild, severe, occluded) | calcium score, FAI, plaque, stenosis grade, CAD-RADS |
| CT05 | Calcium score only | calcium score sets the heart stage |
| MR01, MR02 | Cardiac MRI (normal; old heart attack scar) | "LAD territory" scar is not LAD plaque; old heart attack = known heart disease |
| EC01, EC02 | Echo (normal; wall-motion problem) | "diastolic dysfunction" and "RVSP 38 mmHg" are not blood pressure |
| EG01–EG03 | ECG (normal; ST depression; old heart attack) | the PR interval (ms) is not the heart rate |
| TM01, TM02 | Treadmill test (positive; negative) | peak heart rate / BP are not the resting values |
| CA01, CA02 | Invasive angiogram (triple vessel disease; normal) | "advised CABG" is not a past bypass |
| CD01 | Carotid Doppler | carotid plaque is not coronary narrowing |
| IM01, IM02 | CT and MRI scan pictures | nothing clinical to read (IM02 only the heart rate printed on it) |

`expected.json` has, per file, the values that must be read (and nothing else), the heart
animation's stage after Apply, whether the CAD model gives a result, and the dashboard's
headline (`imaging`: 50%+ narrowing in the report; `known-disease`: old heart attack, stent
or bypass; `test-finding`: signs of reduced blood flow in a heart test; `model`: the model's estimate; `insufficient`: not enough data in the report). The model needs the
patient's own blood pressure, heart rate and triglycerides; a report with none of these
(most imaging reports) gives no model result rather than a result built on the demo
patient's values.

Signs of reduced blood flow (positive treadmill test, ST depression, reversible perfusion
defect, regional wall-motion problem) lead the dashboard instead of the model's estimate
(`src/services/ischaemiaFindings.ts`). They don't change the 3D heart, which then says its
stage is not shown.

Run from `cad-risk-simulator/`:

    npx tsx scripts/test_imaging_reports.mts          all 36 files (about a minute)
    npx tsx scripts/test_imaging_reports.mts --pdf    text PDFs only

Regenerate the files with `python3 make_imaging_reports.py` (uses
`../full-report/make_report_images.py` for the phone photos).
