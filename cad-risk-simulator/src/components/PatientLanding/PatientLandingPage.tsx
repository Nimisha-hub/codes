import { useEffect, useRef, useState } from 'react';
import { useSimStore } from '@/store/simStore';
import { PatientHeader } from './PatientHeader';
import { PatientHeroScenario } from './PatientHeroScenario';
import { RiskScoreHero } from './RiskScoreHero';
import { CardiovascularMetricsHierarchy } from './CardiovascularMetricsHierarchy';
import { InsightsSection } from './InsightsSection';
import { DashboardClinicalFindings } from './DashboardClinicalFindings';
import { ReportContentsCard } from './ReportContentsCard';
import { ReportUploadModal } from './ReportUploadModal';
import { ConsentCard } from './ConsentCard';
import { HealthyHeartShowcase } from './HealthyHeartShowcase';
import { useReportConsent } from './useReportConsent';
import { DashboardPreview } from './DashboardPreview';
import type { DashboardPage } from './DashboardPreview';
import type { VisitHistoryEntry } from './AnalysisPages';
import {
  FileText,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import './PatientLanding.css';

export function PatientLandingPage() {
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const { consented, consentedAt, setConsent } = useReportConsent();
  const [consentPrompted, setConsentPrompted] = useState(false);
  const consentCheckboxRef = useRef<HTMLInputElement>(null);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [dashboardPage, setDashboardPage] = useState<DashboardPage>('dashboard');
  const [visitHistory, setVisitHistory] = useState<VisitHistoryEntry[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
  );
  const pageLabels: Record<DashboardPage, string> = {
    dashboard: 'Dashboard',
    waveforms: 'Live Waveforms',
    'patient-profile': 'Patient Profile',
    'lab-report': 'Lab Report',
    'patient-report': 'Patient Report',
    'patient-report-full': 'Full Patient Report',
    scenarios: 'Scenarios',
    echonext: 'EchoNext CNN',
    riskengine: 'Risk Engine',
    fusion: 'Fusion Layers',
    heart3d: '3D Heart Visualization',
    healthytip: 'Healthy Tips',
    simlogs: 'Sim Logs',
    history: 'History',
    info: 'Info',
  };
  const recordVisit = (page: DashboardPage) => {
    setVisitHistory(current => [
      { page: pageLabels[page], time: new Date().toISOString() },
      ...current,
    ].slice(0, 20));
  };
  const navigateDashboard = (page: DashboardPage) => {
    recordVisit(page);
    setDashboardPage(page);
  };

  // Determine whether a report has been successfully processed
  const uploadedReport = useSimStore((s) => s.uploadedReport);
  const deleteReportData = useSimStore((s) => s.deleteReportData);

  // Withdrawing consent deletes the report (nothing is stored outside this browser tab)
  const withdrawConsent = () => {
    deleteReportData();
    setConsent(false);
    setDashboardOpen(false);
  };
  const hasAppliedReport = uploadedReport?.status === 'applied';

  // Every upload button goes through here: no upload without the patient's consent.
  // Without it, return to the Patient Overview and point at the consent box.
  const requestUpload = () => {
    if (consented) {
      setUploadModalOpen(true);
      return;
    }
    setDashboardOpen(false);
    setConsentPrompted(true);
  };

  useEffect(() => {
    if (consentPrompted && !consented && !dashboardOpen) {
      const box = consentCheckboxRef.current;
      box?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      box?.focus({ preventScroll: true });
    }
  }, [consentPrompted, consented, dashboardOpen]);

  // The dashboard is reached only with the patient's consent (the button is disabled until then)
  const openDashboard = () => {
    if (!consented) {
      setConsentPrompted(true);
      return;
    }
    recordVisit('dashboard');
    setDashboardPage('dashboard');
    setDashboardOpen(true);
  };

  const handleReportApplied = () => {
    setDashboardPage('dashboard');
    setDashboardOpen(true);
  };

  return (
    <div
      className={`overview-page${dashboardOpen ? ' overview-page-dashboard' : ''}`}
      id="patient-landing-page"
      data-theme={theme}
    >
      {dashboardOpen && consented ? (
        <DashboardPreview
          activePage={dashboardPage}
          onNavigate={navigateDashboard}
          onOpenOverview={() => setDashboardOpen(false)}
          onOpenUpload={requestUpload}
          visitHistory={visitHistory}
        />
      ) : (
        <>
          <PatientHeader
            onOpenUpload={requestUpload}
            onOpenDashboard={openDashboard}
            locked={!consented}
            theme={theme}
            onToggleTheme={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
            showThemeToggle={!hasAppliedReport}
          />

          {hasAppliedReport ? (
            <>
              <PatientHeroScenario />
              <main className="overview-main-container">
                <div className="overview-grid-layout">
                  <div className="overview-col-left">
                    <RiskScoreHero />
                    <CardiovascularMetricsHierarchy />
                    <InsightsSection />
                  </div>

                  <div className="overview-col-right">
                    <DashboardClinicalFindings />
                    <ReportContentsCard />
                  </div>
                </div>

                <section className="overview-data-controls" aria-label="Your data">
                  <ShieldCheck aria-hidden="true" />
                  <p>
                    Your report was de-identified when you submitted it: name, patient ID and file name removed. You
                    are shown as <strong>{uploadedReport?.patientId ?? 'an anonymous patient'}</strong>.
                  </p>
                  <button type="button" className="overview-data-withdraw" onClick={withdrawConsent}>
                    Withdraw consent and delete my data
                  </button>
                </section>
              </main>
            </>
          ) : (
            <main className="overview-main-container overview-empty-state-container overview-split">
              <div className="overview-split-left">
                <div className="overview-empty-state">
                  <div className="overview-empty-intro">
                    <div className="overview-empty-icon-wrap">
                      <ShieldCheck className="overview-empty-icon" aria-hidden="true" />
                    </div>
                    <h1 className="overview-empty-title">Patient Cardiovascular Intelligence Platform</h1>
                    <p className="overview-empty-desc">
                      Upload your clinical reports to view your cardiovascular assessment.
                    </p>
                  </div>

                  <ConsentCard
                    ref={consentCheckboxRef}
                    consented={consented}
                    consentedAt={consentedAt}
                    onChange={(agreed) => {
                      setConsent(agreed);
                      if (agreed) setConsentPrompted(false);
                    }}
                    prompted={consentPrompted}
                  />

                  <button
                    type="button"
                    className="overview-empty-dropzone"
                    onClick={requestUpload}
                    aria-haspopup="dialog"
                    aria-disabled={!consented}
                    data-locked={!consented}
                  >
                    <div className="overview-empty-dropzone-icon-box">
                      <UploadCloud aria-hidden="true" />
                    </div>
                    <div className="overview-empty-dropzone-text">
                      <span className="overview-empty-dropzone-title">Upload multiple reports</span>
                      <span className="overview-empty-dropzone-subtitle">
                        {consented ? 'PDF, JPG, PNG or TXT' : 'Agree to the consent above to upload'}
                      </span>
                    </div>
                  </button>

                  {uploadedReport?.status === 'analyzing' && (
                    <div className="overview-empty-status overview-empty-status-processing">
                      <div className="overview-empty-spinner" />
                      <span>{uploadedReport.analysisStatusText || 'Processing report...'}</span>
                    </div>
                  )}
                  {uploadedReport?.status === 'error' && (
                    <div className="overview-empty-status overview-empty-status-error">
                      <span className="overview-empty-status-error-icon">⚠</span>
                      <span>{uploadedReport.analysisStatusText || 'Failed to process report.'}</span>
                    </div>
                  )}

                  <div className="overview-empty-privacy">
                    <FileText aria-hidden="true" />
                    <span>Reports are processed privately in your browser</span>
                  </div>
                </div>
              </div>

              <div className="overview-split-right">
                <HealthyHeartShowcase />
              </div>
            </main>
          )}
        </>
      )}

      <ReportUploadModal
        open={uploadModalOpen}
        onOpenChange={setUploadModalOpen}
        onReportApplied={handleReportApplied}
      />
    </div>
  );
}
