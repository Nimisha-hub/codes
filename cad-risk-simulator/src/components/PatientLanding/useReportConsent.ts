/**
 * Patient consent for report upload
 * =================================
 * Reports can only be uploaded, and the dashboard opened, after the patient ticks the
 * consent box on the Patient Overview. Consent is kept in memory only: it holds while the
 * patient moves between pages, and a refresh or a new visit asks again (the uploaded
 * report is not kept across a refresh either). Unticking the box withdraws it.
 */
import { create } from 'zustand';

/** Consent used to be saved for the browser tab; that saved value is cleared on load. */
const OLD_CONSENT_KEY = 'arohan_report_consent_v1';
try {
  if (typeof window !== 'undefined') window.sessionStorage.removeItem(OLD_CONSENT_KEY);
} catch {
  // storage unavailable: nothing to clear
}

interface ConsentState {
  /** ISO time the patient agreed, or null when they haven't */
  consentedAt: string | null;
  setConsent: (agreed: boolean) => void;
}

const useConsentStore = create<ConsentState>((set) => ({
  consentedAt: null,
  setConsent: (agreed) => set({ consentedAt: agreed ? new Date().toISOString() : null }),
}));

export function useReportConsent() {
  const consentedAt = useConsentStore((s) => s.consentedAt);
  const setConsent = useConsentStore((s) => s.setConsent);
  return { consented: consentedAt !== null, consentedAt, setConsent };
}
