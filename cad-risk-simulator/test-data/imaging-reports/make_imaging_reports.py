"""
Heart test reports for test_imaging_reports.mts: CT coronary angiography, calcium score,
cardiac MRI, echo, ECG, treadmill test, invasive angiogram and carotid Doppler, each as a
text PDF and a phone photo, plus a CT and an MRI scan picture with no report text.
All patients, centres and doctors are fictional.

    python3 make_imaging_reports.py      (needs reportlab, opencv-python, pillow, pdftoppm)

Writes the files next to this script and the expected readings to truth.json, from which
expected.json was written by hand (see README.md).
"""
import json
from pathlib import Path
import numpy as np, cv2
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
OUT = HERE
R = []  # (id, kind, lines, expect, cad_evident, note)

def hdr(lab, name, age, sex, title):
    return [f"{lab}   (SYNTHETIC TEST REPORT - NOT A REAL PATIENT)", f"Patient Name : {name}            Age/Sex : {age} Y / {sex[0].upper()}",
            "Ref. By : Dr. S. Rao (fictional)          Report Date : 12/12/2026", "", title]

def add(rid, kind, lines, expect, cad, note):
    R.append((rid, kind, lines, expect, cad, note))

add("CT01_ccta_normal", "CT coronary angiography", hdr("PRIME IMAGING CENTRE", "Mr. Rohit Menon", 44, "male", "CT CORONARY ANGIOGRAPHY") + [
    "Heart rate during scan: 62 bpm. Prospective ECG gating.",
    "Coronary Artery Calcium Score (Agatston): 0",
    "Left main, LAD, LCx and RCA: no plaque, no stenosis.",
    "IMPRESSION: Normal coronary arteries. CAD-RADS 0."],
    {"name": "Rohit Menon", "age": 44, "sex": "male", "heartRate": 62, "cac": 0, "stenosisSeverity": "none"}, False, "")
add("CT02_ccta_mild", "CT coronary angiography", hdr("PRIME IMAGING CENTRE", "Mrs. Lakshmi Iyer", 57, "female", "CT CORONARY ANGIOGRAPHY") + [
    "Coronary Artery Calcium Score (Agatston): 45",
    "Proximal LAD: non-calcified plaque with minimal stenosis (<25%).",
    "LCx and RCA: normal. Left main: normal.",
    "IMPRESSION: Minimal non-obstructive CAD. CAD-RADS 1."],
    {"name": "Lakshmi Iyer", "age": 57, "sex": "female", "cac": 45, "stenosisSeverity": "<50%", "plaqueType": "non-calcified", "plaqueLocation": ["LAD"]}, False, "non-obstructive")
add("CT03_ccta_severe", "CT coronary angiography", hdr("PRIME IMAGING CENTRE", "Mr. Gopal Krishnan", 66, "male", "CT CORONARY ANGIOGRAPHY") + [
    "Coronary Artery Calcium Score (Agatston): 612",
    "Pericoronary Fat Attenuation Index (FAI): -62 HU",
    "Proximal LAD: calcified plaque causing severe stenosis (70-99%).",
    "Mid RCA: mixed plaque with moderate stenosis (50-69%).",
    "IMPRESSION: Obstructive CAD. CAD-RADS 4A."],
    {"name": "Gopal Krishnan", "age": 66, "sex": "male", "cac": 612, "fai": -62, "stenosisSeverity": ">70%", "plaqueLocation": ["LAD", "RCA"]}, True, "")
add("CT04_ccta_occlusion", "CT coronary angiography", hdr("PRIME IMAGING CENTRE", "Mr. Feroz Ali", 59, "male", "CT CORONARY ANGIOGRAPHY") + [
    "Coronary Artery Calcium Score (Agatston): 340",
    "Mid LAD: total occlusion with distal reconstitution.",
    "IMPRESSION: CAD-RADS 5."],
    {"name": "Feroz Ali", "age": 59, "sex": "male", "cac": 340, "stenosisSeverity": ">70%", "plaqueLocation": ["LAD"]}, True, "")
