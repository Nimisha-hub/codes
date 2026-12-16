import {
  Activity,
  BookOpen,
  Brain,
  ClipboardList,
  Eye,
  FileText,
  Heart,
  History,
  Info,
  Layers,
  LayoutDashboard,
  Lightbulb,
  PanelsTopLeft,
  ScanHeart,
  ScrollText,
  UserRound,
  UploadCloud,
} from 'lucide-react';
import { PatientHeroScenario, usePatientScenarioStatus } from './PatientHeroScenario';
import { RiskScoreHero } from './RiskScoreHero';
import { CardiovascularMetricsHierarchy } from './CardiovascularMetricsHierarchy';
import { RiskTrendSection } from './RiskTrendSection';
import { DiseaseRiskSection } from './DiseaseRiskSection';
import { LiveWaveformsPreview } from './LiveWaveformsPreview';
import { LabReportPreview } from './LabReportPreview';
import { PatientReportPreview } from './PatientReportPreview';
import { ScenarioPreview } from './ScenarioPreview';
import { ScenarioMenu } from './ScenarioMenu';
import { HeartOverviewModule } from './HeartOverviewModule';
import { DashboardClinicalFindings } from './DashboardClinicalFindings';
import { PatientProfilePage } from '../pages/PatientProfilePage';
import { PatientReportPage } from '../pages/PatientReportPage';
import {
  EchoNextPreview,
  FusionLayersPreview,
  HealthyTipsPreview,
  HistoryPreview,
  InfoPreview,
  RiskEnginePreview,
  SimLogsPreview,
} from './AnalysisPages';
import type { VisitHistoryEntry } from './AnalysisPages';
import { HeartVisualizationPreview } from './HeartVisualizationPreview';
import './DashboardPreview.css';

export type DashboardPage =
  | 'dashboard'
  | 'waveforms'
  | 'patient-profile'
  | 'lab-report'
  | 'patient-report'
  | 'patient-report-full'
  | 'scenarios'
  | 'echonext'
  | 'riskengine'
  | 'fusion'
  | 'heart3d'
  | 'healthytip'
  | 'simlogs'
  | 'history'
  | 'info';

