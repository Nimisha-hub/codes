import { NUMERIC, ZONES } from '../lib/report'
import { useAnimatedNumber } from '../lib/hooks'

const LABEL = { ok: 'In range', watch: 'Watch', flag: 'Flagged' }

function Card({ f, value, status }) {
  const v = useAnimatedNumber(Number(value) || 0, 800)
  const z = ZONES[f.key]
  const [lo, hi] = z.scale
  const pos = (x) => Math.min(100, Math.max(0, ((x - lo) / (hi - lo)) * 100))
  const segs = z.inverse
    ? [[0, pos(z.flag), 'flag'], [pos(z.flag), pos(z.watch), 'watch'], [pos(z.watch), 100, 'ok']]
    : [[0, pos(z.watch), 'ok'], [pos(z.watch), pos(z.flag), 'watch'], [pos(z.flag), 100, 'flag']]
  return (
    <div className="metric">
      <div className="m-top">
        <span>{f.label}</span>
        <em className={`st ${status}`}>{LABEL[status]}</em>
      </div>
      <div className="m-val">
        <b>{f.step && f.step < 1 ? v.toFixed(1) : Math.round(v)}</b>
        <small>{f.unit}</small>
      </div>
      <div className="track">
        {segs.map(([a, b, k], i) => (
          <i key={i} className={`z ${k}`} style={{ left: `${a}%`, width: `${b - a}%` }} />
        ))}
        <span className="marker" style={{ left: `${pos(Number(value) || lo)}%` }} />
      </div>
    </div>
  )
}

export default function MetricCards({ report, status }) {
  return (
    <div className="metrics">
      {NUMERIC.map((f) => (
        <Card key={f.key} f={f} value={report[f.key]} status={status[f.key]} />
      ))}
    </div>
  )
}