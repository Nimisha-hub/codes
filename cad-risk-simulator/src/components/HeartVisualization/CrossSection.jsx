import { crossSection, distalFlowPct, flowColor } from '../lib/risk'
import { useLive } from '../lib/hooks'

const R = 50

function Ring({ s, size = 136, dashed = false }) {
  const { rWall, rChannel } = crossSection(s)
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label="LAD cross-section">
      <circle cx="60" cy="60" r={R + 5} fill="#fdeeee" stroke="#f0c4c4" strokeWidth="2" />
      <circle cx="60" cy="60" r={rWall * R} fill="#f6d97a" />
      <circle cx="60" cy="60" r={rChannel * R} fill={flowColor(s * 0.6)} />
      {dashed && <circle cx="60" cy="60" r={R} fill="none" stroke="#9aa8c7" strokeWidth="1.5" strokeDasharray="3 3" />}
    </svg>
  )
}

const LEVEL_S = [
  { id: 1, name: 'Healthy', s: 0 },
  { id: 2, name: 'Elevated', s: 0.5 },
  { id: 3, name: 'High', s: 1 },
]

// Live cross-section (follows the animated 3D stenosis) + all three levels side by side
export default function CrossSection({ sync, level }) {
  const s = useLive(sync, 'stenosis')
  const { rWall, rChannel, areaPct } = crossSection(s)
  return (
    <>
      <div className="xsec">
        <Ring s={s} dashed />
        <div className="xsec-text">
          <strong>LAD at the narrowing (live)</strong>
          <span><i className="dot" style={{ background: '#f6d97a' }} />Plaque ring {((rWall * rWall - rChannel * rChannel) * 100).toFixed(0)}% of normal area</span>
          <span><i className="dot" style={{ background: flowColor(s * 0.6) }} />Open channel {areaPct.toFixed(1)}%</span>
          <span><i className="dot" style={{ background: '#cfd8ec' }} />Flow beyond narrowing ~{distalFlowPct(s)}%</span>
        </div>
      </div>

      <div className="xmini">
        {LEVEL_S.map((l) => {
          const c = crossSection(l.s)
          return (
            <div key={l.id} className={`xm lv${l.id} ${level === l.id ? 'on' : ''}`}>
              <Ring s={l.s} size={70} />
              <b>{l.name}</b>
              <small>channel {(c.rChannel * c.rChannel * 100).toFixed(c.rChannel === 1 ? 0 : 1)}%</small>
            </div>
          )
        })}
      </div>
    </>
  )
}