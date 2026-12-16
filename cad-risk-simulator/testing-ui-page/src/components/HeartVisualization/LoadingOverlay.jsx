import { useEffect, useState } from 'react'
import { useProgress } from '@react-three/drei'

export default function LoadingOverlay() {
  const { progress, active } = useProgress()
  const [gone, setGone] = useState(false)
  const done = !active && progress >= 100
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setGone(true), 700)
    return () => clearTimeout(t)
  }, [done])
  if (gone) return null
  return (
    <div className={`loading ${done ? 'done' : ''}`}>
      <div className="loading-ring" />
      <strong>Preparing anatomy</strong>
      <div className="loading-bar"><i style={{ width: `${Math.max(6, progress)}%` }} /></div>
      <small>{Math.round(progress)}%</small>
    </div>
  )
}