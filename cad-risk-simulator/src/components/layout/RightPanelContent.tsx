/**
 * RightPanelContent — Persistent Right Panel (UI Only)
 * =====================================================
 * Sections:
 *   1. CAD Risk Score — arc gauge (270°), score, band label, confidence
 *   2. WHO Risk Band — quieter reference card
 *   3. Contributions — per-parameter rows with bars
 *   4. Cardiac Readouts — compact rows with pill tags
 *
 * Mobile: collapses into a bottom-sheet overlay triggered by
 * the risk-score badge in the top bar.
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';
import { CAD_BAND_LEGEND, CAD_MODEL_INFO } from '../../ml/cadModel';
import { useSimStore } from '../../store/simStore';
import { AnimatedScore, AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { classifyBP } from '../../lib/bpRanges';

// ── Helpers ──────────────────────────────────────────────────────────────────

function getRiskColor(band: string): string {
  if (band === 'High') return 'var(--risk-high)';
  if (band === 'Moderate') return 'var(--risk-moderate)';
  return 'var(--risk-low)';
}

function getRiskBandLabel(band: string): string {
  if (band === 'High') return 'HIGH RISK';
  if (band === 'Moderate') return 'MODERATE';
  return 'LOW RISK';
}

// ── Section 1: Arc Gauge ─────────────────────────────────────────────────────

function RiskArcGauge({ score, band }: { score: number; band: string }) {
  const color = getRiskColor(band);
  const size = 160;
  const strokeWidth = 6;
  const R = (size - strokeWidth * 2) / 2;
  const CX = size / 2;
  const CY = size / 2;

  const startAngle = (135 * Math.PI) / 180;
  const totalAngle = (270 * Math.PI) / 180;
  const totalLength = R * totalAngle;
  const filledLength = (score / 100) * totalLength;

  const startX = CX + R * Math.cos(startAngle);
  const startY = CY + R * Math.sin(startAngle);
  const endAngle = startAngle + totalAngle;
  const endX = CX + R * Math.cos(endAngle);
  const endY = CY + R * Math.sin(endAngle);

  const trackPath = `M ${startX} ${startY} A ${R} ${R} 0 1 1 ${endX} ${endY}`;

  return (
    <div className="rp-arc-gauge">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="rp-arc-svg"
      >
        {/* Track */}
        <path
          d={trackPath}
          fill="none"
          stroke="var(--border)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {/* Progress Arc */}
        <path
          d={trackPath}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${filledLength} ${totalLength}`}
          className="rp-arc-fill"
        />
      </svg>
      <div className="rp-arc-center">
        <div style={{ display: 'flex', alignItems: 'baseline' }}>
          <AnimatedScore
            value={score}
            className="rp-arc-score tabular-nums"
          />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '18px', fontWeight: 700, color: 'var(--text-secondary)' }}>%</span>
        </div>
        <span className="rp-arc-band-label" style={{ color }}>
          {getRiskBandLabel(band)}
        </span>
      </div>
    </div>
  );
}

// ── Section 3: Contributions ─────────────────────────────────────────────────

const CONTRIB_ROWS: { key: keyof import('../../riskEngine').RiskContributions; label: string; isComposite?: boolean }[] = [
  { key: 'bloodPressure', label: 'Blood Pressure (BP)' },
  { key: 'heartRate', label: 'Heart Rate (HR)' },
  { key: 'hrv', label: 'Heart Rate Variability (HRV)' },
  { key: 'stress', label: 'Physiological Stress' },
  { key: 'qtInterval', label: 'Corrected QT Interval (QTc)' },
  { key: 'stSegment', label: 'ST Segment' },
  { key: 'apoB', label: 'Metabolic-Vascular (ApoB)', isComposite: true },
  { key: 'smoking', label: 'Smoking' },
  { key: 'totalCholesterol', label: 'Total Cholesterol (TC) (est.)' },
  { key: 'triglycerides', label: 'Triglycerides (TG) (est.)' },
];

const CONTRIB_COLORS = [
  '#ef4444',
  '#38bdf8',
  '#f59e0b',
  '#22c55e',
  '#a78bfa',
  '#f472b6',
  '#14b8a6',
  '#fb923c',
  '#818cf8',
  '#34d399',
];

function ContributionsSection() {
  const riskResult = useSimStore(s => s.riskResult);

  const pieData = useMemo(() => {
    const values = CONTRIB_ROWS.map(({ key, label, isComposite }, index) => {
      const val = riskResult?.contributions ? (riskResult.contributions[key] ?? 0) : 0;
      const color = CONTRIB_COLORS[index % CONTRIB_COLORS.length];

      return {
        key,
        label,
        isComposite,
        value: Math.max(val, 0),
        color,
      };
    });

    return values.filter(item => item.value > 0);
  }, [riskResult]);

  // contributions are the rule engine's, so the centre shows its own score
  const scoreDisplay = Math.round(riskResult?.ruleScore ?? riskResult?.score ?? 0);

  const renderSliceLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, percent, name }: any) => {
    if (percent < 0.05) return null; // Hide labels on tiny slices (<5%) to prevent visual clutter
    const radius = innerRadius + (outerRadius - innerRadius) * 0.6;
    const x = cx + radius * Math.cos(-midAngle * (Math.PI / 180));
    const y = cy + radius * Math.sin(-midAngle * (Math.PI / 180));

    return (
      <text
        x={x}
        y={y}
        fill="#ffffff"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={9}
        fontWeight={600}
        fontFamily="var(--font-ui)"
        style={{ paintOrder: 'stroke', stroke: 'rgba(10, 15, 20, 0.55)', strokeWidth: 2 }}
      >
        {name}
        <tspan x={x} dy={10}>{`${Math.round(percent * 100)}%`}</tspan>
      </text>
    );
  };

  return (
    <div className="rp-contributions">
      <div className="rp-contrib-chart-wrap">
        <ResponsiveContainer width="100%" height={150}>
          <PieChart>
            <Pie
              data={pieData.length > 0 ? pieData : [{ key: 'empty', label: 'None', value: 1, color: 'var(--border)' }]}
              dataKey="value"
              nameKey="label"
              innerRadius={30}
              outerRadius={56}
              paddingAngle={pieData.length > 1 ? 2 : 0}
              stroke="var(--surface)"
              strokeWidth={2}
              cornerRadius={4}
              label={pieData.length > 0 ? renderSliceLabel : false}
              labelLine={false}
            >
              {(pieData.length > 0 ? pieData : [{ key: 'empty', label: 'None', value: 1, color: 'var(--border)' }]).map(entry => (
                <Cell key={entry.key} fill={entry.color} />
              ))}
            </Pie>
            <text
              x="50%"
              y="50%"
              textAnchor="middle"
              dominantBaseline="central"
              className="rp-contrib-chart-center"
            >
              <tspan x="50%" dy="-4">RISK</tspan>
              <tspan x="50%" dy="14" className="tabular-nums">{scoreDisplay}</tspan>
            </text>
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="rp-contrib-legend">
        {pieData.map(({ key, label, isComposite, value, color }) => (
          <div key={key} className="rp-contrib-legend-row">
            <span className="rp-contrib-legend-item">
              <span className="rp-contrib-legend-dot" style={{ background: color }} />
              <span className="rp-contrib-label">
                {isComposite && <span className="rp-contrib-sigma">∑</span>}
                {label}
              </span>
            </span>
            <span className="rp-contrib-value tabular-nums">
              <AnimatedNumber value={value} className="rp-contrib-value-inner" /> pts
            </span>
          </div>
        ))}
      </div>

      <div className="rp-contrib-footnote">
        * Weighted contribution points toward 0–100 Coronary Artery Disease (CAD) Risk Score
      </div>
    </div>
  );
}

// ── Section 4: Cardiac Readouts ──────────────────────────────────────────────

export function CardiacReadouts() {
  const snapshot = useSimStore(s => s.snapshot);
  const activeEcgRhythm = useSimStore(s => s.activeEcgRhythm);
  const activeDiseaseParams = useSimStore(s => s.activeDiseaseParams);

  if (!snapshot) return null;

  const qtcLabel = snapshot.qtcBazett > 450 ? 'PROLONGED' : 'NORMAL';
  const qtcTagColor = snapshot.qtcBazett > 450 ? 'var(--risk-moderate)' : undefined;

  const stLabel = Math.abs(snapshot.stSegment) > 0.1 ? 'DEVIATED' : 'ISOELECTRIC (NORMAL)';
  const stTagColor = Math.abs(snapshot.stSegment) > 0.1 ? 'var(--risk-moderate)' : undefined;

  const bpInfo = classifyBP(snapshot.systolic, snapshot.diastolic);

  // Dynamic rhythm tag based on active ECG rhythm
  let rhythmTag = 'NORMAL SINUS RHYTHM (NSR)';
  let rhythmTagColor: string | undefined;
  if (activeEcgRhythm === 'afib') {
    rhythmTag = 'ATRIAL FIBRILLATION (AF)';
    rhythmTagColor = 'var(--risk-high)';
  } else if (activeEcgRhythm === 'sinus-tachycardia') {
    rhythmTag = 'SINUS TACHYCARDIA';
    rhythmTagColor = 'var(--risk-moderate)';
  }

  // Dynamic SpO₂ from CVD disease parameters, fallback to 98%
  let spo2Value = '98%';
  let spo2Color = 'var(--risk-low)';
  if (activeDiseaseParams && activeDiseaseParams['SpO₂']) {
    spo2Value = String(activeDiseaseParams['SpO₂']);
    const numericSpo2 = parseInt(spo2Value, 10);
    if (!isNaN(numericSpo2)) {
      if (numericSpo2 < 93) spo2Color = 'var(--risk-high)';
      else if (numericSpo2 < 96) spo2Color = 'var(--risk-moderate)';
    }
  }

  const readouts: {
    label: string;
    value: string;
    tag?: string;
    tagColor?: string;
    valueColor?: string;
  }[] = [
      {
        label: 'BLOOD PRESSURE (BP)',
        value: `${snapshot.systolic}/${snapshot.diastolic} mmHg`,
        tag: bpInfo.shortLabel.toUpperCase(),
        tagColor: bpInfo.color,
      },
      {
        label: 'HEART RATE (HR)',
        value: `${snapshot.heartRate} BPM`,
        tag: rhythmTag,
        tagColor: rhythmTagColor,
      },
      {
        label: 'CORRECTED QT INTERVAL (QTC)',
        value: `${snapshot.qtcBazett} ms`,
        tag: qtcLabel,
        tagColor: qtcTagColor,
      },
      {
        label: 'ST SEGMENT',
        value: `${snapshot.stSegment.toFixed(2)} mV`,
        tag: stLabel,
        tagColor: stTagColor,
      },
      {
        label: 'PULSE TRANSIT TIME (PTT)',
        value: `${snapshot.pulseTransitTime} ms`,
      },
      {
        label: 'BLOOD OXYGEN SATURATION (SPO₂)',
        value: spo2Value,
        valueColor: spo2Color,
      },
    ];

  return (
    <div className="rp-cardiac-readouts">
      {readouts.map(({ label, value, tag, tagColor, valueColor }) => (
        <div key={label} className="rp-readout-row">
          <span className="rp-readout-label">{label}</span>
          <div className="rp-readout-right">
            <span
              className="rp-readout-value tabular-nums"
              style={valueColor ? { color: valueColor } : undefined}
            >
              {value}
            </span>
            {tag && (
              <span
                className="rp-readout-tag"
                style={tagColor ? { color: tagColor, borderColor: tagColor } : undefined}
              >
                {tag}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Mobile Bottom Sheet ──────────────────────────────────────────────────────

export function MobileRiskBadge({ onTap }: { onTap: () => void }) {
  const riskResult = useSimStore(s => s.riskResult);
  const band = riskResult?.band ?? 'Low';
  const color = getRiskColor(band);

  return (
    <button
      type="button"
      className="rp-fab"
      onClick={onTap}
      aria-label="Open risk panel"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '6px 12px',
        width: 'auto',
        borderRadius: '9999px',
        fontSize: '11px',
        fontWeight: 600,
      }}
    >
      <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: color }} />
      <span>{band} Risk</span>
    </button>
  );
}

function MobileBottomSheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);

  // Close on escape
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  // Prevent body scroll when open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  if (!open) return null;

  return (
    <div className="rp-bottom-sheet-overlay" onClick={onClose}>
      <div
        ref={sheetRef}
        className="rp-bottom-sheet"
        onClick={e => e.stopPropagation()}
      >
        <div className="rp-bottom-sheet-handle-row">
          <div className="rp-bottom-sheet-handle" />
          <button
            type="button"
            className="rp-bottom-sheet-close"
            onClick={onClose}
            aria-label="Close risk panel"
          >
            ✕
          </button>
        </div>
        <div className="rp-bottom-sheet-body">
          {children}
        </div>
      </div>
    </div>
  );
}

// ── Section 1b: Disease-Specific Risk ────────────────────────────────────────

function getSubScoreZone(val: number) {
  if (val <= 25) {
    return {
      color: 'var(--risk-low, #34C759)',
      label: 'Healthy',
    };
  }
  if (val <= 50) {
    return {
      color: 'var(--accent, #4A9DFF)',
      label: 'Watch',
    };
  }
  if (val <= 75) {
    return {
      color: 'var(--alert-amber, #FFB340)',
      label: 'Moderate',
    };
  }
  return {
    color: 'var(--alert-red, #FF453A)',
    label: 'High',
  };
}

function DiseaseSpecificRiskSection() {
  const diseaseSubScores = useSimStore(s => s.diseaseSubScores);

  const subScoreList = [
    {
      name: 'Atherosclerosis',
      score: diseaseSubScores?.atherosclerosis ?? 0,
    },
    {
      name: 'Myocardial Ischemia',
      score: diseaseSubScores?.myocardialIschemia ?? 0,
    },
    {
      name: 'Arrhythmia',
      score: diseaseSubScores?.arrhythmia ?? 0,
    },
    {
      name: 'Hypertensive Heart Disease',
      score: diseaseSubScores?.hypertensiveHeartDisease ?? 0,
    },
    {
      name: 'Heart Failure',
      score: diseaseSubScores?.heartFailure ?? 0,
    },
  ];

  return (
    <section className="rp-section rp-section-disease-risk" style={{ padding: 'var(--space-md) var(--space-md) var(--space-sm)' }}>
      <span
        className="rp-section-label"
        style={{
          fontSize: 10,
          textTransform: 'uppercase',
          color: 'var(--text-tertiary)',
          letterSpacing: '0.08em',
          fontWeight: 600,
          display: 'block',
          marginBottom: 10,
        }}
      >
        DISEASE-SPECIFIC RISK
      </span>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {subScoreList.map(({ name, score }) => {
          const zone = getSubScoreZone(score);
          const barPct = Math.max(0, Math.min(100, score));

          return (
            <div
              key={name}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(95px, 1fr) 75px 65px',
                alignItems: 'center',
                gap: 8,
              }}
            >
              {/* Left: disease name (13px --t2) */}
              <span
                style={{
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  fontWeight: 500,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={name}
              >
                {name}
              </span>

              {/* Center: thin horizontal bar (0 to 100) */}
              <div
                style={{
                  position: 'relative',
                  height: 4,
                  borderRadius: 2,
                  background: 'var(--border)',
                  width: '100%',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${barPct}%`,
                    height: '100%',
                    background: zone.color,
                    borderRadius: 2,
                    transition: 'width 0.35s ease, background-color 0.35s ease',
                  }}
                />
              </div>

              {/* Right: numeric score (13px tabular-nums) + band label (10px) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'flex-end',
                  gap: 4,
                }}
              >
                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: zone.color,
                  }}
                >
                  {Math.round(score)}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 500,
                    color: zone.color,
                  }}
                >
                  {zone.label}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footnote below all 5 rows: 9px --t4 */}
      <div
        style={{
          fontSize: 10,
          color: 'var(--text-tertiary)',
          marginTop: 10,
          lineHeight: 1.4,
          borderTop: '1px solid var(--border)',
          paddingTop: 8,
        }}
      >
        Sub-scores are weighted composites from existing sensor parameters. FAI and CAC, when entered, contribute to Atherosclerosis risk only. Not individually clinically validated — research simulator.
      </div>
    </section>
  );
}

