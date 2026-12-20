"""Builds the full-coverage synthetic report used by scripts/test_full_report.mts.

One invented patient, every field the report reader extracts (26 values plus 4 history
items), in a realistic Indian lab layout: a clinical history section, reference ranges
beside each result, a combined Age/Sex field,
a title before the name, a CT angiography page, and tests the model does not use
(they must be listed as unmapped, never assigned to a model field).

Writes, next to this script:
  full_test_report.pdf          2-page text PDF (lab + CT)
  full_test_report_scanned.png  the same report as one scanned image (tests OCR)
  full_test_report.txt          the same text (tests the text path)
  expected.json                 the value every field must come out as
  other_patient_report.txt      a different patient (with the main report: must be blocked)
  repeat_report_edited.txt      Meera again, total cholesterol 251 (must ask which value to use)

Needs: pip install reportlab pillow
The patient, lab and doctor are fictional. Not a real medical report.
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

HERE = Path(__file__).parent

HEADER = [
    "SAMPLE DIAGNOSTICS CENTRE - BENGALURU   (SYNTHETIC TEST REPORT - NOT A REAL PATIENT)",
    "Patient Name : Mrs. Meera Nair                  Age/Sex : 58 Y / F",
    "UHID : SYN-2026-0458                            Report Date : 14/12/2026",
    "Ref. By : Dr. A. Kumar (fictional)",
    "",
]

LAB_PAGE = HEADER + [
    "CLINICAL HISTORY",
    "K/C/O hypertension on amlodipine. Non-smoker.",
    "No family history of heart disease. Complaints of atypical chest pain.",
    "",
    "VITALS",
    "Blood Pressure                148/92     mmHg",
    "Heart Rate                    84         bpm",
    "BMI                           29.4       kg/m2",
    "",
    "LIPID PROFILE",
    "Test                          Result     Units      Bio. Ref. Interval",
    "Total Cholesterol             236        mg/dL      < 200",
    "HDL Cholesterol               41         mg/dL      > 50",
    "LDL Cholesterol               152        mg/dL      < 100",
    "VLDL Cholesterol              43         mg/dL      < 30",
    "Triglycerides                 214        mg/dL      < 150",
    "",
    "ADVANCED CARDIAC MARKERS",
    "Apolipoprotein B              128        mg/dL      < 90",
    "Apolipoprotein A1             134        mg/dL      110 - 180",
    "ApoB / ApoA-1 Ratio           0.96       ratio      < 0.80",
    "Lipoprotein (a)               62         mg/dL      < 30",
    "hs-CRP                        3.8        mg/L       < 1.0",
    "",
    "DIABETES PANEL",
    "Fasting Blood Glucose         118        mg/dL      70 - 100",
    "Post Prandial Blood Glucose   176        mg/dL      < 140",
    "HbA1c                         6.4        %          < 5.7",
    "",
    "OTHER TESTS (not used by the CVD model)",
    "Serum Creatinine              0.9        mg/dL      0.6 - 1.1",
    "Hemoglobin                    12.6       g/dL       12.0 - 15.0",
    "TSH                           2.1        uIU/mL     0.4 - 4.0",
]

CT_PAGE = HEADER + [
    "CORONARY CT ANGIOGRAPHY",
    "Coronary Artery Calcium Score (Agatston)     186",
    "Fat Attenuation Index (FAI)                  -68 HU",
    "Plaque Type: Mixed (partially calcified)",
    "Plaque Location: LAD, LCX",
    "Maximal Stenosis Severity: 50-69%",
    "",
    "Findings: Mixed plaque in the proximal LAD causing 50-69% stenosis.",
    "Mild narrowing (<50%) in the mid LCX. RCA and Left Main: no significant stenosis.",
    "Impression: CAD-RADS 3. Moderate stenosis.",
]

EXPECTED = {
    "patientName": "Meera Nair",
    "patientId": "SYN-2026-0458",
    "age": 58,
    "sex": "female",
    "systolic": 148,
    "diastolic": 92,
    "heartRate": 84,
    "bmi": 29.4,
    "totalCholesterol": 236,
    "hdl": 41,
    "ldl": 152,
    "vldl": 43,
    "triglycerides": 214,
    "apoB": 128,
    "apoA1": 134,
    "apoBApoa1Ratio": 0.96,
    "lpa": 62,
    "hsCRP": 3.8,
    "fastingGlucose": 118,
    "postprandialGlucose": 176,
    "hba1c": 6.4,
    "cac": 186,
    "fai": -68,
    "plaqueType": "mixed",
    "plaqueLocation": ["LAD", "LCX"],
    "stenosisSeverity": "50-70%",
    # stated history (diabetes is not stated: HbA1c 6.4 and glucose 118 are below the cut-offs)
    "hypertension": True,
    "smoking": "never",
    "familyHistoryCAD": False,
    "chestPain": "atypical",
}
EXPECTED_UNMAPPED = ["Serum Creatinine", "Hemoglobin", "TSH"]
EXPECTED_REPORT_DATE = "14/12/2026"


def pdf(path, pages):
    c = canvas.Canvas(str(path), pagesize=A4)
    for lines in pages:
        y = 800
        for line in lines:
            bold = line.isupper() and line.strip() != ""
            c.setFont("Courier-Bold" if bold else "Courier", 9)
            c.drawString(36, y, line)
            y -= 15
        c.showPage()
    c.save()


def scanned_png(path, pages):
    lines = pages[0] + ["", "-" * 60, ""] + pages[1][len(HEADER):]
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 26)
    img = Image.new("L", (1700, 90 + 40 * len(lines)), 255)
    d = ImageDraw.Draw(img)
    for i, line in enumerate(lines):
        d.text((50, 45 + 40 * i), line, fill=20, font=font)
    img = img.rotate(0.4, fillcolor=255, expand=False)  # slight skew, like a scan
    img.save(path)


if __name__ == "__main__":
    pages = [LAB_PAGE, CT_PAGE]
    pdf(HERE / "full_test_report.pdf", pages)
    scanned_png(HERE / "full_test_report_scanned.png", pages)
    (HERE / "full_test_report.txt").write_text("\n".join(LAB_PAGE + [""] + CT_PAGE) + "\n", encoding="utf-8")
    (HERE / "expected.json").write_text(json.dumps({
        "fields": EXPECTED,
        "unmapped": EXPECTED_UNMAPPED,
        "reportDate": EXPECTED_REPORT_DATE,
    }, indent=2) + "\n", encoding="utf-8")
    (HERE / "other_patient_report.txt").write_text("\n".join([
        "SAMPLE DIAGNOSTICS CENTRE - BENGALURU   (SYNTHETIC TEST REPORT - NOT A REAL PATIENT)",
        "Patient Name : Mr. Arjun Shetty                 Age/Sex : 61 Y / M",
        "UHID : SYN-2026-0611                            Report Date : 12/12/2026",
        "",
        "Total Cholesterol             198        mg/dL      < 200",
        "Triglycerides                 166        mg/dL      < 150",
        "Blood Pressure                134/86     mmHg",
    ]) + "\n", encoding="utf-8")
    (HERE / "repeat_report_edited.txt").write_text("\n".join([
        "SAMPLE DIAGNOSTICS CENTRE - BENGALURU   (SYNTHETIC TEST REPORT - NOT A REAL PATIENT)",
        "Patient Name : Mrs. Meera Nair                  Age/Sex : 58 Y / F",
        "UHID : SYN-2026-0458                            Report Date : 15/12/2026",
        "",
        "Total Cholesterol             251        mg/dL      < 200",
        "HDL Cholesterol               41         mg/dL      > 50",
    ]) + "\n", encoding="utf-8")
    print("wrote report files and expected.json to", HERE)
