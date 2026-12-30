import * as THREE from 'three'

// All surface detail is generated here, so no image files or downloads are needed.

const hash = (x, y, k) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453
  return h - Math.floor(h)
}

/** repeating cell pattern: returns distance to the cell centre (f1) and to the border, plus a cell id */
function cells(u, v, n, m) {
  const x = u * n
  const y = v * m
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  let f1 = 9
  let f2 = 9
  let id = 0
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      const cx = xi + a
      const cy = yi + b
      const wx = ((cx % n) + n) % n
      const wy = ((cy % m) + m) % m
      const dx = cx + 0.15 + 0.7 * hash(wx, wy, 1) - x
      const dy = cy + 0.15 + 0.7 * hash(wx, wy, 2) - y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d < f1) {
        f2 = f1
        f1 = d
        id = hash(wx, wy, 3)
      } else if (d < f2) f2 = d
    }
  }
  return [f1, f2 - f1, id]
}

const wave = (u, v) => {
  const t = Math.PI * 2
  return (
    0.5 * Math.sin(t * (3 * u + 2 * v)) + 0.3 * Math.sin(t * (7 * u - 4 * v) + 1) + 0.2 * Math.sin(t * (13 * u + 11 * v) + 2)
  )
}

function build(size, fn, strength) {
  const h = new Float32Array(size * size)
  const colour = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const [height, shade] = fn(i / size, j / size)
      const p = j * size + i
      h[p] = height
      const c = Math.max(0, Math.min(255, shade * 255))
      colour[p * 4] = colour[p * 4 + 1] = colour[p * 4 + 2] = c
      colour[p * 4 + 3] = 255
    }
  }
  const normal = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const l = h[j * size + ((i + size - 1) % size)]
      const r = h[j * size + ((i + 1) % size)]
      const d = h[((j + size - 1) % size) * size + i]
      const u = h[((j + 1) % size) * size + i]
      const nx = (l - r) * strength
      const ny = (d - u) * strength
      const k = 1 / Math.hypot(nx, ny, 1)
      const p = (j * size + i) * 4
      normal[p] = (nx * k * 0.5 + 0.5) * 255
      normal[p + 1] = (ny * k * 0.5 + 0.5) * 255
      normal[p + 2] = (k * 0.5 + 0.5) * 255
      normal[p + 3] = 255
    }
  }
  const make = (data, srgb) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 8
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.needsUpdate = true
    return t
  }
  return { map: make(colour, true), normalMap: make(normal, false) }
}

export function makeTextures() {
  return {
    // flat paving-stone cells of the inner lining, stretched along the flow by the UVs
    lining: build(
      512,
      (u, v) => {
        const [f1, edge, id] = cells(u, v, 9, 14)
        const ridge = Math.min(1, edge * 3.2)
        return [ridge * 0.7 + (1 - f1) * 0.5 + 0.06 * wave(u, v), 0.8 + 0.13 * ridge + 0.07 * id]
      },
      9,
    ),
    // fatty, lumpy plaque
    fat: build(
      512,
      (u, v) => {
        const [f1, edge, id] = cells(u, v, 13, 13)
        const dome = Math.sqrt(Math.max(0, 1 - f1 * f1 * 1.3))
        return [dome * 1.3 + Math.min(0.4, edge), 0.7 + 0.22 * dome + 0.08 * id]
      },
      9,
    ),
    // muscle fibres of the wall
    muscle: build(
      512,
      (u, v) => {
        const [, edge, id] = cells(u, v, 5, 26)
        const fibre = Math.min(1, edge * 2.6)
        return [fibre * 0.8 + 0.12 * wave(u, v), 0.7 + 0.2 * fibre + 0.1 * id]
      },
      8,
    ),
    // loose outer coat
    coat: build(
      512,
      (u, v) => {
        const [f1, edge] = cells(u, v, 6, 20)
        return [Math.min(1, edge * 2) * 0.35 + 0.35 * wave(u, v) + f1 * 0.2, 0.86 + 0.1 * wave(u, v)]
      },
      5,
    ),
  }
}
