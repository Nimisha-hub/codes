/**
 * Sidebar — Fixed left navigation panel
 * ======================================
 * Clinical-software sidebar with app identity, grouped nav sections,
 * and footer. Desktop only — hidden on mobile (replaced by MobileTabBar).
 */

import React, { useState, useEffect } from 'react';

// ── Nav item type ────────────────────────────────────────────────────────────

interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

// ── SVG Icons (16×16, stroke-based) ──────────────────────────────────────────

const IconDashboard = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="2" width="5" height="5" rx="1" />
    <rect x="9" y="2" width="5" height="5" rx="1" />
    <rect x="2" y="9" width="5" height="5" rx="1" />
    <rect x="9" y="9" width="5" height="5" rx="1" />
  </svg>
);

const IconWaveform = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="1,8 3,8 5,3 7,13 9,5 11,11 13,8 15,8" />
  </svg>
);

const IconPerson = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="5" r="2.5" />
    <path d="M3 14c0-2.76 2.24-5 5-5s5 2.24 5 5" />
  </svg>
);

const IconFlask = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 2v4L2 13a1 1 0 001 1h10a1 1 0 001-1L10 6V2" />
    <line x1="5" y1="2" x2="11" y2="2" />
    <line x1="3.5" y1="10" x2="12.5" y2="10" />
  </svg>
);

const IconGrid = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="2" width="4" height="4" rx="0.5" />
    <rect x="10" y="2" width="4" height="4" rx="0.5" />
    <rect x="2" y="10" width="4" height="4" rx="0.5" />
    <rect x="10" y="10" width="4" height="4" rx="0.5" />
  </svg>
);

const IconGauge = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.5 11A6.5 6.5 0 0113.5 11" />
    <line x1="8" y1="11" x2="10" y2="6" />
    <circle cx="8" cy="11" r="1" fill="currentColor" stroke="none" />
  </svg>
);

const IconLayers = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="8,2 14,6 8,10 2,6" />
    <polyline points="2,9 8,13 14,9" />
  </svg>
);

const IconHeart = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 13.2 2.7 8.3A3 3 0 0 1 8 3.3a3 3 0 0 1 5.3 5l-5.3 4.9Z" />
  </svg>
);

const IconList = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <line x1="5" y1="4" x2="14" y2="4" />
    <line x1="5" y1="8" x2="14" y2="8" />
    <line x1="5" y1="12" x2="14" y2="12" />
    <circle cx="2.5" cy="4" r="0.7" fill="currentColor" stroke="none" />
    <circle cx="2.5" cy="8" r="0.7" fill="currentColor" stroke="none" />
    <circle cx="2.5" cy="12" r="0.7" fill="currentColor" stroke="none" />
  </svg>
);

const IconClock = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 4.5v3.2l2.2 1.8" />
  </svg>
);

const IconInfo = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="8" r="6" />
    <line x1="8" y1="7" x2="8" y2="11" />
    <circle cx="8" cy="5" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

const IconReport = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 2H5a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 5 14h6a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 11 2z" />
    <line x1="6" y1="5" x2="10" y2="5" />
    <line x1="6" y1="8" x2="10" y2="8" />
    <line x1="6" y1="11" x2="8" y2="11" />
  </svg>
);

const IconBrain = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="8" r="2.5" />
    <path d="M4 8a4 4 0 0 1 8 0" />
    <path d="M2.5 8a5.5 5.5 0 0 1 11 0" />
    <path d="M8 4V1.5" />
    <path d="M8 12v2.5" />
    <path d="M4 11.5L2 13.5" />
    <path d="M12 11.5l2 2" />
    <path d="M4 4.5L2 2.5" />
    <path d="M12 4.5l2-2" />
  </svg>
);

const IconGithub = (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" clipRule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
  </svg>
);


const IconLanding = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 8s3-5 7-5 7 5 7 5-3 5-7 5-7-5-7-5z" />
    <circle cx="8" cy="8" r="2.5" />
  </svg>
);

// ── Navigation data ──────────────────────────────────────────────────────────

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Monitor',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: IconDashboard },
      { id: 'waveforms', label: 'Live Waveforms', icon: IconWaveform },
    ],
  },
  {
    label: 'Patient',
    items: [
      { id: 'landing', label: 'Patient Overview', icon: IconLanding },
      { id: 'profile', label: 'Patient Profile', icon: IconPerson },
      { id: 'labreport', label: 'Lab Report', icon: IconFlask },
      { id: 'report', label: 'Patient Report', icon: IconReport },
      { id: 'scenarios', label: 'Scenarios', icon: IconGrid },
    ],
  },
  {
    label: 'Analysis',
    items: [
      { id: 'echonext', label: 'EchoNext CNN', icon: IconBrain },
      { id: 'riskengine', label: 'Risk Engine', icon: IconGauge },
      { id: 'fusion', label: 'Fusion Layers', icon: IconLayers },
      { id: 'heart3d', label: '3D Heart Visualization', icon: IconHeart },
      { id: 'healthytip', label: 'Healthy Tip', icon: IconHeart },
      { id: 'simlogs', label: 'Sim Logs', icon: IconList },
      { id: 'history', label: 'History', icon: IconClock },
      { id: 'info', label: 'Info', icon: IconInfo },
    ],
  },
];

// ── Sidebar Component ────────────────────────────────────────────────────────

interface SidebarProps {
  activeNavId: string;
  onNavChange: (id: string) => void;
}

export function Sidebar({ activeNavId, onNavChange }: SidebarProps) {
  const [isEnlarged, setIsEnlarged] = useState(false);

  useEffect(() => {
    if (!isEnlarged) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEnlarged(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEnlarged]);

  return (
    <>
      <aside className="sidebar" aria-label="Main navigation">
        {/* App Identity: Passport-size Arohan logo (clickable to enlarge, no box/background) */}
        <div className="sidebar-identity">
          <button
            type="button"
            className="sidebar-logo-trigger"
            onClick={() => setIsEnlarged(true)}
            aria-label="View Arohan logo"
            title="View Arohan logo"
          >
            <img
              src="/arohan-logo.png"
              alt="Arohan Healthcare Solutions Logo"
              className="sidebar-passport-logo"
            />
          </button>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          {NAV_GROUPS.map(group => (
            <div key={group.label}>
              <div className="sidebar-group-label">{group.label}</div>
              {group.items.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className={`sidebar-nav-item${activeNavId === item.id ? ' active' : ''}`}
                  onClick={() => onNavChange(item.id)}
                  aria-current={activeNavId === item.id ? 'page' : undefined}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className="sidebar-footer">
          <a
            href="https://github.com/anirudh0405/codes"
            target="_blank"
            rel="noopener noreferrer"
          >
            {IconGithub}
            Docs
          </a>
          <span>v1.0.0</span>
        </div>
      </aside>

      {/* Enlarged Logo Preview Modal */}
      {isEnlarged && (
        <div
          className="logo-modal-backdrop"
          onClick={() => setIsEnlarged(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged Arohan Logo"
        >
          <div className="logo-modal-card" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className="logo-modal-close"
              onClick={() => setIsEnlarged(false)}
              aria-label="Close enlarged logo"
              title="Close (ESC)"
            >
              ✕
            </button>
            <img
              src="/arohan-logo.png"
              alt="Arohan Healthcare Solutions Logo (Enlarged)"
              className="logo-modal-img"
            />
          </div>
        </div>
      )}
    </>
  );
}
