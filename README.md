# CAD Risk Simulator (Arohan)

Browser-based coronary artery disease (CAD) risk dashboard with a 3D heart visualization. The app lives in `cad-risk-simulator/`:

```bash
cd cad-risk-simulator
npm install
npm run dev        # http://localhost:5173
```

Full technical walkthrough: `CAD_Risk_Simulator_Demo_Document.md`.

## CAD model (in the browser)

The dashboard's main score (gauge, top bar, summary, trend, patient landing, patient report) and the 3D heart page use a trained CAD model that runs in the browser: no server or API. Shown as % chance of CAD with bands: 5% or less Very low, 6-15% Low, 16-50% Moderate, 51-85% High, over 85% Very high (`CAD_BANDS` in `src/ml/cadModel.ts`). The hand-weighted rule engine is kept as a breakdown on the Risk Engine page and in the right panel's contributions donut.

- **What it predicts:** the chance of CAD as found on coronary angiography (50%+ narrowing in at least one artery).
- **Model:** logistic regression on 7 dashboard fields: age, sex, hypertension, diabetes, family history, smoking, typical chest pain. Code: `src/ml/cadModel.ts`; parameters: `src/ml/cadModelParams.ts` (generated, don't edit by hand).
- **Training data:** CONFIRM registry, 24,626 patients who had CT coronary angiography, 24% with CAD. Al'Aref et al., Eur Heart J 2020;41:359-367; data [10.17632/shntp48zv9.1](https://data.mendeley.com/datasets/shntp48zv9/1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: patients with known CAD, under 18 or without a result were left out. They were sent for a heart scan, so probabilities run higher than in a screening population.
- **Results:** ROC-AUC 0.74 in 5-fold cross-validation, average predicted 24% vs 24% actual; 0.87 on 303 patients from Iran (Z-Alizadeh Sani, angiography) and 0.83 on 760 from Northern Bangladesh (general heart disease label).
- **Not in the score:** blood pressure, heart rate, triglycerides and glucose (CONFIRM doesn't record them; a diabetic-range HbA1c or fasting glucose still counts as diabetes), and cholesterol, LDL, HDL, BMI and creatinine (tested: they added almost nothing). Lipids still shape the animation's progression speed.
- **Enough data:** no result without age, or with more than 3 missing among sex, systolic BP, heart rate, triglycerides and fasting glucose (`MAX_MISSING`). History a report doesn't mention counts as no.
- **Bands:** the clinical-likelihood bands of the 2024 ESC guideline on chronic coronary syndromes, each shown with its suggested next step (`BAND_NEXT_STEP`). The cut-offs and wording have not been confirmed by a clinician for Indian patients.
- **How it sets the stage:** a CT angiogram grade or calcium score still comes first. Otherwise, a 50%+ chance of CAD shows the moderate band (50-69%, never severe without imaging); below that the risk factors place the plaque, kept under 50%. Mapping: `cadModelCurrent` in `src/components/HeartVisualization/lib/progression.ts`.

Retrain (only needed to change the model):

```bash
cd cad-risk-simulator
pip install -r ml/cad_lr/requirements.txt
# put the CONFIRM .xlsx from the link above in ml/cad_lr/data/ (gitignored)
python ml/cad_lr/train_cad_lr.py      # writes src/ml/cadModelParams.ts
```

Research prototype, not for clinical use. The mapping from probability to the animation is illustrative and needs clinical review.
