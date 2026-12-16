import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Heart,
  ShieldCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { PRESET_CATEGORIES, SCENARIO_PRESETS } from '@/presets';
import type { PresetCategory } from '@/presets';
import { useSimStore } from '@/store/simStore';

const categoryIcons: Record<PresetCategory, LucideIcon> = {
  healthy: ShieldCheck,
  cad: Heart,
  cvd: Activity,
};

export function ScenarioMenu() {
  const [open, setOpen] = useState(false);
  const [menuCategory, setMenuCategory] = useState<PresetCategory | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const activeProfile = useSimStore((state) => state.activeProfile);
  const applyProfile = useSimStore((state) => state.applyProfile);
  const setSelectedCategory = useSimStore((state) => state.setSelectedCategory);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        setOpen(false);
        setMenuCategory(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setMenuCategory(null);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectedCategory = PRESET_CATEGORIES.find((category) => category.id === menuCategory);
  const selectedPresets = menuCategory
    ? SCENARIO_PRESETS.filter((preset) => preset.category === menuCategory)
    : [];

  return (
    <div className="dashboard-scenario-menu" ref={menuRef}>
      <button
        type="button"
        className="dashboard-scenario-trigger"
        onClick={() => {
          setOpen((current) => !current);
          setMenuCategory(null);
        }}
        aria-label="Open scenario presets"
        aria-expanded={open}
        aria-controls="dashboard-scenario-panel"
      >
        <span>Scenario</span>
        <ChevronDown aria-hidden="true" />
      </button>

      {open && (
        <section
          className="dashboard-scenario-panel"
          id="dashboard-scenario-panel"
          aria-label="Scenario presets"
        >
          {!menuCategory ? (
            <>
              <header className="dashboard-scenario-panel-heading">
                <div>
                  <span>SCENARIO</span>
                  <strong>Choose a group</strong>
                </div>
                <small>{PRESET_CATEGORIES.length} groups</small>
              </header>
              <div className="dashboard-scenario-groups">
                {PRESET_CATEGORIES.map((category) => {
                  const Icon = categoryIcons[category.id];
                  const count = SCENARIO_PRESETS.filter(
                    (preset) => preset.category === category.id,
                  ).length;
                  return (
                    <button
                      type="button"
                      className="dashboard-scenario-group"
                      key={category.id}
                      onClick={() => setMenuCategory(category.id)}
                      aria-label={`${category.label}, ${count} scenarios`}
                    >
                      <span className={`dashboard-scenario-group-icon category-${category.id}`}>
                        <Icon aria-hidden="true" />
                      </span>
                      <span className="dashboard-scenario-group-copy">
                        <strong>{category.label}</strong>
                        <small>{category.description}</small>
                      </span>
                      <span className="dashboard-scenario-group-count">{count}</span>
                      <ChevronRight className="dashboard-scenario-chevron" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <header className="dashboard-scenario-panel-heading dashboard-scenario-subheading">
                <button
                  type="button"
                  className="dashboard-scenario-back"
                  onClick={() => setMenuCategory(null)}
                  aria-label="Back to scenario groups"
                >
                  <ArrowLeft aria-hidden="true" />
                  <span>Back</span>
                </button>
                <div>
                  <strong>{selectedCategory?.label}</strong>
                  <small>{selectedPresets.length} scenarios</small>
                </div>
              </header>
              <div className="dashboard-scenario-list">
                {selectedPresets.map((preset) => {
                  const isActive = activeProfile?.id === preset.id;
                  return (
                    <button
                      type="button"
                      className={`dashboard-scenario-option${isActive ? ' dashboard-scenario-option-active' : ''}`}
                      key={preset.id}
                      onClick={() => {
                        applyProfile(preset.id);
                        setSelectedCategory(preset.category);
                        setOpen(false);
                        setMenuCategory(null);
                      }}
                      aria-pressed={isActive}
                    >
                      <span className="dashboard-scenario-option-copy">
                        <strong>{preset.name}</strong>
                        <small>{preset.description}</small>
                      </span>
                      {preset.severity && (
                        <span className="dashboard-scenario-severity">{preset.severity}</span>
                      )}
                      {isActive && <Check className="dashboard-scenario-check" aria-label="Active" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
