import { useRef } from 'react';
import { ArrowUpRight, HeartPulse } from 'lucide-react';
import { useSimStore } from '@/store/simStore';
import EcgStrip from '../HeartVisualization/EcgStrip';
import HeartScene from '../HeartVisualization/HeartScene';

const BASELINE_LEVEL = {
  stenosis: 0,
  plaque: false,
  tint: 0,
  occlusion: 0,
  infarct: 0,
  arrest: 0,
  hrFactor: 1,
  ecg: { st: 0, t: 1, amp: 1 },
};

interface HeartOverviewModuleProps {
  onOpenFullView: () => void;
}

export function HeartOverviewModule({ onOpenFullView }: HeartOverviewModuleProps) {
  const heartRate = useSimStore((state) => state.params.heartRate);
  const stenosisSeverity = useSimStore((state) => state.stenosisSeverity);
  const uploadedReport = useSimStore((state) => state.uploadedReport);
  const sync = useRef({ cycles: 0, phase: 0, beat: 0, atrial: 0, stenosis: 0 });
  const stenosisGrade =
    uploadedReport?.status === 'applied'
      ? uploadedReport.extractedFields?.stenosisSeverity ?? 'none'
      : stenosisSeverity;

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
          levelConfig={BASELINE_LEVEL}
          stop="heart"
          heartRate={heartRate}
          miConfirmed={false}
          sync={sync}
        />
        <span className="overview-heart-stage-label">Drag to rotate</span>
      </div>

      <div className="overview-heart-readings">
        <div>
          <span>Heart rate</span>
          <strong>{Math.round(heartRate)} <small>bpm</small></strong>
        </div>
        <div>
          <span>Stenosis grade</span>
          <strong>{stenosisGrade === 'none' ? 'None recorded' : stenosisGrade}</strong>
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
