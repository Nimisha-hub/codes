import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { crossSection, distalFlowPct } from './lib/risk'

const FLOW_URL = '/models/arohan/flow_paths.json'
const SPEED = 38 // path points per second at 72 bpm (~3.8 cm/s); points are ~1 mm apart
const DENSITY = 1.1 // one particle per ~1.1 path points
const THROAT = 4 // points either side of the narrowing that count as the narrowed segment
const QUEUE = 10 // points before the narrowing where held-back cells slow down and bunch up
const FADE_IN = 8 // points after the narrowing over which the colour shifts

// Particle size per camera stop (multiplies the vessel radius) so the flow reads at every zoom
const SIZE = { full: 0, cardio: 1.9, heart: 1.6, narrowing: 0.55 }

const NORMAL = new THREE.Color('#7a0009') // very dark red
const PURPLE = new THREE.Color('#6a1fa8') // after the plaque: less oxygen gets through
const NEARLY_BLACK = new THREE.Color('#1d1030')
const ARREST_BLUE = new THREE.Color('#3a4fb8')
const UP = new THREE.Vector3(0, 1, 0)

// accepts [[x,y,z],...] or a flat [x,y,z,x,y,z,...]
function toFloat(arr, n, k) {
  if (!arr) return new Float32Array(n * k)
  if (Array.isArray(arr[0])) {
    const out = new Float32Array(arr.length * k)
    arr.forEach((v, i) => {
      for (let j = 0; j < k; j++) out[i * k + j] = v[j] ?? 0
    })
    return out
  }
  return Float32Array.from(arr)
}

function newParticle(f) {
  return {
    f,
    off: new THREE.Vector3().randomDirection().multiplyScalar(Math.sqrt(Math.random())),
    gate: Math.random(), // compared with the share of flow that gets through
    shade: 0.85 + Math.random() * 0.3, // small brightness variation between cells
  }
}

function normalise(raw) {
  const root = raw.paths ?? raw
  const entries = Array.isArray(root)
    ? root.map((p, i) => [p.name ?? `path${i}`, p])
    : Object.entries(root)
  const out = []
  for (const [name, p] of entries) {
    if (!p || !p.points) continue
    const n = Array.isArray(p.points[0]) ? p.points.length : p.points.length / 3
    const rad = p.radius ? Float32Array.from(p.radius) : new Float32Array(n).fill(0.0011)
    const count = Math.max(16, Math.round(n / DENSITY))
    const parts = Array.from({ length: count }, (_, i) => newParticle((i / count) * (n - 1)))
    out.push({
      name,
      n,
      pts: toFloat(p.points, n, 3),
      rad,
      b: toFloat(p.beat, n, 3),
      a: toFloat(p.atrial_beat, n, 3),
      sIdx: typeof p.stenosis_index === 'number' ? p.stenosis_index : null,
      parts,
    })
  }
  return out
}

// position of point i on the path, moved with the heartbeat
function pointAt(p, i, beat, atrial, out) {
  for (let k = 0; k < 3; k++) {
    out.setComponent(
      k,
      p.pts[i * 3 + k] + beat * p.b[i * 3 + k] + atrial * p.a[i * 3 + k]
    )
  }
  return out
}

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

