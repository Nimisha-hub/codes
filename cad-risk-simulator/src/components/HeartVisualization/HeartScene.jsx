import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import HeartModel from './HeartModel'
import LoadingOverlay from './LoadingOverlay'
import { LEG_SITE_Y, isBodyView, partAt } from './explore/regions'
import './explore/explore.css'

// The close-up scenes load only when they are opened
const ArteryView = lazy(() => import('./artery/ArteryView'))
const FoamCellView = lazy(() => import('./artery/FoamCellView'))
const DIVE_MS = 1500 // the camera flies toward the artery first, then the close-up fades in
const FADE_MS = 950
// camera stops that open a close-up over the 3D body
const CLOSE_UP = { narrowing: 'coronary', legInside: 'leg', wall: 'foam' }

// Moves the camera to a saved stop, or to a point the user picked, then hands control back
function CameraRig({ anchors, stop, focus, zoom, controls }) {
  const { camera } = useThree()
  const anim = useRef(null)
  const first = useRef(true)

  const fly = useCallback((pos, target) => {
    const c = controls.current
    if (!c) return
    if (first.current) {
      camera.position.copy(pos)
      c.target.copy(target)
      c.update()
      first.current = false
      return
    }
    anim.current = { t: 0, fp: camera.position.clone(), ft: c.target.clone(), tp: pos, tt: target }
  }, [camera, controls])

  useEffect(() => {
    if (focus) {
      const dir = camera.position.clone().sub(controls.current?.target ?? focus.point).normalize()
      fly(focus.point.clone().addScaledVector(dir, focus.dist ?? 0.5), focus.point)
      return
    }
    const to = anchors?.[stop]
    if (to) fly(to.pos.clone(), to.target.clone())
  }, [anchors, stop, focus, fly, camera, controls])

  // + and - buttons
  useEffect(() => {
    const c = controls.current
    if (!zoom || !c) return
    const target = c.target.clone()
    const away = camera.position.clone().sub(target)
    away.setLength(Math.min(5, Math.max(0.12, away.length() * zoom.factor)))
    anim.current = { t: 0.35, fp: camera.position.clone(), ft: target, tp: target.clone().add(away), tt: target, quick: true }
  }, [zoom, camera, controls])

  // dragging or scrolling takes over from a running camera move
  useEffect(() => {
    const c = controls.current
    const stopMove = () => { anim.current = null }
    c?.addEventListener('start', stopMove)
    return () => c?.removeEventListener('start', stopMove)
  }, [controls])

  useFrame((_, dt) => {
    const a = anim.current
    if (!a) return
    if (a.quick) {
      a.k = Math.min(1, (a.k ?? 0) + dt / 0.35)
      camera.position.lerpVectors(a.fp, a.tp, 1 - (1 - a.k) ** 3)
      controls.current.update()
      if (a.k >= 1) anim.current = null
      return
    }
    a.t = Math.min(1, a.t + dt / 2.2)
    const k = a.t < 0.5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2 // easeInOutCubic
    camera.position.lerpVectors(a.fp, a.tp, k)
    controls.current.target.lerpVectors(a.ft, a.tt, k)
    controls.current.update()
    if (a.t >= 1) anim.current = null
  })
  return null
}

// Click (without dragging) on the body to zoom to that part
function PickPart({ skin, onPick }) {
  const { gl, camera } = useThree()
  useEffect(() => {
    if (!skin?.length || !onPick) return
    const el = gl.domElement
    const ray = new THREE.Raycaster()
    let down = null
    const press = (e) => { down = [e.clientX, e.clientY] }
    const release = (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return
      down = null
      const b = el.getBoundingClientRect()
      ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera)
      const hit = ray.intersectObjects(skin, false)[0]
      if (!hit) return
      // aim a little inside the body, where the vessels are
      const point = hit.point.clone().addScaledVector(ray.ray.direction, 0.035)
      onPick({ point, ...partAt(point) })
    }
    el.addEventListener('pointerdown', press)
    el.addEventListener('pointerup', release)
    el.style.cursor = 'zoom-in'
    return () => {
      el.removeEventListener('pointerdown', press)
      el.removeEventListener('pointerup', release)
      el.style.cursor = ''
    }
  }, [skin, onPick, gl, camera])
  return null
}

const LEG_PINS = [
  { text: 'Healthy leg', at: [-0.24, 0.36, 0.04] },
  { text: 'Leg with plaque (example)', at: [0.27, 0.36, 0.04], sick: true },
  { text: 'Plaque in the femoral artery', at: [0.055, LEG_SITE_Y, 0.02], sick: true, needs: 0.05, line: true },
]
function Pins({ els, show, level }) {
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    LEG_PINS.forEach((p, i) => {
      const el = els.current[i]
      if (!el) return
      v.set(...p.at).project(camera)
      const x = (v.x * 0.5 + 0.5) * size.width
      const y = (0.5 - v.y * 0.5) * size.height
      el.style.left = `${x.toFixed(1)}px`
      el.style.top = `${y.toFixed(1)}px`
      const sick = (level?.stenosis ?? 0) > 0.04
      const inside = x > 20 && x < size.width - 20 && y > 14 && y < size.height - 14
      el.style.opacity = show && inside && (!p.sick || sick) ? '1' : '0'
    })
  })
  return null
}

