import * as THREE from 'three'

// A soft glow ring drawn at the narrowing so it can be found from the wider views.
// It is a camera-facing sprite: the size is in metres and set per camera stop.

const SIZE = { full: 0, cardio: 0.05, heart: 0.03, narrowing: 0.009 }

const YELLOW = new THREE.Color('#ffc93c')
const ORANGE = new THREE.Color('#ff7a1a')
const RED = new THREE.Color('#e02c3c')

function glowTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const c = size / 2

  // soft fill
  const fill = ctx.createRadialGradient(c, c, 0, c, c, c)
  fill.addColorStop(0, 'rgba(255,255,255,0.55)')
  fill.addColorStop(0.45, 'rgba(255,255,255,0.22)')
  fill.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, size, size)

  // ring
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'
  ctx.lineWidth = size * 0.07
  ctx.beginPath()
  ctx.arc(c, c, size * 0.36, 0, Math.PI * 2)
  ctx.stroke()

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function createNarrowingMarker() {
  const material = new THREE.SpriteMaterial({
    map: glowTexture(),
    color: YELLOW.clone(),
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })
  const sprite = new THREE.Sprite(material)
  sprite.renderOrder = 10
  sprite.visible = false
  sprite.userData.op = 0
  sprite.userData.size = 0
  return sprite
}

// stenosis 0..1, beat 0..1 from the heartbeat
export function updateNarrowingMarker(sprite, { stenosis, beat, stop, visible, dt }) {
  const show = visible && stenosis > 0.03 && (SIZE[stop] ?? 0) > 0
  const targetOp = show ? 0.45 + 0.4 * stenosis : 0
  sprite.userData.op = THREE.MathUtils.damp(sprite.userData.op, targetOp, 5, dt)

  const targetSize = (SIZE[stop] ?? 0) * (0.55 + 0.6 * stenosis)
  sprite.userData.size = THREE.MathUtils.damp(sprite.userData.size, targetSize, 4, dt)

  const pulse = 1 + 0.12 * beat
  sprite.scale.setScalar(Math.max(1e-5, sprite.userData.size * pulse))

  // yellow at early plaque -> orange -> red when the artery is nearly closed
  const color = sprite.material.color
  if (stenosis < 0.5) color.copy(YELLOW).lerp(ORANGE, stenosis / 0.5)
  else color.copy(ORANGE).lerp(RED, (stenosis - 0.5) / 0.5)

  sprite.material.opacity = sprite.userData.op
  sprite.visible = sprite.userData.op > 0.01
}
