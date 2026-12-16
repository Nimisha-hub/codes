import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { Activity, Brain, Heart, Waves } from 'lucide-react';
import { MockECGSensor, MockPPGSensor } from '@/hal/MockSensorSources';
import type { SensorReading } from '@/hal/ISensorSource';
import { useSimStore } from '@/store/simStore';
import type { WaveformPoint } from '@/store/simStore';

interface SensorSignals {
  ecg: WaveformPoint[];
  ppg: WaveformPoint[];
}

function getWaveform(reading: SensorReading): number[] {
  const waveform = reading.data.waveform;
  if (!Array.isArray(waveform) || !waveform.every(Number.isFinite)) {
    throw new Error(`${reading.type.toUpperCase()} sensor returned an invalid waveform.`);
  }
  return waveform;
}

function toPoints(samples: number[], timestamp: number, sampleRate: number): WaveformPoint[] {
  return samples.map((v, index) => ({
    t: timestamp - (samples.length - index - 1) * (1000 / sampleRate),
    v,
  }));
}

interface WaveformChartProps {
  label: string;
  lead: string;
  sampleRate: number;
  unit: string;
  points: WaveformPoint[];
}

function WaveformChart({ label, lead, sampleRate, unit, points }: WaveformChartProps) {
  const [selectedTime, setSelectedTime] = useState<number | null>(null);
  const chartWidth = 1000;
  const chartHeight = 170;
  const minValue = label === 'ECG' ? -0.4 : -0.05;
  const maxValue = label === 'ECG' ? 1.4 : 1.15;
  const selectedIndex =
    selectedTime === null
      ? null
      : points.reduce<number | null>((nearest, point, index) => {
          if (nearest === null) return index;
          return Math.abs(point.t - selectedTime) < Math.abs(points[nearest].t - selectedTime)
            ? index
            : nearest;
        }, null);
  const selectedPoint = selectedIndex === null ? null : points[selectedIndex] ?? null;
  const polyline = points
    .map((point, index) => {
      const x = (index / Math.max(points.length - 1, 1)) * chartWidth;
      const y = chartHeight - ((point.v - minValue) / (maxValue - minValue)) * chartHeight;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const selectedX =
    selectedIndex === null
      ? null
      : (selectedIndex / Math.max(points.length - 1, 1)) * chartWidth;

  function selectPoint(event: MouseEvent<HTMLButtonElement>) {
    if (points.length === 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const ratio =
      event.detail === 0
        ? 0.5
        : Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    setSelectedTime(points[Math.round(ratio * (points.length - 1))].t);
  }

  const selectedDescription = selectedPoint
    ? `${((points[points.length - 1].t - selectedPoint.t) / 1000).toFixed(2)} seconds ago · ${selectedPoint.v.toFixed(2)} ${unit}`
    : 'Select the trace to inspect a sample';

  return (
    <section className="waveform-panel" aria-label={`${label} waveform`}>
      <header className="waveform-panel-header">
        <div className="waveform-panel-title">
          <span className="waveform-sensor-icon" aria-hidden="true">
            {label === 'ECG' ? <Heart aria-hidden="true" /> : <Waves aria-hidden="true" />}
          </span>
          <div>
            <h2>{label}</h2>
            <span>{lead}</span>
          </div>
        </div>
        <span className="waveform-sample-rate">{sampleRate} Hz</span>
      </header>

      <button
        type="button"
        className="waveform-plot"
        onClick={selectPoint}
        aria-label={`${label} waveform, ${points.length} samples. Activate to inspect a sample.`}
      >
        {points.length > 1 ? (
          <svg
            className="waveform-svg"
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {[0, 1, 2, 3, 4].map((line) => (
              <line
                key={`horizontal-${line}`}
                className="waveform-grid-line"
                x1="0"
                x2={chartWidth}
                y1={(chartHeight / 4) * line}
                y2={(chartHeight / 4) * line}
              />
            ))}
            {Array.from({ length: 11 }, (_, line) => (
              <line
                key={`vertical-${line}`}
                className="waveform-grid-line"
                x1={(chartWidth / 10) * line}
                x2={(chartWidth / 10) * line}
                y1="0"
                y2={chartHeight}
              />
            ))}
            {selectedX !== null && (
              <line
                className="waveform-selection-line"
                x1={selectedX}
                x2={selectedX}
                y1="0"
                y2={chartHeight}
              />
            )}
            <polyline className="waveform-trace" points={polyline} />
            {selectedPoint && selectedX !== null && (
              <circle
                className="waveform-selection-point"
                cx={selectedX}
                cy={chartHeight - ((selectedPoint.v - minValue) / (maxValue - minValue)) * chartHeight}
                r="5"
              />
            )}
          </svg>
        ) : (
          <span className="waveform-empty">Waiting for signal data</span>
        )}
      </button>
      <p className="waveform-selection-readout" aria-live="polite">
        {selectedDescription}
      </p>
    </section>
  );
}

interface MetricCardProps {
  icon: typeof Heart;
  label: string;
  value: string;
  unit: string;
  detail: string;
}

function MetricCard({ icon: Icon, label, value, unit, detail }: MetricCardProps) {
  return (
    <div className="waveform-metric">
      <div className="waveform-metric-heading">
        <Icon aria-hidden="true" />
        <span>{label}</span>
      </div>
      <div className="waveform-metric-value">
        <strong>{value}</strong>
        <span>{unit}</span>
      </div>
      <span className="waveform-metric-detail">{detail}</span>
    </div>
  );
}

export function LiveWaveformsPreview() {
  const params = useSimStore((state) => state.params);
  const snapshot = useSimStore((state) => state.snapshot);
  const storedEcg = useSimStore((state) => state.ecgBuffer);
  const storedPpg = useSimStore((state) => state.ppgBuffer);
  const [signals, setSignals] = useState<SensorSignals>({ ecg: [], ppg: [] });
  const [sensorError, setSensorError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;
    const ecgSensor = new MockECGSensor();
    const ppgSensor = new MockPPGSensor();
    ecgSensor.setParams(params);
    ppgSensor.setParams(params);

    async function readSignals() {
      const [ecgReading, ppgReading] = await Promise.all([
        ecgSensor.read(),
        ppgSensor.read(),
      ]);
      if (cancelled) return;

      setSensorError(null);
      const timestamp = Math.max(ecgReading.timestamp, ppgReading.timestamp);
      const ecgPoints = toPoints(getWaveform(ecgReading), timestamp, 250);
      const ppgPoints = toPoints(getWaveform(ppgReading), timestamp, 100);
      setSignals((current) => ({
        ecg: [...current.ecg, ...ecgPoints].slice(-750),
        ppg: [...current.ppg, ...ppgPoints].slice(-300),
      }));
      timer = window.setTimeout(() => {
        void readNext();
      }, 1000);
    }

    async function readNext() {
      try {
        await readSignals();
      } catch (error) {
        if (!cancelled) {
          setSensorError(
            error instanceof Error ? error.message : 'Unable to read simulated sensor data.'
          );
        }
      }
    }

    async function initializeSensors() {
      await Promise.all([ecgSensor.init(), ppgSensor.init()]);
      if (!cancelled) await readNext();
    }

    void initializeSensors().catch((error: unknown) => {
      if (!cancelled) {
        setSensorError(
          error instanceof Error ? error.message : 'Unable to initialize simulated sensors.'
        );
      }
    });

    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [params]);

  const ecgPoints = storedEcg.length > 0 ? storedEcg : signals.ecg;
  const ppgPoints = storedPpg.length > 0 ? storedPpg : signals.ppg;
  const heartRate = snapshot?.heartRate ?? params.heartRate;
  const systolic = snapshot?.systolic ?? params.systolic;
  const diastolic = snapshot?.diastolic ?? params.diastolic;
  const stressScore = snapshot?.stressScore ?? params.stressScore;
  const hrv = snapshot?.hrv ?? params.hrv;

  return (
    <main className="dashboard-content waveforms-content">
      <div className="waveforms-feed-status">
        <span className="waveforms-live-dot" aria-hidden="true" />
        <span>Simulated sensor feed</span>
        <span className="waveforms-feed-divider" aria-hidden="true">·</span>
        <span>{Math.round(heartRate)} bpm</span>
      </div>

      {sensorError && (
        <div className="waveforms-error" role="alert">
          {sensorError}
        </div>
      )}

      <div className="waveforms-chart-list">
        <WaveformChart
          label="ECG"
          lead="Lead II"
          sampleRate={250}
          unit="mV"
          points={ecgPoints}
        />
        <WaveformChart
          label="PPG"
          lead="Optical pulse"
          sampleRate={100}
          unit="a.u."
          points={ppgPoints}
        />
      </div>

      <section className="waveforms-metrics" aria-label="Current readings">
        <MetricCard
          icon={Heart}
          label="Blood pressure"
          value={`${Math.round(systolic)}/${Math.round(diastolic)}`}
          unit="mmHg"
          detail="Systolic / diastolic"
        />
        <MetricCard
          icon={Brain}
          label="Stress index"
          value={`${Math.round(stressScore)}`}
          unit="/ 100"
          detail="Current sensor estimate"
        />
        <MetricCard
          icon={Activity}
          label="Heart rate variability"
          value={`${Math.round(hrv)}`}
          unit="ms"
          detail="RMSSD"
        />
      </section>
    </main>
  );
}