// Soft studio reflections, so the tissue looks moist
function SoftReflections() {
  const { gl, scene } = useThree()
  useEffect(() => {
    let env
    let gone = false
    import('three/examples/jsm/environments/RoomEnvironment.js').then(({ RoomEnvironment }) => {
      if (gone) return
      const pmrem = new THREE.PMREMGenerator(gl)
      env = pmrem.fromScene(new RoomEnvironment(), 0.04)
      scene.environment = env.texture
      scene.environmentIntensity = 0.38
      pmrem.dispose()
    })
    return () => {
      gone = true
      scene.environment = null
      env?.dispose()
    }
  }, [gl, scene])
  return null
}

// Draws the body only while it can be seen; its heartbeat keeps running for the ECG
function DrawBody({ hidden }) {
  useFrame(({ gl, scene, camera }) => {
    if (!hidden) gl.render(scene, camera)
  }, 1)
  return null
}

/**
 * explore: allow click-to-zoom, panning and the + / - buttons (3D Heart page)
 * focus:   { point, dist } picked by the user; wins over `stop`
 * leg:     level of the example leg plaque (same shape as levelConfig)
 */
export default function HeartScene({ levelConfig, stop, heartRate, miConfirmed, sync, explore = false, focus = null, onPick, leg }) {
  const controls = useRef()
  const [anchors, setAnchors] = useState(null)
  const onReady = useCallback((a) => setAnchors(a), [])
  const [zoom, setZoom] = useState(null)
  const pins = useRef([])

  // close-up shown over the body: kind = which one is loaded, shown = faded in, covered = body not drawn
  const want = CLOSE_UP[stop] ?? null
  const [kind, setKind] = useState(null)
  const [shown, setShown] = useState(false)
  const [covered, setCovered] = useState(false)
  const now = useRef(null)
  useEffect(() => {
    if (!anchors) return
    const timers = []
    const later = (ms, fn) => timers.push(setTimeout(fn, ms))
    const load = (k) => { now.current = k; setKind(k) }
    setCovered(false)
    if (!want) {
      setShown(false)
      later(FADE_MS, () => load(null))
    } else {
      const other = now.current && now.current !== want
      if (other) setShown(false)
      const start = other ? FADE_MS : now.current ? 0 : DIVE_MS * 0.4
      later(start, () => load(want))
      const show = other ? start + 250 : now.current ? 0 : DIVE_MS
      later(show, () => setShown(true))
      later(show + FADE_MS + 400, () => setCovered(true))
    }
    return () => timers.forEach(clearTimeout)
  }, [want, anchors])

  const body = isBodyView(stop)
  const free = explore && !want

  return (
    <div className={`scene${kind && shown ? ' in-artery' : ''}`}>
      <Canvas
        dpr={[1, 2]}
        camera={{ fov: 35, near: 0.005, far: 50, position: [0, 0.9, 3] }} // near <= 5 mm for the narrowing stop
        gl={{ antialias: true, alpha: true }}
        style={{ background: 'transparent' }}
      >
        <SoftReflections />
        <hemisphereLight args={['#ffffff', '#c9b3b0', 0.75]} />
        <directionalLight position={[2, 3, 4]} intensity={1.8} />
        <directionalLight position={[-3, 1.5, -2]} intensity={0.7} color="#cfe0ff" />
        <directionalLight position={[0, -2, 3]} intensity={0.25} color="#ffe3d6" />

        <Suspense fallback={null}>
          <HeartModel
            levelConfig={levelConfig}
            stop={stop}
            heartRate={heartRate}
            miConfirmed={miConfirmed}
            sync={sync}
            onReady={onReady}
            leg={leg}
          />
        </Suspense>

        <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} enablePan={free} screenSpacePanning zoomToCursor={free} minDistance={0.015} maxDistance={6} />
        <CameraRig anchors={anchors} stop={stop} focus={focus} zoom={zoom} controls={controls} />
        {explore && body && <PickPart skin={anchors?.skin} onPick={onPick} />}
        {explore && <Pins els={pins} show={stop === 'legs'} level={leg} />}
        <DrawBody hidden={covered} />
      </Canvas>
      {explore && (
        <div className="body-pins">
          {LEG_PINS.map((p, i) => (
            <span key={p.text} ref={(el) => (pins.current[i] = el)} className={p.line ? 'line' : ''}>{p.text}</span>
          ))}
        </div>
      )}
      {free && (
        <div className="zoom-btns" role="group" aria-label="Zoom">
          <button type="button" aria-label="Zoom in" onClick={() => setZoom({ factor: 0.62 })}>+</button>
          <button type="button" aria-label="Zoom out" onClick={() => setZoom({ factor: 1.6 })}>−</button>
        </div>
      )}
      {kind && (
        <Suspense fallback={null}>
          {kind === 'foam' ? (
            <FoamCellView on={shown} />
          ) : (
            <ArteryView key={kind} levelConfig={kind === 'leg' ? leg : levelConfig} heartRate={heartRate} sync={sync} on={shown} />
          )}
        </Suspense>
      )}
      <LoadingOverlay />
    </div>
  )
}
