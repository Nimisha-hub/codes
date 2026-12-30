import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import {
  HALF_LEN, R_CORE, TEAR_X, TH_BOT, TH_FRONT, TH_TOP,
  along, areaRatio, bend, capThickness, channelRadius, smooth,
} from './arteryShape'

const CELLS = 250 // flowing red cells
const LDL = 46 // cholesterol particles in the blood
const ENTER = 14 // cholesterol particles slipping into the wall
const CLOT = 190
const PLATELETS = 70
const FIBRIN = 130
const LUMPS = 420 // fat droplets on the cut plaque
const FOAM = 10 // foam cells inside the plaque
const RC = 0.27 // red cell radius

// biconcave disc (Evans and Fung profile)
function redCellGeometry() {
  const pts = []
  const n = 14
  const half = (r) => 0.5 * Math.sqrt(Math.max(0, 1 - r * r)) * (0.207 + 2.003 * r * r - 1.123 * r ** 4) * 1.15
  for (let i = 0; i <= n; i++) {
    const r = Math.sin((i / n) * (Math.PI / 2))
    pts.push(new THREE.Vector2(r, -half(r)))
  }
  for (let i = n - 1; i >= 0; i--) {
    const r = Math.sin((i / n) * (Math.PI / 2))
    pts.push(new THREE.Vector2(r, half(r)))
  }
  return new THREE.LatheGeometry(pts, 26)
}

// round cell with short arms
function plateletGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 4)
  const p = g.attributes.position
  const v = new THREE.Vector3()
  const arms = Array.from({ length: 12 }, (_, i) => {
    const y = 1 - ((i + 0.5) / 12) * 2
    const a = i * 2.39996
    const k = Math.sqrt(1 - y * y)
    return new THREE.Vector3(Math.cos(a) * k, y, Math.sin(a) * k)
  })
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize()
    let s = 0.68
    for (const a of arms) s += 1.0 * Math.pow(Math.max(0, v.dot(a)), 46)
    v.multiplyScalar(s)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

const rnd = Math.random
const NORMAL = new THREE.Color('#b8000c')
const WORN = new THREE.Color('#5a0a16')
const FAT_A = new THREE.Color('#dd9f2a')
const FAT_B = new THREE.Color('#f3cf72')
const BLEED = new THREE.Color('#5e0710')
const BLUE = new THREE.Color('#2c3a86')

// In the opened front half the cells stay out of the plaque; elsewhere they fill the channel.
const cellTheta = (theta) => {
  const t = ((theta - TH_BOT) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)
  return t < TH_TOP - TH_BOT ? (t < TH_FRONT - TH_BOT ? TH_BOT : TH_TOP) : theta
}

