import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { addTissue } from '../lib/tissue'
import { THIGH, plaqueShape } from '../lib/bloodStream'

// Example plaque in the thigh artery: a yellow layer of fat, cut open at the front so the
// narrowed stream of blood is visible behind it. uniforms.uPinch narrows the artery itself.
const NU = 84
const ARC = 26 // steps around
const CUT = 1.25 // half-angle of the opening toward the viewer, in radians
const ROWS = (ARC + 1) * 2

export default function LegPlaque({ visible, uniforms }) {
  const mesh = useRef()
  const last = useRef(-1)
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NU + 1) * ROWS * 3), 3))
    const index = []
    for (let i = 0; i < NU; i++) {
      for (let j = 0; j < ROWS; j++) {
        const k = (j + 1) % ROWS // closed outline: outer arc, cut face, inner arc, cut face
        const a = i * ROWS + j
        const b = i * ROWS + k
        index.push(a, b, a + ROWS, b, b + ROWS, a + ROWS)
      }
    }
    g.setIndex(index)
    return g
  }, [])
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: '#e9b03c', side: THREE.DoubleSide })
    addTissue(m, { scale: 900, bump: 0.12, fibre: 0, roughness: 0.4 })
    return m
  }, [])

  useFrame(() => {
    const A = uniforms.uPinch.value
    if (!mesh.current) return
    mesh.current.visible = visible && A > 0.05
    if (!mesh.current.visible || Math.abs(last.current - A) < 0.002) return
    last.current = A
    const p = geo.attributes.position
    for (let i = 0; i <= NU; i++) {
      const f = (i / NU) * (THIGH.length - 1.001)
      const n = Math.floor(f)
      const t = f - n
      const c = THIGH[n].map((v, k) => v + (THIGH[n + 1][k] - v) * t)
      const thick = A * plaqueShape(c[1])
      for (let j = 0; j < ROWS; j++) {
        const outer = j <= ARC
        const u = outer ? j / ARC : 1 - (j - ARC - 1) / ARC
        const th = CUT + u * (2 * Math.PI - 2 * CUT)
        const lump = 0.05 * Math.sin(c[1] * 1500 + th * 3) + 0.04 * Math.sin(c[1] * 900 - th * 5)
        const r = c[3] * (outer ? 1 + 0.16 * Math.min(1, thick * 3) : Math.min(1, 1 - thick * (1 + lump) + 0.02))
        p.setXYZ(i * ROWS + j, c[0] + r * Math.sin(th), c[1], c[2] + r * Math.cos(th))
      }
    }
    p.needsUpdate = true
    geo.computeVertexNormals()
  })
  return <mesh ref={mesh} geometry={geo} material={mat} frustumCulled={false} visible={false} renderOrder={3} />
}
