import { useEffect, useState } from 'react'
import { NUMERIC, SELECTS, assess } from '../lib/report'

const LABEL = { ok: 'In range', watch: 'Watch', flag: 'Flagged' }

// Values from the uploaded blood report. Applying them re-drives the whole animation.
export default function ReportPanel({ report, onApply }) {
  const [draft, setDraft] = useState(report)
  useEffect(() => setDraft(report), [report])
  const { status } = assess(draft)
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }))

  return (
    <div className="card">
      <h3>Report values</h3>
      <div className="fields">
        {NUMERIC.map((f) => (
          <label key={f.key} className="field">
            <span>{f.label} <small>{f.unit}</small></span>
            <div className="inrow">
              <input
                type="number"
                min={f.min}
                max={f.max}
                step={f.step ?? 1}
                value={draft[f.key] ?? ''}
                onChange={(e) => set(f.key, e.target.value === '' ? '' : Number(e.target.value))}
              />
              <em className={`st ${status[f.key]}`}>{LABEL[status[f.key]]}</em>
            </div>
          </label>
        ))}
        {SELECTS.map((f) => (
          <label key={f.key} className="field">
            <span>{f.label}</span>
            <div className="inrow">
              <select value={draft[f.key]} onChange={(e) => set(f.key, e.target.value)}>
                {f.options.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
              <em className={`st ${status[f.key]}`}>{LABEL[status[f.key]]}</em>
            </div>
          </label>
        ))}
        <label className="field">
          <span>Heart rate <small>bpm</small></span>
          <div className="inrow">
            <input type="number" min="40" max="140" value={draft.hr ?? 72} onChange={(e) => set('hr', Number(e.target.value))} />
          </div>
        </label>
      </div>
      <button className="primary" onClick={() => onApply(draft)}>Update animation</button>
    </div>
  )
}