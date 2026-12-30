import { averageBp, rowProblem, validReadings, type BpRow } from '@/features/bpReadings';
import './BpReadingsCard.css';

interface BpReadingsCardProps {
  rows: BpRow[];
  onChange: (rows: BpRow[]) => void;
  /** how many of the first rows were read from the report */
  fromReport: number;
}

/** Up to three blood pressure readings; the average is what the assessment uses. */
export function BpReadingsCard({ rows, onChange, fromReport }: BpReadingsCardProps) {
  const readings = validReadings(rows);
  const average = averageBp(readings);
  const set = (i: number, key: keyof BpRow, value: string) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, [key]: value.replace(/[^\d]/g, '').slice(0, 3) } : r)));

  return (
    <section className="bp-card" aria-labelledby="bp-card-title">
      <div className="bp-card-head">
        <h4 id="bp-card-title">Blood pressure readings</h4>
        <p>Add up to three resting readings. The average is used in the assessment.</p>
      </div>
      <div className="bp-card-body">
        <div className="bp-rows">
          {rows.map((row, i) => {
            const problem = rowProblem(row);
            return (
              <div key={i} className="bp-row">
                <span className="bp-row-label">
                  Reading {i + 1}
                  {i < fromReport && <small> from report</small>}
                </span>
                <span className="bp-inputs">
                  <input
                    inputMode="numeric"
                    aria-label={`Reading ${i + 1}, upper number (systolic)`}
                    aria-invalid={Boolean(problem)}
                    placeholder="120"
                    value={row.systolic}
                    onChange={(e) => set(i, 'systolic', e.target.value)}
                  />
                  <i aria-hidden="true">/</i>
                  <input
                    inputMode="numeric"
                    aria-label={`Reading ${i + 1}, lower number (diastolic)`}
                    aria-invalid={Boolean(problem)}
                    placeholder="80"
                    value={row.diastolic}
                    onChange={(e) => set(i, 'diastolic', e.target.value)}
                  />
                </span>
                {problem && <span className="bp-problem" role="alert">{problem}</span>}
              </div>
            );
          })}
        </div>
        <div className="bp-average" aria-live="polite">
          <span>{readings.length > 1 ? `Average of ${readings.length} readings` : readings.length === 1 ? '1 reading' : 'No reading yet'}</span>
          <strong>{average ? `${average.systolic}/${average.diastolic}` : '—'}</strong>
          <small>mmHg</small>
        </div>
      </div>
    </section>
  );
}
