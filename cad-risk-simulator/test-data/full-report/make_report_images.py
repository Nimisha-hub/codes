"""Builds the image versions of the full test report used by scripts/test_full_report.mts --images.

The 2-page PDF is rendered as one long scan (200 dpi), then degraded the way real
uploads are: low resolution, heavy JPEG (WhatsApp-like), tilted 3 degrees, blurred,
a phone photo (angled, uneven light, noise) and a faded photocopy.

Needs: pip install opencv-python-headless numpy pillow   and poppler's pdftoppm on PATH.
Writes images/full_test_report_<n>_<kind>.png|jpg next to this script.
"""
import subprocess, tempfile
from pathlib import Path
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
OUT = HERE / "images"

def pdf_pages(pdf, dpi=200):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["pdftoppm", "-r", str(dpi), "-gray", "-png", str(pdf), f"{d}/p"], check=True)
        return [cv2.imread(str(p), cv2.IMREAD_GRAYSCALE) for p in sorted(Path(d).glob("p*.png"))]

def stack(pages):  # multi-page report photographed as one long image
    w = max(p.shape[1] for p in pages)
    return np.vstack([cv2.copyMakeBorder(p, 0, 0, 0, w - p.shape[1], cv2.BORDER_CONSTANT, value=255) for p in pages])

def _unused_text_image(txt):
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 26)
    lines = txt.splitlines()
    img = Image.new("L", (1700, 100 + 38 * len(lines)), 255); d = ImageDraw.Draw(img)
    for i, l in enumerate(lines): d.text((60, 50 + 38 * i), l, fill=15, font=font)
    return np.array(img)

def trim(img):  # crop blank margins so the report fills the frame like a photo would
    ys, xs = np.where(img < 200)
    pad = 40
    return img[max(0, ys.min() - pad): ys.max() + pad, max(0, xs.min() - pad): xs.max() + pad]

rng = np.random.default_rng(7)
def variants(g):
    v = {"1_clean": g}
    v["2_low_res"] = cv2.resize(g, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)          # ~100 dpi
    ok, enc = cv2.imencode(".jpg", g, [cv2.IMWRITE_JPEG_QUALITY, 25]); v["3_jpeg_q25"] = cv2.imdecode(enc, 0)
    # tilted 3 degrees on a larger canvas, so no text is cut off (a tilted photo keeps the whole page)
    h, w = g.shape; M = cv2.getRotationMatrix2D((w / 2, h / 2), 3.0, 1.0)
    nw, nh = int(w * 1.05 + h * 0.06), int(h * 1.05 + w * 0.06)
    M[0, 2] += (nw - w) / 2; M[1, 2] += (nh - h) / 2
    v["4_tilt_3deg"] = cv2.warpAffine(g, M, (nw, nh), borderValue=255)
    v["5_blur"] = cv2.GaussianBlur(g, (0, 0), 1.6)
    # phone photo: slight perspective, uneven light, sensor noise, mild blur, 150 dpi, jpeg 70
    s = cv2.resize(g, None, fx=0.75, fy=0.75, interpolation=cv2.INTER_AREA); h, w = s.shape
    src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    dst = np.float32([[w * .03, h * .02], [w * .97, 0], [w, h], [w * .01, h * .985]])
    p = cv2.warpPerspective(s, cv2.getPerspectiveTransform(src, dst), (w, h), borderValue=235).astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w]; light = 0.78 + 0.22 * (xx / w) * (1 - 0.35 * yy / h)
    p = p * light + rng.normal(0, 6, p.shape); p = cv2.GaussianBlur(np.clip(p, 0, 255).astype(np.uint8), (0, 0), 0.8)
    ok, enc = cv2.imencode(".jpg", p, [cv2.IMWRITE_JPEG_QUALITY, 70]); v["6_phone_photo"] = cv2.imdecode(enc, 0)
    # faded photocopy: low contrast, grey background, speckles
    f = (g.astype(np.float32) * 0.45 + 120); sp = rng.random(f.shape) < 0.002; f[sp] = 90
    v["7_faded_copy"] = np.clip(f, 0, 255).astype(np.uint8)
    return v


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    g = trim(stack(pdf_pages(HERE / "full_test_report.pdf")))
    for name, img in variants(g).items():
        ext = ".jpg" if name in ("3_jpeg_q25", "6_phone_photo") else ".png"
        path = OUT / f"full_test_report_{name}{ext}"
        cv2.imwrite(str(path), img, [cv2.IMWRITE_JPEG_QUALITY, 95] if ext == ".jpg" else [])
        print("wrote", path.name)
