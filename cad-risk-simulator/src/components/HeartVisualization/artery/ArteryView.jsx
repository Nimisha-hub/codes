import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { distalFlowPct } from '../lib/risk'
import ArteryWall from './ArteryWall'
import ArteryBlood from './ArteryBlood'
import { R, R_CORE, TEAR_X, TH_BOT, TH_TOP, bend, channelRadius, narrowing } from './arteryShape'
import './ArteryView.css'

// "Coronary view": a cutaway of the LAD that follows the same levelConfig as the heart.
// ILLUSTRATIVE: not to scale and not the patient's own artery.

export function StudioLight() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const env = pmrem.fromScene(room, 0.04)
    scene.environment = env.texture
    return () => {
      scene.environment = null
      env.dispose()
      room.dispose?.()
      pmrem.dispose()
    }
  }, [gl, scene])
  return null
}

// Smooths the page's values and puts the tear before the clot
function Driver({ state, levelConfig, heartRate, sync }) {
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1)
    const s = state.current
    const L = levelConfig ?? {}
    const damp = THREE.MathUtils.damp
    s.s = damp(s.s, L.stenosis ?? 0, 1.3, dt)
    s.A = narrowing(s.s)
    s.arrest = damp(s.arrest, L.arrest ?? 0, 2, dt)
    const shut = (L.occlusion ?? 0) > 0.5
    if (shut) {
      s.tear = Math.min(1, s.tear + dt / 1.6)
      if (s.tear > 0.7) s.clot = Math.min(1, s.clot + dt / 5)
    } else {
      s.clot = Math.max(0, s.clot - dt / 1.2)
      if (s.clot < 0.2) s.tear = Math.max(0, s.tear - dt / 1.2)
    }
    s.flow = distalFlowPct(s.s) / 100
    s.tired = Math.min(1, 0.7 * s.A + 0.4 * s.clot)
    s.rate = (heartRate * (L.hrFactor ?? 1)) / 72
    s.beat = sync?.current?.beat ?? 0
  }, -1)
  return null
}

function Pulse({ state, children }) {
  const ref = useRef()
  useFrame(() => {
    const k = 1 + 0.012 * state.current.beat * (1 - state.current.arrest)
    ref.current.scale.set(1, k, k)
  })
  return <group ref={ref}>{children}</group>
}

// Labels are plain HTML over the canvas; Pins moves each one to its point in the scene every frame.
const LABELS = [
  { text: 'Inner lining (endothelium)', at: () => [-2.4, TH_TOP, R + 0.03], show: (s) => s.A < 0.3 && s.clot < 0.3 },
  { text: 'Muscle wall', at: () => [2.9, TH_TOP, 1.8], show: (s) => s.A < 0.3 && s.clot < 0.3 },
  { text: 'Plaque (fat and cholesterol)', at: (s) => [0.9, TH_TOP, (channelRadius(0.9, TH_TOP, s.A) + R_CORE) / 2 + 0.1], show: (s) => s.A > 0.12 },
  { text: 'Fibrous cap', below: true, at: (s) => [0.75, TH_BOT, channelRadius(0.75, TH_BOT, s.A) + 0.05], show: (s) => s.A > 0.3 && s.tear < 0.1 },
  { text: 'Plaque tears', below: true, alert: true, at: (s) => [TEAR_X, TH_BOT, channelRadius(TEAR_X, TH_BOT, s.A, s.tear) + 0.1], show: (s) => s.tear > 0.4 },
  { text: 'Blood clot', alert: true, at: () => [-1.0, 0.3, 0.5], show: (s) => s.clot > 0.55 },
  { text: 'No flow beyond the clot', at: () => [3.0, 0.3, 0.4], show: (s) => s.clot > 0.8 },
]

function Pins({ state, els }) {
  const group = useRef()
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    LABELS.forEach((label, i) => {
      const el = els.current[i]
      if (!el) return
      const [x, th, r] = label.at(state.current)
      v.set(x, bend(x) + r * Math.sin(th), r * Math.cos(th) + 0.05)
      group.current.localToWorld(v).project(camera)
      const px = (v.x * 0.5 + 0.5) * size.width
      const py = (0.5 - v.y * 0.5) * size.height
      el.style.left = `${px.toFixed(1)}px`
      el.style.top = `${py.toFixed(1)}px`
      const inside = px > 30 && px < size.width - 30 && py > 10 && py < size.height - 10
      el.style.opacity = inside && label.show(state.current) ? '1' : '0'
    })
  })
  return <group ref={group} />
}

// Keeps the plaque framed in wide and in narrow boxes
function Framing() {
  const { camera, size, controls } = useThree()
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    const d = Math.min(19, Math.max(10.8, 15.5 / Math.max(0.7, aspect)))
    const dir = new THREE.Vector3(-0.36, 0.3, 1).normalize()
    camera.position.copy(dir.multiplyScalar(d))
    controls?.target.set(0, 0.12, 0)
    controls?.update()
    camera.lookAt(0, 0.12, 0)
  }, [camera, controls, size.width, size.height])
  return null
}

export default function ArteryView({ levelConfig, heartRate = 72, sync, on }) {
  const state = useRef({ s: levelConfig?.stenosis ?? 0, A: narrowing(levelConfig?.stenosis ?? 0), flow: 1, tear: 0, clot: 0, arrest: 0, tired: 0, beat: 0, rate: 1 })
  const tags = useRef([])
  const [labels, setLabels] = useState(true)
  const camera = useMemo(() => ({ fov: 34, near: 0.1, far: 80, position: [-3.5, 3, 10] }), [])

  return (
    <div className={`artery-view${on ? ' on' : ''}`} role="group" aria-label="Illustrative cutaway of the left anterior descending coronary artery">
      <Canvas
        shadows={{ type: THREE.PCFShadowMap }}
        dpr={[1, 1.75]}
        camera={camera}
        gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.86 }}
      >
        <StudioLight />
        <hemisphereLight args={['#ffffff', '#c98f86', 0.35]} />
        <directionalLight
          position={[-3, 8, 7]}
          intensity={1.9}
          color="#fff6ee"
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-8}
          shadow-camera-right={8}
          shadow-camera-top={5}
          shadow-camera-bottom={-5}
          shadow-camera-far={24}
          shadow-bias={-0.0006}
          shadow-normalBias={0.03}
          shadow-radius={5}
        />
        <directionalLight position={[7, 2, -5]} intensity={0.7} color="#dfe9ff" />
        <Driver state={state} levelConfig={levelConfig} heartRate={heartRate} sync={sync} />
        <group rotation={[0, 0, 0.1]}>
          <Pulse state={state}>
            <ArteryWall state={state} />
            <ArteryBlood state={state} />
          </Pulse>
          <Pins state={state} els={tags} />
        </group>
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.08}
          enablePan={false}
          minDistance={4}
          maxDistance={20}
          minAzimuthAngle={-1.15}
          maxAzimuthAngle={1.15}
          minPolarAngle={0.55}
          maxPolarAngle={1.95}
        />
        <Framing />
      </Canvas>
      <div className="artery-tags" hidden={!labels}>
        {LABELS.map((label, i) => (
          <span
            key={label.text}
            ref={(el) => (tags.current[i] = el)}
            className={`artery-tag${label.below ? ' below' : ''}${label.alert ? ' alert' : ''}`}
          >
            {label.text}
          </span>
        ))}
      </div>
      <button type="button" className="artery-labels-btn" aria-pressed={labels} onClick={() => setLabels((v) => !v)}>
        {labels ? 'Hide labels' : 'Show labels'}
      </button>
    </div>
  )
}
