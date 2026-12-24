import { Info } from 'lucide-react';
import { bandTokens, formatChance, useReportView } from '@/features/reportView';

export function RiskScoreHero() {
  // Report values only (features/reportView): a report finding that already answers the CAD
  // question, else the trained model's estimate, else "not enough data in your report".
  const { headline, assumed, cad } = useReportView();
  // report values that pushed the estimate up most ("Age 78, diabetes, male sex")
  const reasons = (cad?.raising ?? []).map((f, i) => (i === 0 ? f.label : f.label.charAt(0).toLowerCase() + f.label.slice(1)));
  const isModel = headline.kind === 'model';
  const band = headline.kind === 'none' || headline.kind === 'insufficient' ? undefined : headline.band;
  const score = isModel ? Math.max(0, Math.min(100, Math.round(headline.probability * 100))) : 0;
  const tokens = bandTokens(band);
  const bandLabel = band ? `${band} Risk` : 'No result';
  const bandColor = tokens.color;
  const bandBg = tokens.bg;
  const bandBorder = tokens.border;

  // Circular progress ring geometry
  const radius = 54;
  const strokeWidth = 9;
  const circumference = 2 * Math.PI * radius; // ~339.29
  const ringFraction = isModel ? score / 100 : band ? 1 : 0;
  const offset = circumference - ringFraction * circumference;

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
            <span className="overview-risk-percentage" style={{ color: 'var(--t1)', ...(isModel && (headline.probability >= 0.995 || headline.probability < 0.005) ? { fontSize: '0.78em' } : {}) }}>
              {isModel ? formatChance(headline.probability) : band ? '!' : '—'}
            </span>
            <span className="overview-risk-center-label">
              {isModel ? 'CAD RISK' : band ? 'IN REPORT' : 'NO RESULT'}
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
          {headline.kind === 'none' ? 'Estimated risk' : headline.title}
        </h3>
        {/* the compact dashboard hides this text, except when it says why there is no result */}
        <p className={`overview-risk-meaning-p${headline.kind === 'insufficient' ? ' overview-risk-meaning-keep' : ''}`}>
          {headline.kind === 'none' ? 'Upload a report to see a result.' : headline.detail}
        </p>
        {isModel && reasons.length > 0 && (
          <p className="overview-risk-reasons">
            <strong>Main reasons:</strong> {reasons.join(', ')}.
          </p>
        )}
        {isModel && (
          <p className="overview-risk-assumed">
            The model learned from patients already referred for an angiogram, so it reads higher than for a routine check-up.
          </p>
        )}
        {isModel && assumed.length > 0 && (
          <p className="overview-risk-assumed">
            Not in your report, so assumed: {assumed.join(', ')}.
          </p>
        )}
        <details className="overview-risk-details">
          <summary>
            <Info className="overview-risk-info-icon" />
            How is this worked out?
          </summary>
          <p>
            Everything here comes from the report you uploaded. A trained model estimates the chance of coronary
            artery disease from age, sex, blood pressure, heart rate, fasting glucose, triglycerides, high blood pressure,
            diabetes, smoking, family history and chest pain. It was trained on patients referred for angiography, so it
            reads higher than for the general population. When your report already shows significant narrowing or known
            heart disease, that finding is shown instead. Research prototype, not a diagnosis.
          </p>
        </details>
      </div>
    </section>
  );
}