export default function ArteryBlood({ state }) {
  const refs = { cells: useRef(), ldl: useRef(), enter: useRef(), clot: useRef(), plates: useRef(), fibrin: useRef(), lumps: useRef(), foam: useRef(), nuclei: useRef() }
  const o = useMemo(() => new THREE.Object3D(), [])
  const c = useMemo(() => new THREE.Color(), [])
  const drawn = useRef({ A: -1, tear: -1 })

  const geo = useMemo(
    () => ({
      red: redCellGeometry(),
      platelet: plateletGeometry(),
      ball: new THREE.SphereGeometry(1, 18, 14),
      small: new THREE.SphereGeometry(1, 12, 9),
      thread: new THREE.CylinderGeometry(1, 1, 1, 5),
    }),
    [],
  )
  const mat = useMemo(() => {
    const p = (opts) => new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.42, ...opts })
    return {
      red: p({ color: '#ffffff', roughness: 0.42 }),
      ldl: p({ color: '#f0b21c', roughness: 0.3 }),
      fat: p({ color: '#ffffff', roughness: 0.3, clearcoat: 0.7 }),
      platelet: p({ color: '#e6dcff', roughness: 0.5 }),
      fibrin: p({ color: '#fff3dc', roughness: 0.6, clearcoat: 0 }),
      foam: p({ color: '#f8dc94', roughness: 0.22, transparent: true, opacity: 0.8 }),
      nucleus: p({ color: '#7a6bb5', roughness: 0.5 }),
    }
  }, [])

  const seed = useMemo(() => {
    const flowing = (x) => ({
      x, th: rnd() * Math.PI * 2, rho: Math.sqrt(rnd()),
      rot: new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6),
      spin: [(rnd() - 0.5) * 1.8, (rnd() - 0.5) * 1.8, (rnd() - 0.5) * 1.8],
      wait: -1.35 - 3.6 * rnd() * rnd(), // where it queues behind a clot
      shade: 0.82 + rnd() * 0.32, size: 0.93 + rnd() * 0.14, show: 1,
    })
    const spread = (n) => Array.from({ length: n }, (_, i) => flowing(-HALF_LEN + (2 * HALF_LEN * (i + rnd())) / n))
    const inClot = () => {
      const x = -1.35 + 2.3 * Math.pow(rnd(), 0.9)
      return { x, th: rnd() * Math.PI * 2, rho: Math.sqrt(rnd()), rot: new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6), shade: 0.75 + rnd() * 0.4 }
    }
    return {
      cells: spread(CELLS),
      ldl: spread(LDL),
      enter: Array.from({ length: ENTER }, (_, i) => ({ t: i / ENTER, x: (rnd() - 0.5) * 3.4, top: i % 2 === 0, z: rnd() })),
      clot: Array.from({ length: CLOT }, inClot),
      plates: Array.from({ length: PLATELETS }, () => ({ ...inClot(), size: 0.1 + rnd() * 0.05 })),
      fibrin: Array.from({ length: FIBRIN }, () => ({ ...inClot(), len: 0.5 + rnd() * 0.7 })),
      lumps: Array.from({ length: LUMPS }, () => ({ x: (rnd() + rnd() - 1) * 2.9, v: rnd(), top: rnd() < 0.5, size: 0.055 + 0.085 * rnd() * rnd() + 0.02, shade: rnd() })),
      foam: Array.from({ length: FOAM }, (_, i) => ({ x: -1.7 + (3.4 * (Math.floor(i / 2) + 0.5)) / (FOAM / 2) + (rnd() - 0.5) * 0.3, top: i % 2 === 0, v: 0.42 + 0.2 * rnd(), size: 0.2 + rnd() * 0.05 })),
    }
  }, [])

  const put = (mesh, i) => {
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
  }
  const at = (x, th, r) => o.position.set(x, bend(x) + r * Math.sin(th), r * Math.cos(th))

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1)
    const s = state.current
    const { A, flow, clot, tear, arrest, beat, rate } = s
    if (Object.values(refs).some((r) => !r.current)) return

    const surge = (0.55 + 1.0 * beat) * (1 - arrest)
    const speedOf = (x, rho, a) => Math.min(6, 1 / Math.pow(a, 0.85)) * (1.25 - 0.65 * rho * rho)
    const blocking = clot > 0.12

    // ---- flowing particles: red cells and cholesterol
    const move = (p, radius) => {
      const a = areaRatio(p.x, A)
      let v = 1.5 * rate * surge * flow * speedOf(p.x, p.rho, a)
      if (blocking) {
        if (p.x < p.wait) v = 1.5 * rate * surge * 0.55 * (1 - 0.8 * clot) // keeps arriving, then piles up
        else if (p.x < 1.1) v = 0
        else v = 0.55 * (1 - arrest) // the last blood drains away
      }
      const before = p.x
      p.x += v * dt
      if (blocking && before < p.wait && p.x >= p.wait) p.x = p.wait
      if (p.x > HALF_LEN) {
        if (blocking) p.x = HALF_LEN
        else {
          p.x = -HALF_LEN
          p.th = rnd() * Math.PI * 2
          p.rho = Math.sqrt(rnd())
        }
      }
      // swallowed by the clot, or gone downstream
      const gone = blocking && ((p.x > p.wait + 0.01 && p.x < 1.1) || p.x >= HALF_LEN - 0.01)
      p.show = THREE.MathUtils.damp(p.show, gone ? 0 : 1, gone ? 2.5 : 1.5, dt)
      const open = channelRadius(p.x, cellTheta(p.th), A, 0)
      return Math.max(0, open - radius * 0.95) * p.rho
    }

    seed.cells.forEach((p, i) => {
      const r = move(p, RC)
      const tight = 1 - Math.min(1, areaRatio(p.x, A) * 1.4) // 1 where the channel is tightest
      at(p.x, p.th, r)
      const still = blocking && Math.abs(p.x - p.wait) < 0.02 ? 0.05 : 1
      p.rot.x += p.spin[0] * dt * surge * still
      p.rot.y += p.spin[1] * dt * surge * still
      p.rot.z += p.spin[2] * dt * surge * still
      o.rotation.copy(p.rot)
      // cells bend and stretch to get through the narrow part
      const w = RC * p.size * p.show * (1 - 0.38 * tight)
      o.scale.set(w * (1 + 0.35 * tight), w, w)
      put(refs.cells.current, i)
      const past = smooth((p.x - 0.6) / 2)
      c.copy(NORMAL).lerp(WORN, past * Math.min(1, 0.55 * A + clot)).lerp(BLUE, 0.75 * arrest).multiplyScalar(p.shade)
      refs.cells.current.setColorAt(i, c)
    })
    refs.cells.current.instanceMatrix.needsUpdate = true
    refs.cells.current.instanceColor.needsUpdate = true

    seed.ldl.forEach((p, i) => {
      at(p.x, p.th, move(p, 0.08))
      o.rotation.set(0, 0, 0)
      o.scale.setScalar(0.075 * p.size * p.show)
      put(refs.ldl.current, i)
    })
    refs.ldl.current.instanceMatrix.needsUpdate = true

    // ---- cholesterol slipping through the lining into the plaque
    const growing = smooth(A / 0.08) * (1 - clot) * (1 - arrest)
    seed.enter.forEach((p, i) => {
      p.t += dt * 0.16
      if (p.t > 1) {
        p.t = 0
        p.x = (rnd() - 0.5) * 3.4
      }
      const th = p.top ? TH_TOP : TH_BOT
      const face = p.top ? -1 : 1
      const lining = channelRadius(p.x, th, A, 0)
      const deep = Math.min(R_CORE - 0.05, lining + capThickness(p.x, th, A) + 0.12)
      const start = Math.max(0.05, lining - 0.45)
      at(p.x - 0.5 * (1 - smooth(p.t * 1.6)), th + (face * 0.06) / Math.max(0.4, deep), start + (deep - start) * smooth((p.t - 0.2) / 0.6))
      o.scale.setScalar(0.075 * growing * smooth(p.t / 0.15) * smooth((1 - p.t) / 0.15))
      put(refs.enter.current, i)
    })
    refs.enter.current.instanceMatrix.needsUpdate = true

    // ---- clot: starts at the tear and fills the channel
    const from = channelRadius(TEAR_X, TH_BOT, A, 0)
    const grown = (p) => {
      const r = Math.max(0, channelRadius(p.x, cellTheta(p.th), A, tear) - 0.1) * p.rho
      const dy = r * Math.sin(p.th) - from * Math.sin(TH_BOT)
      const dz = r * Math.cos(p.th) - from * Math.cos(TH_BOT)
      const far = Math.min(1, Math.hypot(p.x - TEAR_X, dy, dz) / 2.2)
      at(p.x, p.th, r)
      return smooth((clot * 1.35 - far) / 0.32)
    }
    seed.clot.forEach((p, i) => {
      const k = grown(p)
      o.rotation.copy(p.rot)
      o.scale.setScalar(RC * 0.92 * k)
      put(refs.clot.current, i)
      c.set('#30060c').lerp(BLUE, 0.35 * arrest).multiplyScalar(p.shade)
      refs.clot.current.setColorAt(i, c)
    })
    seed.plates.forEach((p, i) => {
      const k = grown(p)
      // platelets arrive first, right after the tear
      o.scale.setScalar(p.size * Math.max(k, i < 22 ? smooth(tear * 1.4 - 0.4) * k ** 0.3 : 0))
      o.rotation.copy(p.rot)
      put(refs.plates.current, i)
    })
    seed.fibrin.forEach((p, i) => {
      const k = grown(p) * smooth((clot - 0.35) / 0.5)
      o.rotation.copy(p.rot)
      o.scale.set(0.017 * k, p.len * k, 0.017 * k)
      put(refs.fibrin.current, i)
    })
    refs.clot.current.instanceMatrix.needsUpdate = true
    refs.clot.current.instanceColor.needsUpdate = true
    refs.plates.current.instanceMatrix.needsUpdate = true
    refs.fibrin.current.instanceMatrix.needsUpdate = true

    // ---- fat droplets and foam cells on the cut plaque: only when its size changes
    const last = drawn.current
    if (Math.abs(last.A - A) < 0.0015 && Math.abs(last.tear - tear) < 0.004) return
    last.A = A
    last.tear = tear
    o.rotation.set(0, 0, 0)
    const inPlaque = (p, size) => {
      const th = p.top ? TH_TOP : TH_BOT
      const inner = channelRadius(p.x, th, A, p.top ? 0 : tear) + capThickness(p.x, th, A)
      const room = R_CORE - inner
      const pad = Math.min(room / 2, size * 0.8)
      const r = inner + pad + p.v * Math.max(0, room - 2 * pad)
      at(p.x, th, r)
      return Math.min(1, Math.max(0, (room - size * 0.7) / (size * 1.2)))
    }
    seed.lumps.forEach((p, i) => {
      const k = inPlaque(p, p.size)
      o.scale.setScalar(p.size * k)
      put(refs.lumps.current, i)
      const near = (p.top ? 0 : tear) * Math.exp(-(((p.x - TEAR_X) / 0.4) ** 2))
      c.copy(FAT_A).lerp(FAT_B, p.shade * 0.8).lerp(BLEED, 0.8 * near)
      refs.lumps.current.setColorAt(i, c)
    })
    seed.foam.forEach((p, i) => {
      const k = inPlaque(p, p.size) * (along(p.x) > 0.3 ? 1 : 0)
      o.scale.set(p.size * k, p.size * 0.85 * k, p.size * 0.7 * k)
      o.position.z += 0.08 * k
      put(refs.foam.current, i)
      o.position.z += 0.09 * k
      o.position.y += (p.top ? 0.06 : 0.09) * k
      o.scale.setScalar(p.size * 0.42 * k)
      put(refs.nuclei.current, i)
    })
    refs.lumps.current.instanceMatrix.needsUpdate = true
    refs.lumps.current.instanceColor.needsUpdate = true
    refs.foam.current.instanceMatrix.needsUpdate = true
    refs.nuclei.current.instanceMatrix.needsUpdate = true
  })

  const inst = (key, g, m, n, shadow) => (
    <instancedMesh ref={refs[key]} args={[g, m, n]} frustumCulled={false} castShadow={shadow} receiveShadow={shadow} />
  )
  return (
    <group>
      {inst('cells', geo.red, mat.red, CELLS, true)}
      {inst('ldl', geo.small, mat.ldl, LDL, true)}
      {inst('enter', geo.small, mat.ldl, ENTER, false)}
      {inst('clot', geo.red, mat.red, CLOT, true)}
      {inst('plates', geo.platelet, mat.platelet, PLATELETS, true)}
      {inst('fibrin', geo.thread, mat.fibrin, FIBRIN, false)}
      {inst('lumps', geo.small, mat.fat, LUMPS, false)}
      {inst('foam', geo.ball, mat.foam, FOAM, false)}
      {inst('nuclei', geo.small, mat.nucleus, FOAM, false)}
    </group>
  )
}

