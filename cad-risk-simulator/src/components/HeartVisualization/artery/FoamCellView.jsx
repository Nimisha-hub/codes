import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { StudioLight } from './ArteryView'
import './ArteryView.css'

// "Inside the plaque": an immune cell (macrophage) in the artery wall takes in LDL cholesterol
// until it is full of fat and becomes a foam cell. ILLUSTRATIVE, not to scale.

const LOOP = 15 // seconds: reach out, take in cholesterol, turn into a foam cell, start again
const ARMS = 34
const LDL = 60
const clamp01 = (x) => Math.min(1, Math.max(0, x))
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t) }
const BLUE = new THREE.Color('#2f52a8')
const FAT = new THREE.Color('#d98f30')

const sphere = (n, k) => {
  const y = 1 - ((k + 0.5) / n) * 2
  const a = k * 2.39996
  const r = Math.sqrt(1 - y * y)
  return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)
}

// ball covered in small round bumps
function bumpyCell(bumps, height, sharp) {
  let g = new THREE.IcosahedronGeometry(1, 48)
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  g = mergeVertices(g, 1e-4)
  const dirs = Array.from({ length: bumps }, (_, k) => sphere(bumps, k).addScaledVector(new THREE.Vector3().randomDirection(), 0.09).normalize())
  const size = dirs.map(() => 0.65 + Math.random() * 0.6)
  const p = g.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize()
    let h = 0
    for (let k = 0; k < bumps; k++) {
      const d = v.dot(dirs[k])
      if (d > 0.8) h = Math.max(h, size[k] * Math.sqrt(Math.max(0, 1 - (1 - d) * sharp)))
    }
    v.multiplyScalar(0.92 + height * h)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

function armGeometry() {
  const g = new THREE.CylinderGeometry(0.16, 1, 1, 7, 14, false)
  g.translate(0, 0.5, 0)
  return g
}

function Cell({ clock }) {
  const group = useRef()
  const young = useRef()
  const foam = useRef()
  const arms = useRef()
  const geo = useMemo(() => ({ young: bumpyCell(230, 0.12, 130), foam: bumpyCell(120, 0.2, 26), arm: armGeometry() }), [])
  const mat = useMemo(() => {
    const m = (o) => new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.35, envMapIntensity: 0.5, transparent: true, ...o })
    const arm = m({ color: '#3f63b8' })
    // the arms wave: bend grows toward the tip
    arm.onBeforeCompile = (s) => {
      s.uniforms.uT = clock.uT
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float id = instanceMatrix[3].x * 31.0 + instanceMatrix[3].y * 17.0;
          float k = position.y;
          transformed.x += (sin(uT * 1.5 + id + k * 5.0) * 3.4 + sin(id * 3.0) * 5.0 * k) * k;
          transformed.z += (cos(uT * 1.2 + id * 2.0 + k * 4.0) * 3.4 + cos(id * 5.0) * 5.0 * k) * k;`)
    }
    return { young: m({ color: BLUE }), foam: m({ color: '#dd9a35', side: THREE.DoubleSide }), arm }
  }, [clock])
  const dirs = useMemo(() => Array.from({ length: ARMS }, (_, k) => sphere(ARMS, k)).map((d) => ({ d: d.clone().add(new THREE.Vector3(0.75, 0.05, 0.25)).normalize(), len: 0.7 + Math.random() * 0.8, w: 0.028 + Math.random() * 0.018 })), [])
  const o = useMemo(() => new THREE.Object3D(), [])

  useFrame(() => {
    const t = clock.t
    const eat = smooth((t - 2) / 7) // 0 = empty, 1 = full of fat
    const turn = smooth((t - 7.2) / 2.6) // blue cell -> foam cell
    const end = smooth((t - (LOOP - 1.1)) / 1)
    const start = smooth(t / 1)
    const all = start * (1 - end)
    const size = 1 + 0.22 * eat
    group.current.scale.setScalar(size)
    group.current.rotation.set(0.12 * Math.sin(clock.uT.value * 0.35), 0.25 * Math.sin(clock.uT.value * 0.22), 0.05 * Math.sin(clock.uT.value * 0.6))
    mat.young.color.copy(BLUE).lerp(FAT, 0.65 * eat)
    mat.young.opacity = all * (1 - turn)
    mat.foam.opacity = all * turn
    mat.arm.opacity = all * (1 - turn)
    young.current.visible = mat.young.opacity > 0.01
    foam.current.visible = mat.foam.opacity > 0.01
    young.current.scale.setScalar(1 + 0.02 * Math.sin(clock.uT.value * 2))
    foam.current.scale.setScalar(0.9 + 0.17 * turn)
    const reach = 1 - 0.75 * smooth((t - 5) / 3.5)
    dirs.forEach((a, i) => {
      o.position.copy(a.d).multiplyScalar(0.86)
      o.quaternion.setFromUnitVectors(o.up, a.d)
      o.scale.set(a.w, a.len * reach, a.w)
      o.updateMatrix()
      arms.current.setMatrixAt(i, o.matrix)
    })
    arms.current.instanceMatrix.needsUpdate = true
    arms.current.visible = mat.arm.opacity > 0.01
  })
  return (
    <group ref={group}>
      <mesh ref={young} geometry={geo.young} material={mat.young} />
      <mesh ref={foam} geometry={geo.foam} material={mat.foam} />
      <instancedMesh ref={arms} args={[geo.arm, mat.arm, ARMS]} frustumCulled={false} />
    </group>
  )
}

function Cholesterol({ clock }) {
  const ref = useRef()
  const o = useMemo(() => new THREE.Object3D(), [])
  const v = useMemo(() => new THREE.Vector3(), [])
  const list = useMemo(() => Array.from({ length: LDL }, (_, i) => {
    const eaten = i < 30
    return {
      eaten, from: new THREE.Vector3(eaten ? 1.8 + Math.random() * 2.6 : (Math.random() - 0.5) * 10, (Math.random() - 0.5) * (eaten ? 3.6 : 5.4), eaten ? (Math.random() - 0.3) * 1.6 : -2.6 + Math.random() * 3.4),
      at: 1.6 + (i / 30) * 5.6, size: 0.07 + Math.random() * 0.055, ph: Math.random() * 9,
    }
  }), [])
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#e89a14', roughness: 0.28, clearcoat: 0.6, envMapIntensity: 0.6 }), [])
  const geo = useMemo(() => new THREE.IcosahedronGeometry(1, 5), [])
  useFrame(() => {
    const t = clock.t
    const T = clock.uT.value
    list.forEach((q, i) => {
      v.copy(q.from)
      v.x += 0.14 * Math.sin(T * 0.7 + q.ph)
      v.y += 0.14 * Math.cos(T * 0.6 + q.ph)
      let k = 1
      if (q.eaten) {
        const go = smooth((t - q.at) / 1.7)
        v.lerp(o.position.copy(q.from).normalize().multiplyScalar(0.8), go)
        k = (1 - smooth((go - 0.86) / 0.14)) * smooth(t / 1.2)
      }
      o.position.copy(v)
      o.scale.setScalar(Math.max(1e-5, q.size * k))
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[geo, mat, LDL]} frustumCulled={false} />
}

// foam cells that have already formed, and the soft fibres of the artery wall
function Surroundings({ clock }) {
  const ref = useRef()
  const cells = useMemo(() => [[-3.4, -1.45, -1.7, 0.62], [-4.3, 1.5, -3, 0.8], [3.9, -1.9, -2.6, 0.72], [4.6, 1.9, -4, 0.85], [-1.6, 2.35, -3.6, 0.55]], [])
  const geo = useMemo(() => bumpyCell(70, 0.22, 40), [])
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#d99a3e', roughness: 0.45, clearcoat: 0.4, envMapIntensity: 0.45 }), [])
  const fibres = useMemo(() => {
    const list = []
    for (let i = 0; i < 46; i++) {
      const y = (Math.random() - 0.5) * 9
      const z = -3.2 - Math.random() * 4
      const pts = Array.from({ length: 7 }, (_, k) => new THREE.Vector3(-9 + k * 3, y + Math.sin(k * 1.3 + i) * 0.45, z + Math.cos(k + i) * 0.4))
      list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.03 + Math.random() * 0.07, 6))
    }
    return list
  }, [])
  const fibre = useMemo(() => new THREE.MeshStandardMaterial({ color: '#a13d3c', roughness: 0.6 }), [])
  useFrame(() => {
    ref.current.children.forEach((c, i) => { c.rotation.y = 0.12 * Math.sin(clock.uT.value * 0.3 + i); c.position.y = cells[i][1] + 0.08 * Math.sin(clock.uT.value * 0.5 + i * 2) })
  })
  return (
    <>
      <group ref={ref}>{cells.map((c, i) => <mesh key={i} geometry={geo} material={mat} position={[c[0], c[1], c[2]]} scale={c[3]} />)}</group>
      {fibres.map((g, i) => <mesh key={i} geometry={g} material={fibre} />)}
    </>
  )
}

// small map: which part of the artery this close-up shows
function WhereAmI() {
  return (
    <figure className="foam-map">
      <svg viewBox="0 0 132 60" role="img" aria-label="Artery cut open. The close-up is inside the plaque in its wall.">
        <rect x="2" y="6" width="128" height="48" rx="6" fill="#dba596" />
        <rect x="2" y="15" width="128" height="30" fill="#fff" />
        <path d="M22 15 Q66 34 110 15 Z" fill="#e8b440" />
        {[14, 32, 104, 121, 50, 86, 68].map((x, i) => <ellipse key={x} cx={x} cy={i > 3 ? 36 : 28 + (i % 2) * 8} rx="5" ry="3" fill="#b8000c" />)}
        <circle cx="66" cy="19" r="8" fill="none" stroke="#1e2f4d" strokeWidth="2.5" />
      </svg>
      <figcaption>You are here, inside the plaque</figcaption>
    </figure>
  )
}

const STEPS = [
  { until: 3, text: 'Cholesterol (yellow) is stuck in the artery wall. An immune cell (blue) comes to clear it.' },
  { until: 8, text: 'The immune cell eats the cholesterol and starts to fill with fat.' },
  { until: LOOP, text: 'It is now full of fat: a foam cell. Many of these together make the plaque.' },
]

function Clock({ clock, onStep }) {
  const last = useRef(-1)
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1)
    clock.uT.value += dt
    clock.t = (clock.t + dt) % LOOP
    const i = STEPS.findIndex((s) => clock.t < s.until)
    if (i !== last.current) { last.current = i; onStep(i) }
  }, -1)
  return null
}

export default function FoamCellView({ on }) {
  const clock = useMemo(() => ({ t: 0, uT: { value: 0 } }), [])
  const [step, setStep] = useState(0)
  useEffect(() => { if (on) clock.t = 0 }, [on, clock])
  return (
    <div className={`artery-view foam-view${on ? ' on' : ''}`} role="group" aria-label="Illustration of an immune cell turning into a foam cell inside the artery wall">
      <Canvas dpr={[1, 1.75]} camera={{ fov: 34, near: 0.1, far: 40, position: [0.35, 0.2, 7.6] }} gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.82 }}>
        <fog attach="fog" args={['#d98f86', 6.5, 15]} />
        <StudioLight />
        <hemisphereLight args={['#fff1ec', '#a34a4a', 0.7]} />
        <directionalLight position={[-3, 5, 6]} intensity={2.2} color="#fff4ea" />
        <directionalLight position={[5, -1, 2]} intensity={0.7} color="#ffd0b8" />
        <Clock clock={clock} onStep={setStep} />
        <group position={[-0.35, -0.22, 0]}><Cell clock={clock} /><Cholesterol clock={clock} /></group>
        <Surroundings clock={clock} />
      </Canvas>
      <div className="foam-caption">
        <WhereAmI />
        <p aria-live="polite">
          <b>Step {Math.max(0, step) + 1} of 3</b>
          {STEPS[Math.max(0, step)].text}
        </p>
      </div>
    </div>
  )
}
