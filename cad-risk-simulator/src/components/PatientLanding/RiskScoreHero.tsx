import { useSimStore } from '@/store/simStore';
import { Info } from 'lucide-react';
import { CAD_BANDS } from '@/ml/cadModel';

export function RiskScoreHero() {
  const riskResult = useSimStore((s) => s.riskResult);
  const activeProfile = useSimStore((s) => s.activeProfile);
  const uploadedReport = useSimStore((s) => s.uploadedReport);
  const hasAppliedReport = uploadedReport?.status === 'applied';

  // The trained CAD model's chance of CAD (store: riskResult.score = P x 100)
  const score = Math.max(0, Math.min(100, Math.round(riskResult?.score ?? 0)));
  const fromModel = riskResult?.source === 'cad-model';

  // Same bands as the rest of the dashboard (CAD_BANDS: under 20 / 20-49 / 50+)
  const isHigh = score >= CAD_BANDS.high * 100;
  const isMod = !isHigh && score >= CAD_BANDS.moderate * 100;
  const bandLabel = isHigh ? 'High Risk' : isMod ? 'Moderate Risk' : 'Low Risk';
  const bandColor = isHigh ? 'var(--risk-high)' : isMod ? 'var(--risk-mod)' : 'var(--risk-low)';
  const bandBg = isHigh ? 'var(--risk-high-bg)' : isMod ? 'var(--risk-mod-bg)' : 'var(--risk-low-bg)';
  const bandBorder = isHigh ? 'var(--risk-high-border)' : isMod ? 'var(--risk-mod-border)' : 'var(--risk-low-border)';

  // Circular progress ring geometry
  const radius = 54;
  const strokeWidth = 9;
  const circumference = 2 * Math.PI * radius; // ~339.29
  const offset = circumference - (score / 100) * circumference;

  return (
    <section className="overview-card overview-risk-score-card" id="card-risk-score" aria-labelledby="risk-score-title">
      {/* LEFT: Circular Progress Ring & Status Badge */}
      <div className="overview-risk-gauge-container">
        <div className="overview-risk-ring-wrapper">
          <svg
            width="140"
            height="140"
            viewBox="0 0 140 140"
            className="overview-risk-svg"
          >
            {/* Background Track */}
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="var(--surface-2)"
              strokeWidth={strokeWidth}
            />
            {/* Animated Colored Progress Ring */}
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={bandColor}
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              strokeLinecap="round"
              transform="rotate(-90 70 70)"
              style={{ transition: 'stroke-dashoffset 0.8s ease' }}
            />
          </svg>

          {/* Centered Percentage and Label */}
          <div className="overview-risk-center-content">
            <span className="overview-risk-percentage" style={{ color: 'var(--t1)' }}>
              {score}%
            </span>
            <span className="overview-risk-center-label">
              RISK SCORE
            </span>
          </div>
        </div>

        {/* Status Badge */}
        <div
          className="overview-risk-status-badge"
          style={{
            backgroundColor: bandBg,
            borderColor: bandBorder,
            color: bandColor,
          }}
        >
          <span
            className="overview-risk-status-dot"
            style={{ backgroundColor: bandColor }}
          />
          {bandLabel}
        </div>

      </div>

      <div className="overview-risk-text-section">
        <h3 className="overview-risk-meaning-heading" id="risk-score-title">
          Estimated risk
        </h3>

        <p className="overview-risk-meaning-p">
          {fromModel
            ? 'Chance of coronary artery disease (50%+ narrowing of a coronary artery). Under 20% is low, 20–49% moderate, 50% or more high.'
            : 'Lower scores indicate lower estimated cardiovascular risk.'}
        </p>

        <details className="overview-risk-details">
          <summary>
            <Info className="overview-risk-info-icon" />
            How is this estimated?
          </summary>
          <p>
            {fromModel
              ? 'A trained model estimates it from age, sex, blood pressure, heart rate, blood sugar, triglycerides, smoking, family history and chest pain. It was trained on patients referred for angiography, so it reads higher than for the general population. Research prototype, not a diagnosis.'
              : 'This simulation uses available readings, lab results and patient information. It is not a diagnosis.'}
          </p>
        </details>
      </div>
    </section>
  );
}
