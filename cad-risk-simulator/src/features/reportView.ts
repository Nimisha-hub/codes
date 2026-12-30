/**
 * What the patient dashboard may show: values read from the uploaded report(s) only.
 *
 * The store starts from a demo patient and a sensor simulator (live heart rate, BP, HRV,
 * SpO2, default lipids, preset history). None of that is the patient's, so the patient
 * views read this instead of the store's params / labInputs / riskResult:
 *   - fields: what the applied report gave (several reports are merged into one)
 *   - headline: the result shown at the top: a finding from the report that already answers
 *     the CAD question (50%+ narrowing, known heart disease), else a heart test showing reduced
 *     blood flow (positive stress test, ischaemic ECG, ...), else the trained model's
 *     estimate from report values, else "not enough data in your report"
 *   - history: each history item with whether the report states it
 *   - heartInputs: the 3D heart's inputs, report values only
 */
import { useMemo } from 'react';
import { useSimStore } from '@/store/simStore';
import type { ExtractedParameterDetail, ReportFields, SimState } from '@/store/simStore';
import { BAND_NEXT_STEP, bandTone, cadBand, cadInputsFromStore, predictCad } from '@/ml/cadModel';
import { CAD_MODEL_PARAMS } from '@/ml/cadModelParams';
import type { CadBand, CadResult } from '@/ml/cadModel';
import { ischaemiaTests } from '@/services/ischaemiaFindings';
import { resolveApoBApoA1Ratio } from '@/features/apoRatio';
import type { ProgressionInputs } from '@/components/HeartVisualization/lib/progression';

export type Headline =
  | { kind: 'none' }
  | { kind: 'imaging'; band: 'High'; title: string; detail: string }
  | { kind: 'known-disease'; band: 'High'; title: string; detail: string }
  /** a heart test shows reduced blood flow; `estimate` is the model's, which ignores the test */
  | { kind: 'test-finding'; title: string; detail: string; estimate: number | null }
  | { kind: 'model'; band: CadBand; probability: number; title: string; detail: string; nextStep: string }
  | { kind: 'insufficient'; title: string; detail: string };

export interface HistoryItem {
  key: 'hypertension' | 'diabetes' | 'smoking' | 'familyHistoryCAD' | 'chestPain' | 'priorCVD';
  label: string;
  /** the report's statement, e.g. "Yes", "Former smoker"; undefined = not in the report */
  value?: string;
  /** what the risk model counts when the report doesn't say */
  assumed: string;
}

export interface ModelInput {
  key: string;
  label: string;
  value: string;
  /** report: read from the report · typical: blank, the training typical value ·
   *  assumed-no: history the report doesn't mention, counted as no */
  source: 'report' | 'typical' | 'assumed-no';
}

export interface ReportView {
  applied: boolean;
  fields: ReportFields;
  reportCount: number;
  details: ExtractedParameterDetail[];
  /** findings the report has that the app reads as text only (EF, wall motion, ...) */
  notUsed: string[];
  headline: Headline;
  cad: CadResult | null;
  /** the model's inputs, with where each value came from */
  modelInputs: ModelInput[];
  /** inputs not in the report, in words ("heart rate (typical value)", "smoking: no") */
  assumed: string[];
  history: HistoryItem[];
  heartInputs: ProgressionInputs;
  /** a heart test shows reduced blood flow and no scan says where an artery is narrowed: the
   *  3D heart can't show it, and a stage from the other values would read as an all-clear */
  stageUnknown: boolean;
}

const STENOSIS_TEXT: Record<string, string> = {
  '50-70%': '50–69% narrowing of a coronary artery',
  '>70%': '70% or more narrowing of a coronary artery',
};

const yesNo = (v: boolean | undefined) => (v === undefined ? undefined : v ? 'Yes' : 'No');

type ViewSlice = Pick<
  SimState,
  'uploadedReport' | 'uploadedReports' | 'patientProfile' | 'params' | 'labInputs' | 'reportUnmeasured'
>;

