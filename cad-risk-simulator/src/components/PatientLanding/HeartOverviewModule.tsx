import { useMemo, useRef } from 'react';
import { ArrowUpRight, HeartPulse } from 'lucide-react';
import { useReportView } from '@/features/reportView';
import { animAt, buildProgression } from '../HeartVisualization/lib/progression';
import EcgStrip from '../HeartVisualization/EcgStrip';
import HeartScene from '../HeartVisualization/HeartScene';

/** Animation pace when the report gives no heart rate (not shown as a reading) */
const DEFAULT_ANIMATION_HR = 70;

interface HeartOverviewModuleProps {
  onOpenFullView: () => void;
}

export function HeartOverviewModule({ onOpenFullView }: HeartOverviewModuleProps) {
  // The stage follows the report (features/reportView → the 3D heart's own progression):
  // CT narrowing or calcium score first, else the model's estimate, else report risk factors.
  const { fields, heartInputs, headline } = useReportView();
  const progression = useMemo(() => buildProgression(heartInputs), [heartInputs]);
  const anim = animAt(progression.current);
  // no scan finding and no model result: the stage comes from the few risk factors present
  const limitedData = headline.kind === 'insufficient' && progression.basis === 'risk-factors';
  // a heart test showing reduced blood flow doesn't say where the artery is narrowed, so the
  // model can't show it; an early stage from the other values must not read as an all-clear
  const testFinding = headline.kind === 'test-finding' && !fields.stenosisSeverity && !fields.cac;
  const heartRate = fields.heartRate ?? DEFAULT_ANIMATION_HR;
  const sync = useRef({ cycles: 0, phase: 0, beat: 0, atrial: 0, stenosis: 0 });
  const level = {
    stenosis: anim.stenosis,
    plaque: anim.plaque,
    tint: anim.tint,
    occlusion: anim.occlusion,
    infarct: anim.infarct,
    arrest: anim.arrest,
    hrFactor: anim.hrFactor,
    ecg: anim.ecg,
  };
  const STENOSIS_LABEL: Record<string, string> = { none: 'None', '<50%': 'Under 50%', '50-70%': '50–69%', '>70%': '70% or more' };

  return (
    <section className="overview-heart-card heart-visualization" aria-labelledby="overview-heart-title">
      <header className="overview-heart-header">
        <div className="overview-heart-heading">
          <span className="overview-heart-icon" aria-hidden="true">
            <HeartPulse />
          </span>
          <div>
            <span className="overview-heart-eyebrow">PATIENT-LINKED MODEL</span>
            <h2 id="overview-heart-title">3D Heart Visualization</h2>
          </div>
        </div>
        <button
          type="button"
          className="overview-heart-full-view"
          onClick={onOpenFullView}
          aria-label="Open full 3D heart visualization"
        >
          <span>Full 3D view</span>
          <ArrowUpRight aria-hidden="true" />
        </button>
      </header>

      <div className="overview-heart-stage" aria-label="Interactive 3D heart model">
        <HeartScene
          levelConfig={level}
          stop="heart"
          heartRate={heartRate}
          miConfirmed={false}
          sync={sync}
        />
        <span className="overview-heart-stage-label">Drag to rotate</span>
      </div>

      <div className="overview-heart-readings">
        <div>
          <span>Stage{limitedData ? ' (from limited data)' : ''}</span>
          <strong>{testFinding ? 'Not shown: see your heart test' : anim.stageName}</strong>
        </div>
        <div>
          <span>Narrowing in report</span>
          <strong>{fields.stenosisSeverity ? STENOSIS_LABEL[fields.stenosisSeverity] : 'Not in report'}</strong>
        </div>
        <div>
          <span>Heart rate</span>
          <strong>{fields.heartRate !== undefined ? <>{Math.round(fields.heartRate)} <small>bpm</small></> : 'Not in report'}</strong>
        </div>
      </div>

      <div className="overview-heart-ecg">
        <div className="overview-heart-ecg-heading">
          <h3>ECG visualization</h3>
          <span>Illustrative</span>
        </div>
        <div className="overview-heart-ecg-wrap">
          <EcgStrip sync={sync} />
        </div>
        <p>Animated waveform synchronized with the model; not the patient&apos;s ECG.</p>
      </div>

      <p className="overview-heart-disclaimer">
        Educational anatomy model. It is not an imaging result or diagnosis.
      </p>
    </section>
  );
}
