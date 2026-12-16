import { useEffect, useRef, useState } from 'react'

// Smoothly counts a number toward `target` (for scores, lab values)
export function useAnimatedNumber(target, ms = 900) {
  const [v, setV] = useState(target)
  const cur = useRef(target)
  useEffect(() => {
    const a = cur.current
    const t0 = performance.now()
    let raf
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / ms)
      const n = a + (target - a) * (1 - Math.pow(1 - k, 3))
      cur.current = n
      setV(n)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

// Reads a live value that the 3D loop writes into sync.current (e.g. the animated stenosis)
export function useLive(sync, key, fps = 24) {
  const [v, setV] = useState(sync.current[key] ?? 0)
  useEffect(() => {
    let raf
    let last = 0
    const tick = (t) => {
      if (t - last > 1000 / fps) {
        last = t
        const n = sync.current[key] ?? 0
        setV((p) => (Math.abs(p - n) > 0.002 ? n : p))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [sync, key, fps])
  return v
}