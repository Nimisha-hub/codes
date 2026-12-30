"""Train the in-browser CAD model and write src/ml/cadModelParams.ts.

Logistic regression on 7 fields the dashboard collects, trained on the CONFIRM registry
(patients who had CT coronary angiography; CAD = 50%+ narrowing). Data: Mendeley Data,
DOI 10.17632/shntp48zv9.1, CC BY 4.0. Paper: Al'Aref et al., Eur Heart J 2020;41:359-367.

    pip install -r ml/cad_lr/requirements.txt
    # download https://data.mendeley.com/datasets/shntp48zv9/1 and put the .xlsx in ml/cad_lr/data/
    python ml/cad_lr/train_cad_lr.py            # from the cad-risk-simulator folder

ml/cad_lr/data/ is gitignored: never commit patient data.

Changes made to the data: patients with a known heart attack, stent or bypass are left out
(the model is for people without known CAD), and so are those under 18 or without a result.
CONFIRM does not record blood pressure, heart rate, triglycerides or glucose, so the model
can't use them.

Evaluation: stratified 5-fold cross-validation; every patient is scored by a model that
never saw them. Optional outside check on Z-Alizadeh Sani (Iran, 303 patients; UCI 411) when
its .xlsx is in ml/cad_lr/data/ too.

Research prototype, not for clinical use.
"""

from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, roc_auc_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

HERE = Path(__file__).resolve().parent
APP = HERE.parents[1]  # cad-risk-simulator/
DATA_DIR = HERE / "data"
OUT = APP / "src" / "ml" / "cadModelParams.ts"
RANDOM_STATE = 42
C = 0.5

# key (as in src/ml/cadModel.ts): (label, unit)
FEATURES = {
    "age": ("Age", "years"),
    "male": ("Male sex", ""),
    "hypertension": ("Hypertension", ""),
    "diabetes": ("Diabetes", ""),
    "familyHistory": ("Family history of CAD", ""),
    "currentSmoker": ("Current smoker", ""),
    "typicalChestPain": ("Typical chest pain", ""),
}
NEEDED = {"age", "sex", "htn", "dm", "famhx", "smokecurrent", "typicality", "stenosis_50",
          "past_mi", "past_pci", "past_cabg"}


def read_confirm() -> pd.DataFrame:
    for path in sorted(DATA_DIR.rglob("*.xlsx")):
        if NEEDED <= set(pd.read_excel(path, nrows=0).columns):
            print(f"Reading {path.name} ...")
            return pd.read_excel(path, usecols=sorted(NEEDED))
    sys.exit(f"CONFIRM .xlsx not found in {DATA_DIR}. See the top of this file.")


def load(d: pd.DataFrame) -> tuple[pd.DataFrame, np.ndarray]:
    known_cad = (d["past_mi"] == 1) | (d["past_pci"] == 1) | (d["past_cabg"] == 1)
    d = d[~known_cad & d["stenosis_50"].notna() & (d["age"] >= 18) & d["sex"].notna()].reset_index(drop=True)
    X = pd.DataFrame({
        "age": d["age"],
        "male": d["sex"],
        "hypertension": d["htn"],
        "diabetes": d["dm"],
        "familyHistory": d["famhx"],
        "currentSmoker": d["smokecurrent"],
        # 3 = typical angina: brought on by exertion and relieved by rest
        "typicalChestPain": (d["typicality"] == 3).astype(float).where(d["typicality"].notna()),
    })[list(FEATURES)].astype(float)
    return X, d["stenosis_50"].astype(int).to_numpy()


def load_zalizadeh() -> tuple[pd.DataFrame, np.ndarray] | None:
    path = next(DATA_DIR.rglob("*Alizadeh*.xlsx"), None)
    if path is None:
        return None
    z = pd.read_excel(path)
    X = pd.DataFrame({
        "age": z["Age"], "male": (z["Sex"] == "Male").astype(int), "hypertension": z["HTN"], "diabetes": z["DM"],
        "familyHistory": z["FH"], "currentSmoker": z["Current Smoker"], "typicalChestPain": z["Typical Chest Pain"],
    })[list(FEATURES)].astype(float)
    return X, (z["Cath"] == "CAD").astype(int).to_numpy()


def model():
    return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression(C=C, max_iter=5000))


def bootstrap_auc(y, p, n=1000, seed=RANDOM_STATE):
    rng = np.random.default_rng(seed)
    pos, neg = np.flatnonzero(y == 1), np.flatnonzero(y == 0)
    s = [roc_auc_score(y[i], p[i]) for i in
         (np.r_[rng.choice(pos, len(pos)), rng.choice(neg, len(neg))] for _ in range(n))]
    return float(np.percentile(s, 2.5)), float(np.percentile(s, 97.5))


def main() -> None:
    X, y = load(read_confirm())
    print(f"{len(y)} patients, {y.mean():.1%} CAD")

    # 1) cross-validation: each patient scored by a model that never saw them
    cv = StratifiedKFold(5, shuffle=True, random_state=RANDOM_STATE)
    oof = cross_val_predict(model(), X, y, cv=cv, method="predict_proba")[:, 1]
    metrics = {
        "cv_auroc": float(roc_auc_score(y, oof)),
        "cv_auroc_ci95": list(bootstrap_auc(y, oof)),
        "cv_scheme": "5-fold stratified; every patient scored by a model that never saw them",
        "cv_brier": float(brier_score_loss(y, oof)),
        "cv_mean_predicted": float(oof.mean()),
    }

    # 2) final model on all patients
    final = model().fit(X, y)
    outside = load_zalizadeh()
    if outside:
        Xz, yz = outside
        metrics["zalizadeh_auroc"] = float(roc_auc_score(yz, final.predict_proba(Xz)[:, 1]))
    for k, v in metrics.items():
        print(f"  {k}: {v}")

    imputer, scaler, lr = final.named_steps.values()
    out = {
        "name": "Arohan in-browser CAD model (logistic regression)",
        "version": date.today().isoformat(),
        "target": "CAD on CT coronary angiography (50%+ narrowing in at least one artery)",
        "features": [
            {"key": k, "label": lab, "unit": unit,
             "median": float(imputer.statistics_[i]),
             "mean": float(scaler.mean_[i]), "scale": float(scaler.scale_[i]),
             "coef": float(lr.coef_[0][i])}
            for i, (k, (lab, unit)) in enumerate(FEATURES.items())
        ],
        "intercept": float(lr.intercept_[0]),
        "training": {
            "dataset": "CONFIRM registry",
            "source": "Al'Aref et al., Eur Heart J 2020;41:359-367; data DOI 10.17632/shntp48zv9.1",
            "license": "CC BY 4.0",
            "patients": int(len(y)),
            "cad_rate": float(y.mean()),
            "regularisation_C": C,
            "sklearn": sklearn.__version__,
        },
        "metrics": metrics,
    }
    OUT.write_text(
        "// Generated by ml/cad_lr/train_cad_lr.py. Do not edit by hand: retrain instead.\n"
        "export const CAD_MODEL_PARAMS = " + json.dumps(out, indent=2, ensure_ascii=False) + " as const;\n",
        encoding="utf-8",
    )
    print(f"Wrote {OUT.relative_to(APP)}")


if __name__ == "__main__":
    main()
