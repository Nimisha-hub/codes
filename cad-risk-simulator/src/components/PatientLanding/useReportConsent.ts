/**
 * Patient consent for report upload
 * =================================
 * Reports can only be uploaded after the patient ticks the consent box on the
 * Patient Overview. Consent lasts for this browser tab (sessionStorage), so a
 * refresh keeps it and a new visit asks again. Unticking the box withdraws it.
 */
import { useCallback, useState } from 'react';

const CONSENT_KEY = 'arohan_report_consent_v1';

function readConsent(): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(CONSENT_KEY) : null;
  } catch {
    return null;
  }
}

export function useReportConsent() {
  /** ISO time the patient agreed, or null when they haven't */
  const [consentedAt, setConsentedAt] = useState<string | null>(readConsent);

  const setConsent = useCallback((agreed: boolean) => {
    const value = agreed ? new Date().toISOString() : null;
    try {
      if (value) window.sessionStorage.setItem(CONSENT_KEY, value);
      else window.sessionStorage.removeItem(CONSENT_KEY);
    } catch {
      // storage unavailable: consent still holds for this page view
    }
    setConsentedAt(value);
  }, []);

  return { consented: consentedAt !== null, consentedAt, setConsent };
}
