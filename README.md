# CAD Risk Simulator (Arohan)

Browser-based coronary artery disease (CAD) risk dashboard with a 3D heart visualization. The app lives in `cad-risk-simulator/`:

```bash
cd cad-risk-simulator
npm install
npm run dev        # http://localhost:5173
```

Full technical walkthrough: `CAD_Risk_Simulator_Demo_Document.md`.

## CAD model (in the browser)

The dashboard's main score (gauge, top bar, summary, trend, patient landing, patient report) and the 3D heart page use a trained CAD model that runs in the browser: no server or API. Shown as % chance of CAD with bands: under 20% Low, 20-49% Moderate, 50%+ High (`CAD_BANDS` in `src/ml/cadModel.ts`). The hand-weighted rule engine is kept as a breakdown on the Risk Engine page and in the right panel's contributions donut.

- **What it predicts:** the chance of CAD as found on coronary angiography (50%+ narrowing in at least one artery).
- **Model:** logistic regression on 11 dashboard fields: age, sex, systolic BP, heart rate, hypertension, diabetes, family history, smoking, triglycerides, fasting glucose, typical chest pain. Code: `src/ml/cadModel.ts`; parameters: `src/ml/cadModelParams.ts` (generated, don't edit by hand).
- **Training data:** Extension of Z-Alizadeh Sani (UCI 411), Iran, 303 patients referred for angiography, 71% with CAD. CC BY 4.0. Because they were cath-lab patients, probabilities run higher than in a screening population.
- **Results:** ROC-AUC 0.92 (95% CI 0.78-1.00) on 46 held-out patients; 0.92 in repeated 5-fold cross-validation; 0.86-0.89 on 1,035 patients from Northern Bangladesh (general heart disease label, smoking, heart rate and glucose not recorded there).
- **Left out on purpose:** LDL, HDL, BMI, breathlessness and atypical chest pain. In this cath-lab data their effect runs backwards (higher LDL gave a lower probability, likely because many patients were already on statins); dropping them cost no accuracy. Lipids still shape the animation's progression speed.
- **Blank inputs** are set to the training median and listed on the card; with age missing or more than 3 blanks there is no result.
- **How it sets the stage:** a CT angiogram grade or calcium score still comes first. Otherwise, a 50%+ chance of CAD shows the moderate band (50-69%, never severe without imaging); below that the risk factors place the plaque, kept under 50%. Mapping: `cadModelCurrent` in `src/components/HeartVisualization/lib/progression.ts`.

Retrain (only needed to change the model):

```bash
cd cad-risk-simulator
pip install -r ml/cad_lr/requirements.txt
python ml/cad_lr/train_cad_lr.py      # downloads the data into ml/cad_lr/data/ (gitignored), writes src/ml/cadModelParams.ts
```

Research prototype, not for clinical use. The mapping from probability to the animation is illustrative and needs clinical review.
