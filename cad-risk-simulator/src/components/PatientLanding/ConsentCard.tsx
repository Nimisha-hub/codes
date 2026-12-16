import { forwardRef } from 'react';
import { ClipboardCheck } from 'lucide-react';

interface ConsentCardProps {
  consented: boolean;
  consentedAt: string | null;
  onChange: (agreed: boolean) => void;
  /** set when the patient tried to upload before agreeing */
  prompted: boolean;
}

/**
 * Patient consent shown before report upload. The checkbox is the only way to
 * enable uploading; unticking it withdraws consent.
 */
export const ConsentCard = forwardRef<HTMLInputElement, ConsentCardProps>(function ConsentCard(
  { consented, consentedAt, onChange, prompted },
  checkboxRef
) {
  const agreedTime = consentedAt
    ? new Date(consentedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <section
      className={`overview-consent${prompted && !consented ? ' overview-consent-prompted' : ''}${consented ? ' overview-consent-given' : ''}`}
      aria-labelledby="overview-consent-title"
    >
      <header className="overview-consent-header">
        <ClipboardCheck aria-hidden="true" />
        <h2 id="overview-consent-title">Patient consent</h2>
      </header>
      <p className="overview-consent-intro">Before you upload a report, please read the following:</p>
      <ul className="overview-consent-points">
        <li>
          All personal identifiers are removed, and only anonymized, aggregated insights appear on the public
          dashboard.
        </li>
        <li>
          We comply with the Digital Personal Data Protection (DPDP) Act, 2023, never share your personal data with
          third parties, and let you withdraw consent or request deletion anytime.
        </li>
      </ul>
      <label className="overview-consent-check">
        <input
          ref={checkboxRef}
          type="checkbox"
          checked={consented}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={prompted && !consented ? 'overview-consent-needed' : undefined}
        />
        <span>
          I consent to Hasprana Health Care Solutions Private Limited for processing my uploaded report for
          research.
        </span>
      </label>
      <p className="overview-consent-note">Results are research estimates, not a diagnosis or medical advice.</p>
      {prompted && !consented && (
        <p id="overview-consent-needed" className="overview-consent-needed" role="alert">
          Please agree to the consent above before uploading a report.
        </p>
      )}
      {consented && agreedTime && (
        <p className="overview-consent-status">Agreed at {agreedTime}. Untick the box to withdraw.</p>
      )}
    </section>
  );
});