add("CT05_calcium_score_only", "CT calcium score", hdr("PRIME IMAGING CENTRE", "Ms. Anita Desai", 61, "female", "CORONARY CALCIUM SCORING (NON-CONTRAST CT)") + [
    "Total Agatston score: 285",
    "Distribution: LAD 210, LCx 40, RCA 35, LM 0",
    "MESA percentile for age, sex and ethnicity: 82",
    "IMPRESSION: Moderate coronary calcification."],
    {"name": "Anita Desai", "age": 61, "sex": "female", "cac": 285}, True, "calcium 100-399 = plaque present")
add("MR01_cmr_normal", "Cardiac MRI", hdr("NORTHSTAR MRI", "Mr. Vivek Rao", 48, "male", "CARDIAC MRI WITH GADOLINIUM") + [
    "Heart rate: 72 bpm. Rhythm regular.",
    "LV ejection fraction: 62%. LVEDV 140 mL, LVESV 53 mL, LV mass 118 g.",
    "No late gadolinium enhancement. Stress perfusion: normal.",
    "IMPRESSION: Normal cardiac MRI."],
    {"name": "Vivek Rao", "age": 48, "sex": "male", "heartRate": 72}, False, "")
add("MR02_cmr_infarct", "Cardiac MRI", hdr("NORTHSTAR MRI", "Mr. Harish Pillai", 63, "male", "CARDIAC MRI WITH GADOLINIUM") + [
    "LV ejection fraction: 38%. LVEDV 196 mL. LV mass 152 g.",
    "Subendocardial late gadolinium enhancement (>50% transmural) in the LAD territory",
    "(anterior and anteroseptal walls), consistent with prior myocardial infarction.",
    "Stress perfusion defect in the LAD territory.",
    "IMPRESSION: Old anterior MI with reduced LV function."],
    {"name": "Harish Pillai", "age": 63, "sex": "male"}, True, "infarct scar: CAD certain")
add("EC01_echo_normal", "Echocardiogram", hdr("CITY HEART CLINIC", "Mrs. Sunita Joshi", 52, "female", "2D ECHOCARDIOGRAPHY") + [
    "Blood pressure at study: 128/82 mmHg.",
    "LVEF 60% (Simpson's). No regional wall motion abnormality.",
    "LA 3.4 cm, LVIDd 4.6 cm. E/A 1.2. RVSP 25 mmHg. No pericardial effusion.",
    "IMPRESSION: Normal study."],
    {"name": "Sunita Joshi", "age": 52, "sex": "female", "systolic": 128, "diastolic": 82}, False, "")
add("EC02_echo_rwma", "Echocardiogram", hdr("CITY HEART CLINIC", "Mr. Prakash Nair", 67, "male", "2D ECHOCARDIOGRAPHY") + [
    "LVEF 40%. Hypokinesia of the LAD territory (anterior wall, apex).",
    "Grade II diastolic dysfunction. RVSP 38 mmHg. Mild MR.",
    "IMPRESSION: Regional wall motion abnormality in LAD territory, likely ischaemic."],
    {"name": "Prakash Nair", "age": 67, "sex": "male"}, True, "ischaemic RWMA")
add("EG01_ecg_normal", "ECG", hdr("CITY HEART CLINIC", "Ms. Neha Kulkarni", 35, "female", "12-LEAD ECG REPORT") + [
    "Rate: 76 bpm   PR: 160 ms   QRS: 90 ms   QT/QTc: 380/410 ms   Axis: +45",
    "Normal sinus rhythm. No ST-T changes.",
    "IMPRESSION: Normal ECG."],
    {"name": "Neha Kulkarni", "age": 35, "sex": "female", "heartRate": 76}, False, "PR interval must not be read as heart rate")
