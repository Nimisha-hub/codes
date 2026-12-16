import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import HeartModel from './HeartModel'
import LoadingOverlay from './LoadingOverlay'

// Moves the camera to cam_<stop> looking at cam_<stop>_target, then hands control back to the user
function CameraRig({ anchors, stop, controls }) {
  const { camera } = useThree()
  const anim = useRef(null)
  const first = useRef(true)

  useEffect(() => {
    const to = anchors?.[stop]
    const c = controls.current
    if (!to || !c) return
    if (first.current) {
      camera.position.copy(to.pos)
      c.target.copy(to.target)
      c.update()
      first.current = false
      return
    }
    anim.current = { t: 0, fp: camera.position.clone(), ft: c.target.clone(), tp: to.pos, tt: to.target }
  }, [anchors, stop, camera, controls])

  useFrame((_, dt) => {
    const a = anim.current
    if (!a) return
    a.t = Math.min(1, a.t + dt / 2.2)
    const k = a.t < 0.5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2 // easeInOutCubic
    camera.position.lerpVectors(a.fp, a.tp, k)
    controls.current.target.lerpVectors(a.ft, a.tt, k)
    controls.current.update()
    if (a.t >= 1) anim.current = null
  })
  return null
}

export default function HeartScene({ levelConfig, stop, heartRate, miConfirmed, sync }) {
  const controls = useRef()
  const [anchors, setAnchors] = useState(null)
  const onReady = useCallback((a) => setAnchors(a), [])

  return (
    <div className="scene">
      <Canvas
        dpr={[1, 2]}
        camera={{ fov: 35, near: 0.005, far: 50, position: [0, 0.9, 3] }} // near <= 5 mm for the narrowing stop
        gl={{ antialias: true, alpha: true }}
        style={{ background: 'transparent' }}
      >
        <hemisphereLight args={['#ffffff', '#c9d6ee', 1.0]} />
        <directionalLight position={[2, 3, 4]} intensity={1.7} />
        <directionalLight position={[-3, 1.5, -2]} intensity={0.7} color="#cfe0ff" />
        <directionalLight position={[0, -2, 3]} intensity={0.35} color="#ffe3d6" />

        <Suspense fallback={null}>
          <HeartModel
            levelConfig={levelConfig}
            stop={stop}
            heartRate={heartRate}
            miConfirmed={miConfirmed}
            sync={sync}
            onReady={onReady}
          />
        </Suspense>

        <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} enablePan={false} minDistance={0.015} maxDistance={6} />
        <CameraRig anchors={anchors} stop={stop} controls={controls} />
      </Canvas>
      <LoadingOverlay />
    </div>
  )
}