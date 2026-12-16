import { useEffect, useRef } from 'react'

const g = (x, c, s) => Math.exp(-((x - c) ** 2) / (2 * s * s))
const sig = (x) => 1 / (1 + Math.exp(-x))
const NORMAL_ECG = { st: 0, t: 1, amp: 1 }

// One normalised PQRST beat, f = 0..1 of the cardiac cycle (R sits just before the ventricular contraction).
// e.st shifts the ST segment (negative = depression, positive = elevation),
// e.t scales the T wave (negative = inverted), e.amp scales everything (0 = flat line).
export const ecgAt = (f, e = NORMAL_ECG) =>
  e.amp *
  (0.13 * g(f, 0.06, 0.018) - //  P
    0.12 * g(f, 0.172, 0.006) + // Q
    1.0 * g(f, 0.19, 0.007) + //   R
    -0.22 * g(f, 0.208, 0.007) + // S
    0.28 * e.t * g(f, 0.42, 0.035) + // T
    e.st * sig((f - 0.215) / 0.006) * sig((0.45 - f) / 0.03)) // ST segment

const MARKS = [
  ['P', 0.06],
  ['QRS', 0.19],
  ['T', 0.42],
]
const WIN = 3 // seconds across the strip

// If `samples` (real patient ECG) is given it is drawn as-is.
// Otherwise an ILLUSTRATIVE PQRST is drawn, locked to the 3D heartbeat. It is not the patient's ECG.
export default function EcgStrip({ sync, color = '#ff3b4e', samples }) {
  const ref = useRef(null)
  const colorRef = useRef(color)
  colorRef.current = color

  useEffect(() => {
    const cv = ref.current
    const ctx = cv.getContext('2d')
    const styles = getComputedStyle(cv)
    const colors = {
      background: styles.getPropertyValue('--ecg-bg').trim() || '#fffafb',
      grid: styles.getPropertyValue('--ecg-grid').trim() || '#fbe4e8',
      gridMajor: styles.getPropertyValue('--ecg-grid-major').trim() || '#f4c6d0',
      label: styles.getPropertyValue('--ecg-label').trim() || '#6b7794',
    }
    let W = 0
    let H = 0
    let vals = []
    let labels = []
    let lastX = 0
    let lastCyc = sync.current.cycles
    let prevF = 0
    let raf = 0
    const t0 = performance.now()

    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      W = cv.clientWidth
      H = cv.clientHeight
      cv.width = W * dpr
      cv.height = H * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      vals = new Array(Math.ceil(W)).fill(NaN)
      labels = new Array(Math.ceil(W)).fill('')
      lastX = 0
    }
    const ro = new ResizeObserver(resize)
    ro.observe(cv)
    resize()

    const base = () => H * 0.68
    const yOf = (v) => base() - v * H * 0.5

    const fill = (from, to, c0, c1) => {
      const span = Math.max(1e-6, to - from)
      for (let c = Math.floor(from) + 1; c <= Math.min(W - 1, Math.floor(to)); c++) {
        const cyc = c0 + (c1 - c0) * ((c - from) / span)
        const f = cyc % 1
        vals[c] = ecgAt(f, sync.current.ecg ?? NORMAL_ECG)
        labels[c] = ''
        for (const [name, pos] of MARKS) if (prevF < pos && pos <= f) labels[c] = name
        prevF = f
      }
    }

    const drawGrid = () => {
      ctx.clearRect(0, 0, W, H)
      ctx.fillStyle = colors.background
      ctx.fillRect(0, 0, W, H)
      for (let x = 0; x < W; x += 10) {
        ctx.strokeStyle = x % 50 === 0 ? colors.gridMajor : colors.grid
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke()
      }
      for (let y = 0; y < H; y += 10) {
        ctx.strokeStyle = y % 50 === 0 ? colors.gridMajor : colors.grid
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
      }
    }

    const frame = () => {
      drawGrid()
      ctx.lineWidth = 2
      ctx.lineJoin = 'round'
      ctx.strokeStyle = colorRef.current

      if (samples && samples.length > 20) {
        const mn = Math.min(...samples)
        const mx = Math.max(...samples)
        const k = mx === mn ? 1 : 1 / (mx - mn)
        ctx.beginPath()
        samples.forEach((v, i) => {
          const x = (i / (samples.length - 1)) * W
          const y = H * 0.85 - (v - mn) * k * H * 0.7
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
        })
        ctx.stroke()
      } else {
        const t = (((performance.now() - t0) / 1000) % WIN) / WIN
        const x = t * W
        const cyc = sync.current.cycles
        if (x < lastX) {
          fill(lastX, W, lastCyc, cyc)
          lastX = 0
          prevF = cyc % 1
        } else {
          fill(lastX, x, lastCyc, cyc)
        }
        lastX = x
        lastCyc = cyc
        for (let c = Math.floor(x) + 1; c < Math.min(W, x + 14); c++) {
          vals[c] = NaN
          labels[c] = ''
        }
        ctx.beginPath()
        let pen = false
        for (let c = 0; c < vals.length; c++) {
          if (Number.isNaN(vals[c])) { pen = false; continue }
          pen ? ctx.lineTo(c, yOf(vals[c])) : ctx.moveTo(c, yOf(vals[c]))
          pen = true
        }
        ctx.stroke()
        ctx.fillStyle = colors.label
        ctx.font = '600 10px system-ui, sans-serif'
        ctx.textAlign = 'center'
        for (let c = 0; c < labels.length; c++) {
          if (!labels[c] || Number.isNaN(vals[c])) continue
          const ref = labels[c] === 'QRS' ? 1 : labels[c] === 'P' ? 0.13 : 0.28
          ctx.fillText(labels[c], c, yOf(ref) - 6)
        }
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [sync, samples])

  return <canvas ref={ref} className="ecg-canvas" />
}