const pageTitles: Record<DashboardPage, string> = {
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

interface DashboardPreviewProps {
  activePage: DashboardPage;
  onNavigate: (page: DashboardPage) => void;
  onOpenOverview: () => void;
  onOpenUpload: () => void;
  visitHistory: VisitHistoryEntry[];
}

export function DashboardPreview({
  activePage,
  onNavigate,
  onOpenOverview,
  onOpenUpload,
  visitHistory,
}: DashboardPreviewProps) {
  const { scenarioName, riskLevel } = usePatientScenarioStatus();
  const now = new Date();
  const timestamp = `${new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: '2-digit',
  }).format(now)} · ${new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now)}`;
  const riskLabel =
    riskLevel === 'low'
      ? 'Low Risk'
      : riskLevel === 'high'
        ? 'High Risk'
        : 'Moderate Risk';

  return (
    <div className="dashboard-preview">
      <aside className="dashboard-sidebar" aria-label="Dashboard navigation">
        <div className="dashboard-brand">
          <img src="/arohan-logo.png" alt="Arohan" />
        </div>

        <nav className="dashboard-nav" aria-label="Dashboard navigation">
          <div className="dashboard-nav-group">
            <span className="dashboard-nav-label">MONITOR</span>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'dashboard' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'dashboard' ? 'page' : undefined}
              aria-label="Dashboard"
              onClick={() => onNavigate('dashboard')}
              title="Dashboard"
            >
              <LayoutDashboard aria-hidden="true" />
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'waveforms' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'waveforms' ? 'page' : undefined}
              aria-label="Live Waveforms"
              onClick={() => onNavigate('waveforms')}
              title="Live Waveforms"
            >
              <Activity aria-hidden="true" />
              <span>Live Waveforms</span>
            </button>
          </div>

          <div className="dashboard-nav-group">
            <span className="dashboard-nav-label">PATIENT</span>
            <button
              type="button"
              className="dashboard-nav-item"
              aria-label="Patient Overview"
              onClick={onOpenOverview}
              title="Patient Overview"
            >
              <Eye aria-hidden="true" />
              <span>Patient Overview</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'patient-profile' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'patient-profile' ? 'page' : undefined}
              aria-label="Patient Profile"
              onClick={() => onNavigate('patient-profile')}
              title="Patient Profile"
            >
              <UserRound aria-hidden="true" />
              <span>Patient Profile</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'lab-report' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'lab-report' ? 'page' : undefined}
              aria-label="Lab Report"
              onClick={() => onNavigate('lab-report')}
              title="Lab Report"
            >
              <FileText aria-hidden="true" />
              <span>Lab Report</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'patient-report' || activePage === 'patient-report-full' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'patient-report' || activePage === 'patient-report-full' ? 'page' : undefined}
              aria-label="Patient Report"
              onClick={() => onNavigate('patient-report')}
              title="Patient Report"
            >
              <ClipboardList aria-hidden="true" />
              <span>Patient Report</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'scenarios' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'scenarios' ? 'page' : undefined}
              aria-label="Scenarios"
              onClick={() => onNavigate('scenarios')}
              title="Scenarios"
            >
              <PanelsTopLeft aria-hidden="true" />
              <span>Scenarios</span>
            </button>
          </div>

          <div className="dashboard-nav-group">
            <span className="dashboard-nav-label">ANALYSIS</span>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'echonext' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'echonext' ? 'page' : undefined}
              aria-label="EchoNext CNN"
              onClick={() => onNavigate('echonext')}
              title="EchoNext CNN"
            >
              <Brain aria-hidden="true" />
              <span>EchoNext CNN</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'riskengine' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'riskengine' ? 'page' : undefined}
              aria-label="Risk Engine"
              onClick={() => onNavigate('riskengine')}
              title="Risk Engine"
            >
              <ScanHeart aria-hidden="true" />
              <span>Risk Engine</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'fusion' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'fusion' ? 'page' : undefined}
              aria-label="Fusion Layers"
              onClick={() => onNavigate('fusion')}
              title="Fusion Layers"
            >
              <Layers aria-hidden="true" />
              <span>Fusion Layers</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'heart3d' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'heart3d' ? 'page' : undefined}
              aria-label="3D Heart Visualization"
              onClick={() => onNavigate('heart3d')}
              title="3D Heart Visualization"
            >
              <Heart aria-hidden="true" />
              <span>3D Heart Visualization</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'healthytip' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'healthytip' ? 'page' : undefined}
              aria-label="Healthy Tips"
              onClick={() => onNavigate('healthytip')}
              title="Healthy Tips"
            >
              <Lightbulb aria-hidden="true" />
              <span>Healthy Tips</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'simlogs' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'simlogs' ? 'page' : undefined}
              aria-label="Sim Logs"
              onClick={() => onNavigate('simlogs')}
              title="Simulation Logs"
            >
              <ScrollText aria-hidden="true" />
              <span>Sim Logs</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'history' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'history' ? 'page' : undefined}
              aria-label="History"
              onClick={() => onNavigate('history')}
              title="History"
            >
              <History aria-hidden="true" />
              <span>History</span>
            </button>
            <button
              type="button"
              className={`dashboard-nav-item${activePage === 'info' ? ' dashboard-nav-item-active' : ''}`}
              aria-current={activePage === 'info' ? 'page' : undefined}
              aria-label="Info"
              onClick={() => onNavigate('info')}
              title="Information"
            >
              <Info aria-hidden="true" />
              <span>Info</span>
            </button>
          </div>
        </nav>

        <div className="dashboard-sidebar-footer">
          <a
            className="dashboard-docs"
            href="https://github.com/anirudh0405/codes"
            target="_blank"
            rel="noopener noreferrer"
            title="Open project documentation"
          >
            <BookOpen aria-hidden="true" />
            <span>Docs</span>
          </a>
          <span className="dashboard-version">v1.0.0</span>
        </div>
      </aside>

      <div className="dashboard-workspace">
        <header className="dashboard-topbar">
          <div className="dashboard-heading">
            <span className="dashboard-eyebrow">
              Precision Cardiovascular Risk Intelligence Platform
            </span>
            <span className="dashboard-heading-divider" aria-hidden="true">/</span>
            <h1>{pageTitles[activePage]}</h1>
          </div>
          <div className="dashboard-topbar-actions">
            <ScenarioMenu />
            <span className="dashboard-active-scenario" title={scenarioName}>
              <span>Active scenario:</span>
              <strong>{scenarioName}</strong>
            </span>
            <button
              type="button"
              className="dashboard-button dashboard-button-secondary"
              onClick={onOpenOverview}
            >
              <Eye aria-hidden="true" />
              <span>Patient Overview</span>
            </button>
            <span className={`dashboard-risk-pill dashboard-risk-pill-${riskLevel}`}>
              <span className="dashboard-risk-pill-dot" aria-hidden="true" />
              {riskLabel}
            </span>
            <button
              type="button"
              className="dashboard-button dashboard-button-primary"
              onClick={onOpenUpload}
              aria-haspopup="dialog"
            >
              <UploadCloud aria-hidden="true" />
              <span>Upload Report</span>
            </button>
            <time className="dashboard-time" dateTime={now.toISOString()}>
              {timestamp}
            </time>
          </div>
        </header>

        {!['echonext', 'riskengine', 'fusion', 'heart3d', 'healthytip', 'simlogs', 'history', 'info'].includes(activePage) && (
          <PatientHeroScenario showScenario={false} />
        )}

        {activePage === 'echonext' ? (
          <EchoNextPreview />
        ) : activePage === 'riskengine' ? (
          <RiskEnginePreview />
        ) : activePage === 'fusion' ? (
          <FusionLayersPreview />
        ) : activePage === 'heart3d' ? (
          <HeartVisualizationPreview />
        ) : activePage === 'healthytip' ? (
          <HealthyTipsPreview />
        ) : activePage === 'simlogs' ? (
          <SimLogsPreview />
        ) : activePage === 'history' ? (
          <HistoryPreview entries={visitHistory} />
        ) : activePage === 'info' ? (
          <InfoPreview />
        ) : activePage === 'waveforms' ? (
          <LiveWaveformsPreview />
        ) : activePage === 'patient-profile' ? (
          <main className="profile-page-content">
            <PatientProfilePage />
          </main>
        ) : activePage === 'lab-report' ? (
          <LabReportPreview />
        ) : activePage === 'patient-report' ? (
          <PatientReportPreview onOpenUpload={onOpenUpload} onOpenFullReport={() => onNavigate('patient-report-full')} />
        ) : activePage === 'patient-report-full' ? (
          <main className="dashboard-content patient-report-full-content">
            <button type="button" className="dashboard-button dashboard-button-secondary patient-report-back" onClick={() => onNavigate('patient-report')}>
              ← Back to patient summary
            </button>
            <PatientReportPage />
          </main>
        ) : activePage === 'scenarios' ? (
          <ScenarioPreview />
        ) : (
          <main className="dashboard-content dashboard-overview-content">
            <div className="dashboard-overview-grid">
              <div className="dashboard-overview-primary">
                <div className="dashboard-widget-risk">
                  <RiskScoreHero />
                </div>
                <div className="dashboard-widget-readings">
                  <CardiovascularMetricsHierarchy />
                </div>
              </div>
              <div className="dashboard-overview-center">
                <HeartOverviewModule onOpenFullView={() => onNavigate('heart3d')} />
              </div>
              <div className="dashboard-overview-secondary">
                <div className="dashboard-widget-trend">
                  <RiskTrendSection />
                </div>
                <div className="dashboard-widget-disease">
                  <DiseaseRiskSection />
                </div>
                <DashboardClinicalFindings />
              </div>
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
