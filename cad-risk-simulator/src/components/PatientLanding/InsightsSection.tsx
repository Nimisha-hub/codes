import { Apple, Moon, Stethoscope } from 'lucide-react';

export function InsightsSection() {
  const insights = [
    {
      id: 'activity',
      title: 'Move regularly',
      iconColor: '#10B981',
      iconBg: '#ECFDF3',
      icon: (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#10B981"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Running person silhouette */}
          <circle cx="17" cy="4" r="2" />
          <path d="m15 8-3.5 4-3-1.5L5 14" />
          <path d="M11 12l2.5 3 4-2" />
          <path d="m8 16.5-1.5 4.5" />
          <path d="m13.5 15 2.5 6" />
        </svg>
      ),
    },
    {
      id: 'diet',
      title: 'Eat well',
      iconColor: '#F59E0B',
      iconBg: '#FFFBEB',
      icon: <Apple style={{ width: 18, height: 18, color: '#F59E0B' }} />,
    },
    {
      id: 'stress',
      title: 'Rest well',
      iconColor: '#6366F1',
      iconBg: '#EEF2FF',
      icon: <Moon style={{ width: 18, height: 18, color: '#6366F1' }} />,
    },
    {
      id: 'checkup',
      title: 'Check in with your clinician',
      iconColor: '#3B82F6',
      iconBg: '#EFF6FF',
      icon: <Stethoscope style={{ width: 18, height: 18, color: '#3B82F6' }} />,
    },
  ];

  return (
    <section className="overview-insights-section" aria-labelledby="wellness-guidance-heading">
      <div className="overview-section-header-compact">
        <h3 className="overview-section-subtext" id="wellness-guidance-heading">General Guidance</h3>
      </div>

      {/* 2×2 Grid of Cards */}
      <div className="overview-insights-grid">
        {insights.map((item) => (
          <div
            key={item.id}
            className="overview-card overview-insight-card"
            id={`insight-card-${item.id}`}
            style={{ backgroundColor: item.iconBg }}
          >
            <div className="overview-insight-card-top">
              <div
                className="overview-insight-icon-container"
                style={{ backgroundColor: item.iconBg }}
              >
                {item.icon}
              </div>
              <h5 className="overview-insight-title">{item.title}</h5>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
