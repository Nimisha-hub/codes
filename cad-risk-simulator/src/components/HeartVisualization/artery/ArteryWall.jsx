import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { makeTextures } from './arteryTextures'
import {
  BACK_ARC, CUT, HALF_LEN, R, R_CORE, R_MEDIA, R_OUTER, TEAR_X, TH_BOT, TH_TOP,
  along, around, capThickness, channelRadius, place,
} from './arteryShape'

// grid surface with nu x nv quads; positions are filled in later
function grid(nu, nv, uv, flip = false) {
  const g = new THREE.BufferGeometry()
  const count = (nu + 1) * (nv + 1)
  const uvs = new Float32Array(count * 2)
  const index = []
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const k = j * (nu + 1) + i
      const [a, b] = uv(i / nu, j / nv)
      uvs[k * 2] = a
      uvs[k * 2 + 1] = b
      if (i < nu && j < nv) {
        const p = k
        const q = k + 1
        const r = k + nu + 1
        const s = r + 1
        if (flip) index.push(p, r, q, q, r, s)
        else index.push(p, q, r, q, s, r)
      }
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  g.setIndex(index)
  g.userData = { nu, nv }
  return g
}

function fill(g, fn) {
  const { nu, nv } = g.userData
  const pos = g.attributes.position.array
  const col = g.attributes.color.array
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) fn(i / nu, j / nv, pos, col, (j * (nu + 1) + i) * 3)
  }
  g.attributes.position.needsUpdate = true
  g.attributes.color.needsUpdate = true
  g.computeVertexNormals()
}

const setCol = (col, k, r, g, b) => {
  col[k] = r
  col[k + 1] = g
  col[k + 2] = b
}

const NX = 200

