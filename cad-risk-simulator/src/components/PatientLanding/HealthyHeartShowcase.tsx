import { useRef } from 'react';
import { HeartPulse } from 'lucide-react';
import EcgStrip from '../HeartVisualization/EcgStrip';
import HeartScene from '../HeartVisualization/HeartScene';

/** A healthy heart: clear coronary arteries, normal rhythm (same baseline as the dashboard preview). */
const HEALTHY_LEVEL = {
  stenosis: 0,
  plaque: false,
  tint: 0,
  occlusion: 0,
  infarct: 0,
  arrest: 0,
  hrFactor: 1,
  ecg: { st: 0, t: 1, amp: 1 },
};
const RESTING_HEART_RATE = 68;

/** Right half of the Patient Overview before a report is uploaded. */
export function HealthyHeartShowcase() {
  const sync = useRef({ cycles: 0, phase: 0, beat: 0, atrial: 0, stenosis: 0 });

  return (
    <section className="overview-healthy-heart heart-visualization" aria-labelledby="overview-healthy-heart-title">
      <header className="overview-healthy-heart-header">
        <span className="overview-healthy-heart-icon" aria-hidden="true">
          <HeartPulse />
        </span>
        <div>
          <span className="overview-healthy-heart-eyebrow">ILLUSTRATIVE ANIMATION</span>
          <h2 id="overview-healthy-heart-title">A healthy heart</h2>
        </div>
      </header>

      <div className="overview-heart-stage overview-healthy-heart-stage" aria-label="Animated 3D model of a healthy heart">
        <HeartScene
          levelConfig={HEALTHY_LEVEL}
          stop="heart"
          heartRate={RESTING_HEART_RATE}
          miConfirmed={false}
          sync={sync}
        />
        <span className="overview-heart-stage-label">Drag to rotate</span>
      </div>

      <div className="overview-heart-ecg">
        <div className="overview-heart-ecg-heading">
          <h3>Normal sinus rhythm</h3>
          <span>{RESTING_HEART_RATE} bpm</span>
        </div>
        <div className="overview-heart-ecg-wrap">
          <EcgStrip sync={sync} />
        </div>
      </div>

      <p className="overview-healthy-heart-caption">
        Clear coronary arteries and a steady resting rhythm. Upload a report to see how your own heart compares.
        This animation is not your heart.
      </p>
    </section>
  );
}
