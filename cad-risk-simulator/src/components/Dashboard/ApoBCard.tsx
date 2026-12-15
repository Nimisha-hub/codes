/**
 * ApoB Card — Dashboard Readout
 * ==============================
 * Displays the calculated ApoB estimate and derived lipid panel values
 * (Non-HDL-C, LDL-C via Friedewald) from the Lab Report inputs.
 *
 * Styling: uses panel-card-alt — same surface as the existing PPG lipid
 * readout cards. No new colors introduced.
 *
 * Source data: labInputs and apoBPanel from the Zustand store.
 * These are populated by the ControlPanel's Lab Report section and are
 * NOT produced by the sensor fusion pipeline.
 */

import React from 'react';
import { useSimStore } from '../../store/simStore';
import { useShallow } from 'zustand/react/shallow';
import { RangeIndicator } from '../RangeIndicator';
import { apoRatioFromState } from '../../features/apoRatio';

export function ApoBCard() {
  const { apoBPanel, labInputs, apoA1, ratioValue } = useSimStore(
    useShallow((s) => ({
      apoBPanel: s.apoBPanel,
      labInputs: s.labInputs,
      apoA1: s.apoA1,
      ratioValue: apoRatioFromState(s)?.value,
    }))
  );

  const { apoB, ldl, nonHDL, friedewaldValid } = apoBPanel;

  // ApoB clinical thresholds (AHA/ACC 2018; ESC/EAS 2019):
  // < 80 mg/dL  — near-optimal / low risk
  // 80–99 mg/dL — borderline
  // ≥ 100 mg/dL — elevated (primary treatment target threshold)
  const apoBColor =
    apoB >= 100
      ? 'var(--alert-red)'
      : apoB >= 80
      ? 'var(--alert-amber)'
      : 'var(--text-secondary)';

  const apoBLabel =
    apoB >= 100 ? '⚠ Elevated' : apoB >= 80 ? 'Borderline' : 'Near-Optimal';

  return (
    <div id="readout-apob" className="panel-card-alt flex flex-col justify-between" style={{ padding: 'var(--space-md)' }}>
      {/* Header row */}
      <div className="flex items-center justify-between">
        <span className="eyebrow-label">Apolipoprotein B (ApoB) (est.)</span>
        <span
          style={{
            fontSize: 9,
            color: 'var(--text-tertiary)',
            fontWeight: 400,
            textTransform: 'none',
            letterSpacing: 0,
          }}
        >
          Non-HDL regression
        </span>
      </div>

      {/* Primary value */}
      <div
        className="flex items-baseline"
        style={{ gap: 'var(--space-xs)', margin: 'var(--space-sm) 0' }}
      >
        <span
          className="text-[22px] font-semibold tabular-nums"
          style={{ color: apoBColor }}
        >
          {apoB.toFixed(1)}
        </span>
        <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          mg/dL
        </span>
      </div>

      {/* Sub-label */}
      <span className="text-[11px]" style={{ color: apoBColor }}>
        {apoBLabel}
      </span>

      {/* Measured ApoA1 from an applied lab report */}
      <div className="flex items-center justify-between" style={{ marginTop: 'var(--space-sm)' }}>
        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          Apolipoprotein A1 (ApoA1)
        </span>
        <span className="text-[13px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
          {apoA1 != null ? `${apoA1} mg/dL` : 'Not available'}
        </span>
      </div>

      {/* Divider */}
      <div
        style={{
          borderTop: '1px solid var(--border)',
          margin: 'var(--space-sm) 0',
        }}
      />

      {/* Derived values row */}
      <div className="flex flex-col" style={{ gap: 4 }}>
        {/* Non-HDL-C */}
        <div className="flex items-center justify-between">
          <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
            Non-HDL Cholesterol (Non-HDL-C)
          </span>
          <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {nonHDL.toFixed(0)} mg/dL
          </span>
        </div>

        {/* LDL-C (Friedewald) */}
        <div className="flex items-center justify-between">
          <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
            LDL Cholesterol (LDL-C) (Friedewald)
          </span>
          <span
            className="text-[11px] font-medium tabular-nums"
            style={{
              color: friedewaldValid ? 'var(--text-primary)' : 'var(--text-tertiary)',
            }}
          >
            {friedewaldValid ? `${ldl.toFixed(0)} mg/dL` : 'N/A (TG > 400)'}
          </span>
        </div>

        {/* Inputs used */}
        <div className="flex items-center justify-between" style={{ marginTop: 2 }}>
          <span className="text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
            Total Cholesterol {labInputs.totalCholesterol} · HDL {labInputs.hdl} · Triglycerides {labInputs.triglycerides}
            {labInputs.trigsManuallySet ? ' (lab)' : ' (PPG est.)'}
          </span>
        </div>
      </div>

      {/* ── Reference range indicators ──────────────────────────────────── */}
      <div
        style={{
          borderTop: '1px solid var(--border)',
          marginTop: 'var(--space-xs)',
          paddingTop: 'var(--space-xs)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-sm)',
        }}
      >
        {/* ApoB range */}
        <div>
          <span className="text-[9px]" style={{ color: 'var(--text-tertiary)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>ApoB</span>
          <RangeIndicator rangeKey="apoB" value={apoB} />
        </div>

        {/* LDL range — only when Friedewald is valid */}
        {friedewaldValid && (
          <div>
            <span className="text-[9px]" style={{ color: 'var(--text-tertiary)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>LDL-C</span>
            <RangeIndicator rangeKey="ldl" value={ldl} />
          </div>
        )}

        {/* HDL range */}
        <div>
          <span className="text-[9px]" style={{ color: 'var(--text-tertiary)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>HDL-C</span>
          <RangeIndicator rangeKey="hdl" value={labInputs.hdl} />
        </div>

        {/* ApoB/ApoA1 ratio: measured only (report ratio, else ApoB ÷ measured ApoA1) */}
        <div>
          <span className="text-[9px]" style={{ color: 'var(--text-tertiary)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>ApoB/ApoA1 Ratio</span>
          {ratioValue !== undefined ? (
            <RangeIndicator rangeKey="apoBApoA1Ratio" value={parseFloat(ratioValue.toFixed(2))} />
          ) : (
            <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              Not available: needs a measured ApoA1
            </span>
          )}
        </div>
      </div>

      {/* Formula attribution */}
      <span
        className="text-[9px]"
        style={{ color: 'var(--text-tertiary)', marginTop: 4, lineHeight: 1.3 }}
      >
        Calculated from Total Cholesterol, HDL, Triglycerides
        <br />
        Sniderman et al. (2012) Non-HDL-C regression · Not a direct lab measurement
      </span>
    </div>
  );
}