export default function BloodFlow({ beatRef, stenRef, heartRate = 72, stop = 'heart', visible = true }) {
  const [paths, setPaths] = useState([])
  const meshes = useRef([])
  const sizeRef = useRef(SIZE[stop] ?? 1)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  // stretched along Y, then turned to face along the vessel, so each cell reads as a streak
  const geo = useMemo(() => new THREE.SphereGeometry(1, 10, 8).scale(1, 2.2, 1), [])
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ffffff', // white base: the colour comes from each instance
        toneMapped: false,
        transparent: true, // drawn after the arteries, so it shows inside them
        depthWrite: false,
        // the heart muscle must not swallow cells that run close to its surface
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -3000,
      }),
    []
  )
  const tmp = useMemo(
    () => ({
      p0: new THREE.Vector3(),
      p1: new THREE.Vector3(),
      tan: new THREE.Vector3(),
      reduced: new THREE.Color(),
      upstream: new THREE.Color(),
      col: new THREE.Color(),
    }),
    []
  )

  useEffect(() => {
    let alive = true
    fetch(FLOW_URL)
      .then((r) => r.json())
      .then((raw) => alive && setPaths(normalise(raw)))
      .catch((e) => console.warn('flow_paths.json failed to load', e))
    return () => {
      alive = false
    }
  }, [])

  useFrame((_, dt) => {
    if (!visible || !paths.length) return
    dt = Math.min(dt, 0.05)
    const { beat, atrial } = beatRef.current
    const s = stenRef.current.value
    const occlusion = stenRef.current.occlusion ?? 0 // artery closing: nothing gets past
    const arrest = stenRef.current.arrest ?? 0 // heart stopped: everything stands still
    const rate = heartRate / 72
    sizeRef.current = THREE.MathUtils.damp(sizeRef.current, SIZE[stop] ?? 1, 4, dt)
    const size = sizeRef.current

    // share of cells that get past the narrowing; matches the % shown on the page
    const pass = (distalFlowPct(s) / 100) * (1 - occlusion)
    const channel = crossSection(s).rChannel // channel radius left at the narrowing (1 = open)
    const starved = Math.max(s, occlusion)
    tmp.reduced.copy(NORMAL).lerp(PURPLE, Math.min(1, starved * 2.2)).lerp(NEARLY_BLACK, Math.max(0, starved - 0.6))
    // all blood darkens to blue as the heart stops
    tmp.upstream.copy(NORMAL).lerp(ARREST_BLUE, arrest)
    tmp.reduced.lerp(ARREST_BLUE, arrest * 0.5)
    // blood surges a little with each beat
    const surge = (0.75 + 0.5 * beat) * (1 - arrest)

    paths.forEach((p, pi) => {
      const mesh = meshes.current[pi]
      if (!mesh) return
      const sIdx = p.sIdx

      p.parts.forEach((pt, i) => {
        let speed = 1
        let scale = 1
        let squeeze = 1
        let after = 0 // 0 before the narrowing, 1 fully past it

        if (sIdx !== null && s > 0.01) {
          const d = pt.f - sIdx // signed distance to the narrowing, in points
          const held = pt.gate > pass

          if (held && d < 0) {
            // held-back cells slow down and bunch up in front of the plaque, then fade
            const q = smooth((d + QUEUE) / QUEUE) // 0 at the start of the queue, 1 at the plaque
            speed = 1 - 0.85 * q
            scale = 1 - 0.7 * q * q
          } else if (Math.abs(d) <= THROAT) {
            // the cells that get through squeeze into the narrow channel and speed up
            const t = 1 - Math.abs(d) / THROAT
            squeeze = 1 - (1 - channel) * t
            speed = 1 + 1.4 * s * t
          }

          if (d > 0) {
            after = smooth(d / FADE_IN)
            speed *= 1 - 0.6 * s * after // slower downstream
          }

          // a held cell that reaches the plaque is recycled to the start of the artery
          if (held && d >= -0.5) {
            pt.f = 0
            pt.gate = Math.random()
            pt.off.randomDirection().multiplyScalar(Math.sqrt(Math.random()))
            return
          }
        }

        pt.f += dt * SPEED * rate * speed * surge
        if (pt.f >= p.n - 1) {
          pt.f -= p.n - 1
          pt.gate = Math.random()
          pt.off.randomDirection().multiplyScalar(Math.sqrt(Math.random()))
        }

        const i0 = Math.floor(pt.f)
        const i1 = Math.min(i0 + 1, p.n - 1)
        const t = pt.f - i0
        pointAt(p, i0, beat, atrial, tmp.p0)
        pointAt(p, i1, beat, atrial, tmp.p1)
        tmp.tan.subVectors(tmp.p1, tmp.p0)
        const len = tmp.tan.length()
        if (len > 1e-9) tmp.tan.divideScalar(len)
        else tmp.tan.copy(UP)

        const r = p.rad[i0] + (p.rad[i1] - p.rad[i0]) * t
        const spread = r * 0.45 * squeeze
        dummy.position.lerpVectors(tmp.p0, tmp.p1, t)
        dummy.position.x += pt.off.x * spread
        dummy.position.y += pt.off.y * spread
        dummy.position.z += pt.off.z * spread
        dummy.quaternion.setFromUnitVectors(UP, tmp.tan)
        dummy.scale.setScalar(r * 0.32 * size * scale * Math.max(0.55, squeeze))
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)

        // dark red before the narrowing, shifting to purple past it
        tmp.col.copy(tmp.upstream).lerp(tmp.reduced, after).multiplyScalar(pt.shade)
        mesh.setColorAt(i, tmp.col)
      })
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    })
  })

  return (
    <group visible={visible}>
      {paths.map((p, i) => (
        <instancedMesh
          key={p.name}
          ref={(m) => (meshes.current[i] = m)}
          args={[geo, mat, p.parts.length]}
          frustumCulled={false}
          renderOrder={6}
        />
      ))}
    </group>
  )
}
