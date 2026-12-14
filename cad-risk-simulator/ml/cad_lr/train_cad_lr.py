"""Train the in-browser CAD model and write src/ml/cadModelParams.ts.

Logistic regression on 11 fields the dashboard collects, trained on the
Z-Alizadeh Sani extension dataset (Iran, 303 patients, CAD = 50%+ narrowing on
angiography; CC BY 4.0, UCI Machine Learning Repository, dataset 411).

    pip install -r ml/cad_lr/requirements.txt
    python ml/cad_lr/train_cad_lr.py            # from the cad-risk-simulator folder

The data is downloaded into ml/cad_lr/data/ (gitignored, never commit it) and checked
against a known SHA-256. Evaluation, before the final fit on all 303 patients:
  - repeated stratified 5-fold cross-validation (5 x 5) on all 303
  - the same 46-patient held-out split used for the CardioCare model
    (train_test_split, test_size 0.15, stratified, random_state 42)

Research prototype, not for clinical use.
"""

from __future__ import annotations

import hashlib
import json
import sys
import urllib.request
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, roc_auc_score
from sklearn.model_selection import RepeatedStratifiedKFold, cross_val_predict, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

HERE = Path(__file__).resolve().parent
APP = HERE.parents[1]  # cad-risk-simulator/
DATA_DIR = HERE / "data"
OUT = APP / "src" / "ml" / "cadModelParams.ts"

# Same file and commit as the CardioCare model it complements.
COMMIT = "eb11f8c321638c04f34ac6df7012e3a819f23880"
FILE = "extention_of_Z-Alizadeh_sani_dataset.xlsx"
URL = f"https://raw.githubusercontent.com/safin-git/cardiocare-app/{COMMIT}/{FILE}"
SHA256 = "739343245c2ba578b541370217531750d8e936022f928b83e0d91756caa3ff0b"

C = 0.5            # L2 regularisation strength (fixed, not tuned on the test split)
RANDOM_STATE = 42

# feature key -> (label, unit). Keys are what src/ml/cadModel.ts uses.
#
# Left out on purpose: LDL, HDL, BMI, breathlessness and atypical chest pain. In this
# cath-lab population their effect runs the wrong way (e.g. higher LDL -> lower CAD
# probability, likely because many CAD patients were already on statins), so in the
# dashboard raising LDL would lower the score. Dropping them didn't cost accuracy:
# repeated 5-fold CV ROC-AUC 0.913 with all 16 fields, 0.918 with these 11. Lipids
# still drive the animation's progression speed through the risk factors.
FEATURES = {
    "age": ("Age", "years"),
    "male": ("Male sex", ""),
    "systolic": ("Systolic BP", "mmHg"),
    "heartRate": ("Heart rate", "bpm"),
    "hypertension": ("Hypertension", ""),
    "diabetes": ("Diabetes", ""),
    "familyHistory": ("Family history of CAD", ""),
    "currentSmoker": ("Current smoker", ""),
    "triglycerides": ("Triglycerides", "mg/dL"),
    "fastingGlucose": ("Fasting glucose", "mg/dL"),
    "typicalChestPain": ("Typical chest pain", ""),
}


def download() -> Path:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path = DATA_DIR / FILE
    if not path.exists():
        print(f"Downloading {FILE} ...")
        urllib.request.urlretrieve(URL, path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != SHA256:
        sys.exit(f"SHA-256 mismatch for {path}: {digest}")
    return path


def load(path: Path) -> tuple[pd.DataFrame, np.ndarray]:
    z = pd.read_excel(path)
    X = pd.DataFrame({
        "age": z["Age"],
        "male": (z["Sex"] == "Male").astype(int),
        "systolic": z["BP"],
        "heartRate": z["PR"],
        "hypertension": z["HTN"],
        "diabetes": z["DM"],
        "familyHistory": z["FH"],
        "currentSmoker": z["Current Smoker"],
        "triglycerides": z["TG"],
        "fastingGlucose": z["FBS"],
        "typicalChestPain": z["Typical Chest Pain"],
    })[list(FEATURES)].astype(float)
    y = (z["Cath"] == "CAD").astype(int).to_numpy()
    return X, y


def model():
    return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(),
                         LogisticRegression(C=C, max_iter=5000))


def bootstrap_auc(y, p, n=2000, seed=RANDOM_STATE):
    rng = np.random.default_rng(seed)
    pos, neg = np.flatnonzero(y == 1), np.flatnonzero(y == 0)
    s = [roc_auc_score(y[i], p[i]) for i in
         (np.r_[rng.choice(pos, len(pos)), rng.choice(neg, len(neg))] for _ in range(n))]
    return float(np.percentile(s, 2.5)), float(np.percentile(s, 97.5))


def main() -> None:
    X, y = load(download())
    print(f"{len(y)} patients, {y.mean():.1%} CAD")

    # 1) repeated cross-validation on all patients
    cv = RepeatedStratifiedKFold(n_splits=5, n_repeats=5, random_state=RANDOM_STATE)
    fold_auc = []
    for tr, te in cv.split(X, y):
        m = model().fit(X.iloc[tr], y[tr])
        fold_auc.append(roc_auc_score(y[te], m.predict_proba(X.iloc[te])[:, 1]))
    oof = cross_val_predict(model(), X, y, cv=5, method="predict_proba")[:, 1]

    # 2) held-out 46 patients (same split as the CardioCare model)
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.15, stratify=y,
                                              random_state=RANDOM_STATE)
    held = model().fit(X_tr, y_tr)
    p_te = held.predict_proba(X_te)[:, 1]
    lo, hi = bootstrap_auc(y_te, p_te)

    metrics = {
        "cv_auroc_mean": float(np.mean(fold_auc)),
        "cv_auroc_sd": float(np.std(fold_auc)),
        "cv_scheme": "5-fold stratified, repeated 5 times, all 303 patients",
        "cv_brier": float(brier_score_loss(y, oof)),
        "heldout_n": int(len(y_te)),
        "heldout_auroc": float(roc_auc_score(y_te, p_te)),
        "heldout_auroc_ci95": [lo, hi],
        "heldout_brier": float(brier_score_loss(y_te, p_te)),
    }
    for k, v in metrics.items():
        print(f"  {k}: {v}")

    # 3) final model on all 303 patients
    final = model().fit(X, y)
    imputer, scaler, lr = final.named_steps.values()
    out = {
        "name": "Arohan in-browser CAD model (logistic regression)",
        "version": date.today().isoformat(),
        "target": "CAD on coronary angiography (50%+ narrowing in at least one artery)",
        "features": [
            {"key": k, "label": lab, "unit": unit,
             "median": float(imputer.statistics_[i]),
             "mean": float(scaler.mean_[i]), "scale": float(scaler.scale_[i]),
             "coef": float(lr.coef_[0][i])}
            for i, (k, (lab, unit)) in enumerate(FEATURES.items())
        ],
        "intercept": float(lr.intercept_[0]),
        "training": {
            "dataset": "Extension of Z-Alizadeh Sani (UCI 411), Iran",
            "license": "CC BY 4.0",
            "patients": int(len(y)),
            "cad_rate": float(y.mean()),
            "regularisation_C": C,
            "sklearn": sklearn.__version__,
        },
        "metrics": metrics,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        "// Generated by ml/cad_lr/train_cad_lr.py. Do not edit by hand: retrain instead.\n"
        "export const CAD_MODEL_PARAMS = " + json.dumps(out, indent=2, ensure_ascii=False) + " as const;\n",
        encoding="utf-8",
    )
    print(f"Wrote {OUT.relative_to(APP)}")


if __name__ == "__main__":
    main()
