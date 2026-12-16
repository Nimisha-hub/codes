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
          This is a research prototype. Its results are estimates, not a diagnosis or medical advice. Talk to a
          doctor about your heart health.
        </li>
        <li>
          Your report is read in this browser. It isn&apos;t uploaded or stored on a server, and it&apos;s cleared
          when you close this tab.
        </li>
        <li>
          If you open the full patient report, your risk result and test values (not your name or ID) are sent to
          our server and an AI service (Groq) to write plain-language explanations.
        </li>
        <li>Only upload your own report, or one you have permission to share.</li>
      </ul>
      <label className="overview-consent-check">
        <input
          ref={checkboxRef}
          type="checkbox"
          checked={consented}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={prompted && !consented ? 'overview-consent-needed' : undefined}
        />
        <span>I have read this and agree to my report being processed as described.</span>
      </label>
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
