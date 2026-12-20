import { useState } from 'react';
import { ArrowRight, Moon, Sun, UploadCloud } from 'lucide-react';

interface PatientHeaderProps {
  onOpenUpload: () => void;
  onOpenDashboard: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  showThemeToggle: boolean;
  /** no consent yet: upload and the dashboard stay disabled */
  locked: boolean;
}

export function PatientHeader({
  onOpenUpload,
  onOpenDashboard,
  theme,
  onToggleTheme,
  showThemeToggle,
  locked,
}: PatientHeaderProps) {
  const lockedTitle = 'Tick the patient consent box first';
  const [imgError, setImgError] = useState(false);

  return (
    <header className="overview-topbar">
      <div className="overview-topbar-left">
        {!imgError ? (
          <img
            src="/arohan-logo.png"
            alt="Arohan"
            style={{ height: '36px', width: 'auto' }}
            onError={() => setImgError(true)}
          />
        ) : (
          <div style={{ height: '36px', display: 'flex', alignItems: 'center', fontWeight: 700, fontSize: '15px', color: 'var(--brand)' }}>
            Arohan
          </div>
        )}

        <div className="overview-topbar-divider" />

        <div className="overview-topbar-titles">
          <div className="overview-topbar-title">
            Cardiovascular Health Overview
          </div>
        </div>
      </div>

      <div className="overview-topbar-actions">
        {showThemeToggle && (
          <button
            type="button"
            onClick={onToggleTheme}
            className="overview-btn-ghost overview-theme-toggle"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          >
            {theme === 'light' ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
            <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenUpload}
          className="overview-btn-ghost"
          id="btn-patient-upload-report"
          aria-label="Upload report"
          title={locked ? lockedTitle : 'Upload report'}
          disabled={locked}
        >
          <UploadCloud style={{ width: 15, height: 15 }} />
          <span>Upload Report</span>
        </button>
        <button
          type="button"
          onClick={onOpenDashboard}
          className="overview-btn-filled"
          id="btn-open-dashboard"
          aria-label="Open dashboard"
          title={locked ? lockedTitle : 'Open dashboard'}
          disabled={locked}
        >
          <span>Open Dashboard</span>
          <ArrowRight style={{ width: 14, height: 14 }} />
        </button>
      </div>
    </header>
  );
}