export default function ArteryWall({ state }) {
  const tex = useMemo(() => makeTextures(), [])
  const drawn = useRef({ A: -1, tear: -1 })

  const mats = useMemo(() => {
    const m = (t, repeat, opts) => {
      const map = t.map.clone()
      const normalMap = t.normalMap.clone()
      map.repeat.set(...repeat)
      normalMap.repeat.set(...repeat)
      return new THREE.MeshPhysicalMaterial({
        map, normalMap, vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 0.4, ...opts,
      })
    }
    return {
      lining: m(tex.lining, [3, 1.6], { color: '#ee9a8c', roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.35, normalScale: new THREE.Vector2(0.55, 0.55) }),
      cap: m(tex.lining, [6, 0.3], { color: '#ecb09f', roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.35, normalScale: new THREE.Vector2(0.4, 0.4) }),
      fat: m(tex.fat, [4, 0.6], { color: '#e3a93a', roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.28, normalScale: new THREE.Vector2(1.1, 1.1) }),
      media: m(tex.muscle, [5, 0.35], { color: '#a8423f', roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4, normalScale: new THREE.Vector2(0.9, 0.9) }),
      coat: m(tex.coat, [5, 0.25], { color: '#cf8172', roughness: 0.6, normalScale: new THREE.Vector2(0.8, 0.8) }),
      outside: m(tex.coat, [4, 3], { color: '#b9524a', roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.4, normalScale: new THREE.Vector2(0.7, 0.7) }),
    }
  }, [tex])

  const geo = useMemo(() => {
    const xOf = (u) => (u * 2 - 1) * CUT
    const thOf = (v) => TH_TOP + v * BACK_ARC
    const len = (u) => [u, 0]
    const g = {
      inner: grid(NX, 72, (u, v) => [u, v]),
      outer: grid(80, 60, (u, v) => [u, v], true),
      strips: [],
      tubes: [],
      faces: [],
    }
    fill(g.outer, (u, v, p, c, k) => {
      place(xOf(u), thOf(v), R_OUTER, p, k)
      setCol(c, k, 1, 1, 1)
    })

    // the two long cut faces, layer by layer (lining/cap, plaque, muscle, outer coat)
    for (const [theta, flip] of [[TH_TOP, true], [TH_BOT, false]]) {
      const cap = grid(NX, 2, (u, v) => [len(u)[0], v], flip)
      const core = grid(NX, 10, (u, v) => [len(u)[0], v], flip)
      const media = grid(NX, 4, (u, v) => [len(u)[0], v], flip)
      const coat = grid(NX, 2, (u, v) => [len(u)[0], v], flip)
      fill(media, (u, v, p, c, k) => {
        place(xOf(u), theta, R_CORE + v * (R_MEDIA - R_CORE), p, k)
        setCol(c, k, 1, 1, 1)
      })
      fill(coat, (u, v, p, c, k) => {
        place(xOf(u), theta, R_MEDIA + v * (R_OUTER - R_MEDIA), p, k)
        setCol(c, k, 1, 1, 1)
      })
      g.strips.push({ theta, cap, core, media, coat })
    }

    // whole (uncut) vessel at both ends, and the ring-shaped faces where the cut starts
    for (const side of [-1, 1]) {
      const xT = (u) => side * (CUT + u * (HALF_LEN - CUT))
      const tube = (r, flip) => {
        const t = grid(30, 72, (u, v) => [u * 0.6, v * 1.4], flip)
        fill(t, (u, v, p, c, k) => {
          place(xT(u), v * Math.PI * 2, r, p, k)
          const dark = 1 - 0.55 * u // the inside gets darker with depth
          setCol(c, k, dark, dark, dark)
        })
        return t
      }
      g.tubes.push({ inner: tube(R, side < 0), outer: tube(R_OUTER, side > 0) })
      const ring = (r0, r1) => {
        const f = grid(48, 3, (u, v) => [u * 0.5, v], side > 0)
        fill(f, (u, v, p, c, k) => {
          place(side * CUT, TH_BOT + u * (TH_TOP - TH_BOT), r0 + v * (r1 - r0), p, k)
          setCol(c, k, 1, 1, 1)
        })
        return f
      }
      g.faces.push({ lining: ring(R, R_CORE), media: ring(R_CORE, R_MEDIA), coat: ring(R_MEDIA, R_OUTER) })
    }
    return g
  }, [])

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => {
        m.map.dispose()
        m.normalMap.dispose()
        m.dispose()
      })
      Object.values(tex).forEach((t) => {
        t.map.dispose()
        t.normalMap.dispose()
      })
    },
    [mats, tex],
  )

  const colours = useMemo(
    () => ({
      liningA: new THREE.Color('#e59483'), liningB: new THREE.Color('#bd7f82'),
      outA: new THREE.Color('#b9524a'), outB: new THREE.Color('#95505a'),
      dead: new THREE.Color('#46528c'),
    }),
    [],
  )

  useFrame(() => {
    const { A, tear, arrest, tired } = state.current

    // healthy pink -> dull mauve as blood supply falls -> blue when the heart stops
    mats.lining.color.copy(colours.liningA).lerp(colours.liningB, tired).lerp(colours.dead, 0.6 * arrest)
    mats.outside.color.copy(colours.outA).lerp(colours.outB, tired).lerp(colours.dead, 0.5 * arrest)

    const last = drawn.current
    if (Math.abs(last.A - A) < 0.0015 && Math.abs(last.tear - tear) < 0.004) return
    last.A = A
    last.tear = tear

    fill(geo.inner, (u, v, p, c, k) => {
      const x = (u * 2 - 1) * CUT
      const th = TH_TOP + v * BACK_ARC
      place(x, th, channelRadius(x, th, A, tear), p, k)
      // yellow fat shows through the lining where the plaque is thick
      const fat = Math.min(1, A * along(x) * around(th) * 1.5)
      const near = tear * Math.exp(-(((x - TEAR_X) / 0.3) ** 2)) * Math.exp(-((((1 - v) * BACK_ARC) / 0.5) ** 2))
      setCol(c, k, 1 + 0.06 * fat - 0.45 * near, 1 + 0.2 * fat - 0.75 * near, 1 - 0.22 * fat - 0.6 * near)
    })
    for (const s of geo.strips) {
      const t = s.theta === TH_BOT ? tear : 0
      fill(s.cap, (u, v, p, c, k) => {
        const x = (u * 2 - 1) * CUT
        const r = channelRadius(x, s.theta, A, t)
        place(x, s.theta, Math.min(R_CORE, r + v * capThickness(x, s.theta, A, t)), p, k)
        setCol(c, k, 1, 1, 1)
      })
      fill(s.core, (u, v, p, c, k) => {
        const x = (u * 2 - 1) * CUT
        const r = Math.min(R_CORE, channelRadius(x, s.theta, A, t) + capThickness(x, s.theta, A, t))
        place(x, s.theta, r + v * (R_CORE - r), p, k)
        // bleeding into the plaque around the tear
        const near = t * Math.exp(-(((x - TEAR_X) / 0.34) ** 2)) * (1 - v)
        setCol(c, k, 1 - 0.4 * near, 1 - 0.85 * near, 1 - 0.8 * near)
      })
    }
  })

  return (
    <group>
      <mesh geometry={geo.inner} material={mats.lining} receiveShadow />
      <mesh geometry={geo.outer} material={mats.outside} />
      {geo.strips.map((s, i) => (
        <group key={i}>
          <mesh geometry={s.cap} material={mats.cap} receiveShadow />
          <mesh geometry={s.core} material={mats.fat} receiveShadow />
          <mesh geometry={s.media} material={mats.media} receiveShadow />
          <mesh geometry={s.coat} material={mats.coat} receiveShadow />
        </group>
      ))}
      {geo.tubes.map((t, i) => (
        <group key={i}>
          <mesh geometry={t.inner} material={mats.lining} receiveShadow />
          <mesh geometry={t.outer} material={mats.outside} />
        </group>
      ))}
      {geo.faces.map((f, i) => (
        <group key={i}>
          <mesh geometry={f.lining} material={mats.cap} />
          <mesh geometry={f.media} material={mats.media} />
          <mesh geometry={f.coat} material={mats.coat} />
        </group>
      ))}
    </group>
  )
}