add("EG02_ecg_ischaemia", "ECG", hdr("CITY HEART CLINIC", "Mr. Sanjay Gupta", 58, "male", "12-LEAD ECG REPORT") + [
    "Ventricular rate: 88 bpm   PR: 172 ms   QRS: 96 ms   QTc: 438 ms",
    "Sinus rhythm. Horizontal ST depression 1.5 mm in V4-V6. T inversion in III, aVF.",
    "IMPRESSION: Possible lateral ischaemia. Clinical correlation advised."],
    {"name": "Sanjay Gupta", "age": 58, "sex": "male", "heartRate": 88}, True, "ischaemic changes")
add("EG03_ecg_old_mi", "ECG", hdr("CITY HEART CLINIC", "Mr. Joseph Mathew", 70, "male", "12-LEAD ECG REPORT") + [
    "Heart rate: 64 bpm. Sinus rhythm.",
    "Pathological Q waves in V1-V3 with poor R wave progression.",
    "IMPRESSION: Old anterior wall myocardial infarction."],
    {"name": "Joseph Mathew", "age": 70, "sex": "male", "heartRate": 64}, True, "old MI")
add("TM01_tmt_positive", "Treadmill stress test", hdr("CITY HEART CLINIC", "Mr. Arun Bhat", 54, "male", "TREADMILL TEST (BRUCE PROTOCOL)") + [
    "Resting heart rate: 78 bpm. Resting BP: 130/84 mmHg.",
    "Exercise duration 7 min 20 s (stage III). Max HR achieved: 152 bpm (92% of target). Peak BP: 178/92 mmHg.",
    "2 mm horizontal ST depression in II, III, aVF, V4-V6 at stage III, resolving in recovery.",
    "IMPRESSION: TMT positive for inducible myocardial ischaemia."],
    {"name": "Arun Bhat", "age": 54, "sex": "male", "heartRate": 78, "systolic": 130, "diastolic": 84}, True, "peak HR/BP must not be used as resting")
add("TM02_tmt_negative", "Treadmill stress test", hdr("CITY HEART CLINIC", "Ms. Kavitha Reddy", 46, "female", "TREADMILL TEST (BRUCE PROTOCOL)") + [
    "Resting heart rate: 70 bpm. Resting BP: 118/76 mmHg.",
    "Exercise duration 9 min. Max HR achieved: 162 bpm (93% of target). Peak BP: 160/80 mmHg.",
    "No ST changes. No arrhythmia.",
    "IMPRESSION: TMT negative for inducible ischaemia."],
    {"name": "Kavitha Reddy", "age": 46, "sex": "female", "heartRate": 70, "systolic": 118, "diastolic": 76}, False, "")
add("CA01_cath_tvd", "Invasive coronary angiogram", hdr("SAPTHAGIRI CATH LAB", "Mr. Ramesh Yadav", 62, "male", "CORONARY ANGIOGRAPHY (INVASIVE)") + [
    "Left main: normal.",
    "LAD: 90% stenosis in the proximal segment.",
    "LCx: 80% stenosis in OM1.",
    "RCA: 100% occlusion in the mid segment with collaterals.",
    "IMPRESSION: Coronary artery disease - triple vessel disease. Advised CABG."],
    {"name": "Ramesh Yadav", "age": 62, "sex": "male", "stenosisSeverity": ">70%", "plaqueLocation": ["LAD", "LCX", "RCA"]}, True, "")
add("CA02_cath_normal", "Invasive coronary angiogram", hdr("SAPTHAGIRI CATH LAB", "Mrs. Meena Shah", 50, "female", "CORONARY ANGIOGRAPHY (INVASIVE)") + [
    "Left main, LAD, LCx and RCA: normal epicardial coronaries.",
    "IMPRESSION: No significant coronary artery disease."],
    {"name": "Meena Shah", "age": 50, "sex": "female", "stenosisSeverity": "none"}, False, "")