// ── Main Export: RightPanelContent ────────────────────────────────────────────

export function RightPanelContent() {
  const riskResult = useSimStore(s => s.riskResult);
  const band = riskResult?.band ?? 'Low';
  const score = riskResult?.score ?? 0;
  const lipidConf = riskResult?.lipidConfidence ?? 1.0;
  const fromModel = riskResult?.source === 'cad-model';

  return (
    <div className="rp-content">
      {/* ── Section 1: CAD Risk Score ──────────────────────────────── */}
      <section className="rp-section rp-section-gauge">
        <span className="rp-section-label">
          {fromModel ? 'CHANCE OF CORONARY ARTERY DISEASE (CAD)' : 'CORONARY ARTERY DISEASE (CAD) RISK SCORE'}
        </span>
        <RiskArcGauge score={score} band={band} />
        <span className="rp-confidence tabular-nums">
          {fromModel
            ? `Trained model · held-out ROC-AUC ${CAD_MODEL_INFO.heldoutAuroc.toFixed(2)}`
            : `Rule-based score · confidence ${Math.round(lipidConf * 100)}%`}
        </span>
        {/* Risk Score Meaning Summary */}
        <div
          style={{
            marginTop: '10px',
            padding: '10px 12px',
            background: 'var(--surface-alt)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            fontSize: '11px',
            lineHeight: '1.5',
            color: 'var(--text-secondary)',
          }}
        >
          <div style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-tertiary)', marginBottom: '6px' }}>
            What This Means
          </div>
          <div style={{ color: 'var(--text-primary)', marginBottom: '8px' }}>
            {fromModel
              ? `The trained model estimates a ${score}% chance of CAD (50%+ narrowing of a coronary artery on angiography) from the current inputs. ${
                  band === 'Low'
                    ? 'Few of the features it learned from point to CAD.'
                    : band === 'Moderate'
                      ? 'Some features point to CAD; worth monitoring and addressing the modifiable risk factors.'
                      : 'CAD is more likely than not; clinical evaluation is advisable.'
                }`
              : band === 'Low'
                ? 'Based on the current simulator inputs, the calculated score falls within the Low Risk category. Current cardiovascular risk indicators are generally within the normal range.'
                : band === 'Moderate'
                  ? 'The calculated score indicates Moderate Risk. Some contributing factors are elevated and may warrant closer monitoring or lifestyle modifications.'
                  : 'The calculated score indicates High Risk. Multiple contributing factors are significantly elevated. Urgent clinical evaluation is recommended.'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '10px' }}>
            {CAD_BAND_LEGEND.map((b) => (
              <div key={b.band} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{b.range}</span>
                <span>{b.band}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: '10px', color: 'var(--text-tertiary)', marginTop: '6px' }}>
            Trained on cath-lab patients, so it reads higher than for the general population. Research prototype, not for clinical use.
          </div>
        </div>
      </section>

      {/* ── Section 1b: Disease-Specific Risk ──────────────────────── */}
      <DiseaseSpecificRiskSection />

      {/* ── Section 2: Contributions ──────────────────────────────── */}
      <section className="rp-section rp-section-contributions">
        <span className="rp-section-label">RULE-BASED CONTRIBUTIONS</span>
        <ContributionsSection />
      </section>
    </div>
  );
}

// ── Mobile-aware wrapper used by AppShell ────────────────────────────────────

export function RightPanelMobileWrapper() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const close = useCallback(() => setSheetOpen(false), []);
  const open = useCallback(() => setSheetOpen(true), []);

  return (
    <>
      {/* Badge visible only on mobile — in topbar */}
      <MobileRiskBadge onTap={open} />
      <MobileBottomSheet open={sheetOpen} onClose={close}>
        <RightPanelContent />
      </MobileBottomSheet>
    </>
  );
}