export function buildReportView(s: ViewSlice): ReportView {
  const applied = s.uploadedReport?.status === 'applied';
  const fields: ReportFields = applied ? s.uploadedReport?.extractedFields ?? {} : {};

  const history: HistoryItem[] = [
    { key: 'priorCVD', label: 'Known heart disease (old heart attack, stent, bypass)', value: fields.priorCVD ? 'Yes' : undefined, assumed: 'No' },
    { key: 'hypertension', label: 'High blood pressure (history)', value: yesNo(fields.hypertension), assumed: 'No' },
    { key: 'diabetes', label: 'Diabetes (history)', value: yesNo(fields.diabetes), assumed: 'No (unless HbA1c or fasting glucose shows it)' },
    {
      key: 'smoking',
      label: 'Smoking',
      value: fields.smoking === 'current' ? 'Current smoker' : fields.smoking === 'former' ? 'Former smoker' : fields.smoking === 'never' ? 'Never smoked' : undefined,
      assumed: 'Non-smoker',
    },
    { key: 'familyHistoryCAD', label: 'Family history of heart disease', value: yesNo(fields.familyHistoryCAD), assumed: 'No' },
    {
      key: 'chestPain',
      label: 'Chest pain',
      value: fields.chestPain === 'typical' ? 'Typical (on exertion)' : fields.chestPain === 'atypical' ? 'Atypical' : fields.chestPain === 'none' ? 'None' : undefined,
      assumed: 'None',
    },
  ];

  // The model runs on the store, whose profile history was reset to the report's (or "no")
  // and whose BP / heart rate / triglycerides / age / sex count as blank unless the report
  // gave them (reportUnmeasured), so its inputs are report values or announced assumptions.
  const inputs = applied ? cadInputsFromStore(s) : {};
  const cad = applied ? predictCad(inputs) : null;
  const HISTORY_FIELD: Record<string, keyof ReportFields> = {
    hypertension: 'hypertension',
    diabetes: 'diabetes',
    familyHistory: 'familyHistoryCAD',
    currentSmoker: 'smoking',
    typicalChestPain: 'chestPain',
  };
  const modelInputs: ModelInput[] = !cad
    ? []
    : CAD_MODEL_PARAMS.features.map((f) => {
        const given = (inputs as Record<string, number | undefined>)[f.key];
        const blank = cad.filled.find((x) => x.key === f.key);
        const histField = HISTORY_FIELD[f.key];
        // diabetes not stated: the report's HbA1c / fasting glucose answer it (diabetic range = yes)
        const fromLabs =
          f.key === 'diabetes' && fields.diabetes === undefined && (fields.hba1c !== undefined || fields.fastingGlucose !== undefined);
        const source: ModelInput['source'] = blank
          ? 'typical'
          : histField && fields[histField] === undefined && !fromLabs
            ? 'assumed-no'
            : 'report';
        const v = blank ? blank.value : given;
        const value =
          v === undefined
            ? '—'
            : f.unit === '' && (v === 0 || v === 1)
              ? f.key === 'male' ? (v === 1 ? 'Male' : 'Female') : v === 1 ? 'Yes' : 'No'
              : `${Number.isInteger(v) ? v : v.toFixed(1)}${f.unit ? ` ${f.unit}` : ''}`;
        return { key: f.key, label: f.label, value: fromLabs ? `${value} (from blood sugar)` : value, source };
      });

  const ischaemia = ischaemiaTests(fields);
  let headline: Headline = { kind: 'none' };
  if (applied) {
    if (fields.stenosisSeverity && STENOSIS_TEXT[fields.stenosisSeverity]) {
      headline = {
        kind: 'imaging',
        band: 'High',
        title: 'Coronary artery disease shown in your report',
        detail: `Your report shows ${STENOSIS_TEXT[fields.stenosisSeverity]}. That is the condition the risk model estimates, so no estimate is needed. Discuss it with your cardiologist.`,
      };
    } else if (fields.priorCVD) {
      headline = {
        kind: 'known-disease',
        band: 'High',
        title: 'Known heart disease in your report',
        detail: 'Your report mentions an old heart attack or a past stent or bypass. The risk model is for people without known heart disease, so it is not used.' +
          (ischaemia ? ` Your ${ischaemia} also shows signs of reduced blood flow: discuss this with your cardiologist soon.` : ''),
      };
    } else if (ischaemia) {
      headline = {
        kind: 'test-finding',
        title: 'Your heart test shows signs of reduced blood flow',
        detail:
          `Found in your ${ischaemia}. This matters more than an estimate from your other results. Please discuss it with your doctor soon.` +
          (fields.stenosisSeverity ? ` Your scan showed ${fields.stenosisSeverity === 'none' ? 'no narrowing' : 'under 50% narrowing'} of the heart arteries; ask your doctor how the two results fit together.` : ''),
        estimate: cad?.probability ?? null,
      };
    } else if (cad && cad.probability !== null) {
      headline = {
        kind: 'model',
        band: cadBand(cad.probability),
        probability: cad.probability,
        title: 'Estimated chance of coronary artery disease',
        detail: 'Chance of 50%+ narrowing of a coronary artery, estimated by a trained model from your report.',
        nextStep: BAND_NEXT_STEP[cadBand(cad.probability)],
      };
    } else {
      headline = {
        kind: 'insufficient',
        title: 'Not enough data in your report',
        detail: cad?.reason?.startsWith('needs')
          ? 'The risk model needs your age, and your report doesn’t give it.'
          : 'An estimate is only given when your report has your age plus enough of: sex, blood pressure, heart rate, triglycerides and fasting glucose. Your report doesn’t give enough of these.',
      };
    }
  }

  const apoRatio = resolveApoBApoA1Ratio(fields.apoBApoa1Ratio, fields.apoA1, fields.apoB ?? 0)?.value;
  const heartInputs: ProgressionInputs = {
    age: fields.age,
    sex: fields.sex,
    systolic: fields.systolic,
    diastolic: fields.diastolic,
    totalCholesterol: fields.totalCholesterol,
    hdl: fields.hdl,
    ldl: fields.ldl,
    triglycerides: fields.triglycerides,
    apoB: fields.apoB,
    apoBApoa1Ratio: apoRatio,
    lpa: fields.lpa,
    hsCRP: fields.hsCRP,
    hba1c: fields.hba1c,
    fastingGlucose: fields.fastingGlucose,
    bmi: fields.bmi,
    smoking: fields.smoking,
    diabetes: fields.diabetes,
    familyHistoryCAD: fields.familyHistoryCAD,
    hypertensionHistory: fields.hypertension,
    priorCVD: fields.priorCVD,
    cac: fields.cac,
    fai: fields.fai,
    stenosisSeverity: fields.stenosisSeverity,
    cadProbability: cad?.probability ?? undefined,
  };

  return {
    applied,
    fields,
    reportCount: applied ? Math.max(1, s.uploadedReports?.length ?? 1) : 0,
    details: applied ? s.uploadedReport?.parameterDetails ?? [] : [],
    notUsed: applied ? s.uploadedReport?.unmappedFields ?? [] : [],
    headline,
    cad,
    modelInputs,
    assumed: modelInputs
      .filter((m) => m.source !== 'report')
      .map((m) => (m.source === 'typical' ? `${m.label.toLowerCase()} (typical value)` : `${m.label.toLowerCase()}: no`)),
    history,
    heartInputs,
    stageUnknown: headline.kind === 'test-finding' && !(fields.cac ?? 0) && (fields.stenosisSeverity ?? 'none') === 'none',
  };
}