add("CD01_carotid", "Carotid Doppler", hdr("PRIME IMAGING CENTRE", "Mr. Dinesh Kumar", 64, "male", "CAROTID DOPPLER") + [
    "CIMT: right 0.9 mm, left 1.1 mm.",
    "Small calcified plaque at the left carotid bulb causing <50% stenosis.",
    "Right ICA: no plaque. Vertebral flow normal.",
    "IMPRESSION: Mild left carotid atherosclerosis."],
    {"name": "Dinesh Kumar", "age": 64, "sex": "male"}, None, "carotid, not coronary: no coronary stenosis or plaque")

def pdf(path, lines):
    c = canvas.Canvas(str(path), pagesize=A4); y = 800
    for l in lines:
        c.setFont("Helvetica-Bold" if l.isupper() else "Helvetica", 9.5); c.drawString(36, y, l); y -= 16
    c.save()

truth = {}
for rid, kind, lines, expect, cad, note in R:
    pdf(OUT / f"{rid}.pdf", lines)
    truth[f"{rid}.pdf"] = {"kind": kind, "expect": expect, "cad_evident": cad, "note": note}

# scan images (what someone might upload instead of the report): a CT and an MRI slice with DICOM overlay text
def slice_image(path, label, overlay):
    rng = np.random.default_rng(3)
    img = np.zeros((900, 900), np.float32)
    cv2.ellipse(img, (450, 470), (380, 300), 0, 0, 360, 95, -1)          # body
    cv2.ellipse(img, (450, 470), (330, 255), 0, 0, 360, 55, -1)
    cv2.ellipse(img, (430, 420), (120, 105), 20, 0, 360, 150, -1)        # heart
    cv2.circle(img, (520, 330), 38, 200, -1)                             # aorta (contrast)
    cv2.circle(img, (470, 600), 40, 230, -1)                             # spine
    for cx in (300, 600): cv2.ellipse(img, (cx, 430), (110, 170), 0, 0, 360, 20, -1)  # lungs
    img += rng.normal(0, 9, img.shape); img = cv2.GaussianBlur(img, (0, 0), 1.2)
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).convert("RGB"); d = ImageDraw.Draw(im)
    f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 18)
    for i, t in enumerate(overlay[:4]): d.text((14, 12 + 24 * i), t, fill=(235, 235, 235), font=f)
    for i, t in enumerate(overlay[4:]): d.text((560, 800 + 24 * i), t, fill=(235, 235, 235), font=f)
    im.save(path)
slice_image(OUT / "IM01_ct_slice.png", "CT", ["SYNTH^ANON", "ID 000000", "054Y M", "CT CORONARY", "kVp 120  mAs 250", "W 700 L 200", "Slice 1.25 mm"])
slice_image(OUT / "IM02_mri_slice.png", "MRI", ["SYNTH^ANON", "ID 000000", "061Y F", "CMR LGE SAX", "TR 3.4  TE 1.2", "HR 64", "FA 25"])
truth["IM01_ct_slice.png"] = {"kind": "CT image (no report)", "expect": {}, "cad_evident": None, "note": "scan picture: nothing clinical to read; DICOM overlay only"}
truth["IM02_mri_slice.png"] = {"kind": "MRI image (no report)", "expect": {}, "cad_evident": None, "note": "scan picture: nothing clinical to read; DICOM overlay only"}

# phone photos of every report
import sys; sys.path.insert(0, str(HERE.parent / "full-report"))
from make_report_images import variants, trim, pdf_pages  # noqa: E402
for rid, *_ in R:
    g = trim(pdf_pages(OUT / f"{rid}.pdf")[0])
    ph = variants(g)["6_phone_photo"]
    cv2.imwrite(str(OUT / f"{rid}__photo.jpg"), ph, [cv2.IMWRITE_JPEG_QUALITY, 95])
    truth[f"{rid}__photo.jpg"] = truth[f"{rid}.pdf"]
json.dump(truth, open(HERE / "truth.json", "w"), indent=1)
print(len(truth), "files")
