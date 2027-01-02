import { useRef, useState } from 'react';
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

/** The same four camera views as the 3D heart page */
type HeartView = 'full' | 'cardio' | 'heart' | 'narrowing';
const VIEWS: { value: HeartView; label: string; caption: string }[] = [
  { value: 'full', label: 'Full view', caption: 'The heart in the body.' },
  { value: 'cardio', label: 'Cardiovascular', caption: 'The heart and the main blood vessels.' },
  { value: 'heart', label: 'Heart', caption: 'The heart beating at a steady resting rate.' },
  { value: 'narrowing', label: 'Coronary view', caption: 'Inside a coronary artery: open, with no plaque.' },
];

/** Right half of the Patient Overview before a report is uploaded. */
export function HealthyHeartShowcase() {
  const sync = useRef({ cycles: 0, phase: 0, beat: 0, atrial: 0, stenosis: 0 });
  const [view, setView] = useState<HeartView>('heart');
  const current = VIEWS.find((v) => v.value === view)!;

  return (
    <section className="overview-healthy-heart heart-visualization" aria-labelledby="overview-healthy-heart-title">
      <header className="overview-healthy-heart-header">
        <span className="overview-healthy-heart-icon" aria-hidden="true">
          <HeartPulse />
        </span>
        <div>
          <span className="overview-healthy-heart-eyebrow">WELCOME TO YOUR</span>
          <h2 id="overview-healthy-heart-title">Cardiovascular Digital Twin</h2>
        </div>
      </header>

      <div className="overview-heart-stage overview-healthy-heart-stage" aria-label="Animated 3D model of a healthy heart">
        <HeartScene
          levelConfig={HEALTHY_LEVEL}
          stop={view}
          heartRate={RESTING_HEART_RATE}
          miConfirmed={false}
          sync={sync}
        />
        <span className="overview-heart-stage-label">Drag to rotate</span>
        <div className="overview-healthy-heart-views" role="group" aria-label="Heart view">
          {VIEWS.map((v) => (
            <button key={v.value} type="button" aria-pressed={view === v.value} onClick={() => setView(v.value)}>
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <p className="overview-healthy-heart-view-caption" aria-live="polite">{current.caption}</p>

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
        Clear coronary arteries and a steady resting rhythm. Upload your reports to see how your own heart compares.
        This animation is not your heart.
      </p>
    </section>
  );
}