export function useReportView(): ReportView {
  const uploadedReport = useSimStore((s) => s.uploadedReport);
  const uploadedReports = useSimStore((s) => s.uploadedReports);
  const patientProfile = useSimStore((s) => s.patientProfile);
  const params = useSimStore((s) => s.params);
  const labInputs = useSimStore((s) => s.labInputs);
  const reportUnmeasured = useSimStore((s) => s.reportUnmeasured);
  return useMemo(
    () => buildReportView({ uploadedReport, uploadedReports, patientProfile, params, labInputs, reportUnmeasured }),
    [uploadedReport, uploadedReports, patientProfile, params, labInputs, reportUnmeasured],
  );
}

/** Band → the dashboard's risk colour tokens */
export function bandTokens(band: CadBand | undefined) {
  const t = band ? ({ low: 'low', moderate: 'mod', high: 'high' } as const)[bandTone(band)] : null;
  return t
    ? { color: `var(--risk-${t})`, bg: `var(--risk-${t}-bg)`, border: `var(--risk-${t}-border)` }
    : { color: 'var(--t3)', bg: 'var(--surface-2)', border: 'var(--line)' };
}

/** Shown under a heart-test finding: the estimate is kept, but never as the result. */
export function estimateNote(estimate: number): string {
  return `From your other values alone, the estimated chance of coronary artery disease is ${formatChance(estimate)}. That estimate does not count this heart test.`;
}

/** A model probability as shown to patients: never "0%" or "100%" */
export function formatChance(p: number): string {
  if (p >= 0.995) return '>99%';
  if (p < 0.005) return '<1%';
  return `${Math.round(p * 100)}%`;
}
