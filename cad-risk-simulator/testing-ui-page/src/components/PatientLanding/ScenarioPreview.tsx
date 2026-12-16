import { Activity, Heart, Shield } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { PRESET_CATEGORIES, SCENARIO_PRESETS } from '@/presets';
import type { PresetCategory } from '@/presets';
import { useSimStore } from '@/store/simStore';

const categoryIcons: Record<PresetCategory, LucideIcon> = {
  healthy: Shield,
  cad: Heart,
  cvd: Activity,
};

export function ScenarioPreview() {
  const selectedCategory = useSimStore((state) => state.selectedCategory);
  const activeProfile = useSimStore((state) => state.activeProfile);
  const setSelectedCategory = useSimStore((state) => state.setSelectedCategory);
  const applyProfile = useSimStore((state) => state.applyProfile);
  const category = selectedCategory ?? activeProfile?.category ?? 'healthy';
  const presets = SCENARIO_PRESETS.filter((preset) => preset.category === category);

  return (
    <main className="dashboard-content scenarios-content">
      <header className="scenarios-page-header">
        <div>
          <span className="scenarios-eyebrow">SIMULATION PRESETS</span>
          <h2>Choose a scenario</h2>
          <p>Apply a preset to update the patient profile and sensor parameters together.</p>
        </div>
        <div className="scenarios-active-summary">
          <span>Active scenario</span>
          <strong>{activeProfile?.name ?? 'Custom parameters'}</strong>
        </div>
      </header>

      <div className="scenario-category-tabs" role="tablist" aria-label="Scenario categories">
        {PRESET_CATEGORIES.map((item) => {
          const count = SCENARIO_PRESETS.filter((preset) => preset.category === item.id).length;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={category === item.id}
              className={`scenario-category-tab${category === item.id ? ' scenario-category-tab-active' : ''}`}
              onClick={() => setSelectedCategory(item.id)}
            >
              <span>{item.shortLabel}</span>
              <span className="scenario-category-count">{count}</span>
            </button>
          );
        })}
      </div>

      <section
        className="scenario-card-grid"
        role="tabpanel"
        aria-label={`${PRESET_CATEGORIES.find((item) => item.id === category)?.label ?? 'Scenario'} presets`}
      >
        {presets.map((preset) => {
          const Icon = categoryIcons[preset.category];
          const isActive = activeProfile?.id === preset.id;
          return (
            <article
              className={`scenario-card${isActive ? ' scenario-card-active' : ''}`}
              key={preset.id}
            >
              <header className="scenario-card-header">
                <span className="scenario-card-icon" aria-hidden="true">
                  <Icon aria-hidden="true" />
                </span>
                <div className="scenario-card-title">
                  <h3>{preset.name}</h3>
                  {preset.severity && <span>{preset.severity}</span>}
                </div>
                {isActive && <span className="scenario-active-badge">Active</span>}
              </header>
              <p className="scenario-card-description">{preset.description}</p>
              <dl className="scenario-metrics">
                <div>
                  <dt>Heart rate</dt>
                  <dd>{preset.params.heartRate} <span>bpm</span></dd>
                </div>
                <div>
                  <dt>Blood pressure</dt>
                  <dd>{preset.params.systolic}/{preset.params.diastolic} <span>mmHg</span></dd>
                </div>
                <div>
                  <dt>HRV</dt>
                  <dd>{preset.params.hrv} <span>ms</span></dd>
                </div>
              </dl>
              <button
                type="button"
                className="scenario-apply-button"
                onClick={() => applyProfile(preset.id)}
                disabled={isActive}
              >
                {isActive ? 'Current scenario' : 'Apply scenario'}
              </button>
            </article>
          );
        })}
      </section>
    </main>
  );
}
