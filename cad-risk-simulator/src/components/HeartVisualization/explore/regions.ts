import * as THREE from 'three'

// Places the camera can zoom to. Positions are metres in the body model (feet at y = 0).
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export const REGIONS = {
  head: { label: 'Head and neck', target: v(0, 1.54, 0), dist: 0.75, text: 'The carotid arteries in the neck carry blood to the brain. Plaque here can cause a stroke.' },
  chest: { label: 'Chest', target: v(0, 1.25, 0), dist: 0.95, text: 'The aorta leaves the heart here and gives off the coronary arteries.' },
  abdomen: { label: 'Abdomen', target: v(0, 1.0, 0), dist: 0.9, text: 'The aorta runs down the abdomen, supplies the kidneys and gut, then splits in two for the legs.' },
  legs: { label: 'Legs', target: v(0, 0.47, -0.01), dist: 1.75, text: 'One main artery supplies each leg. Plaque often forms in the thigh, where the artery passes through a tight muscle canal.' },
}
export type Region = keyof typeof REGIONS
export const isBodyView = (stop: string) => stop === 'full' || stop === 'cardio' || stop in REGIONS

export interface BodyPart {
  name: string
  artery: string
  leg?: boolean
}

/** the part of the body at a clicked point, in plain words */
export function partAt(p: THREE.Vector3): BodyPart {
  // the model faces the camera, so its left side is on the right of the screen
  const side = Math.abs(p.x) < 0.02 ? '' : p.x > 0 ? 'Left ' : 'Right '
  const cap = (s: string) => (side ? side + s : s[0].toUpperCase() + s.slice(1))
  if (p.y > 1.5) return { name: 'Head', artery: 'carotid and brain arteries' }
  if (p.y > 1.4 && Math.abs(p.x) < 0.09) return { name: 'Neck', artery: 'carotid arteries' }
  if (Math.abs(p.x) > 0.17 && p.y > 0.68) {
    if (p.y > 1.27) return { name: cap('shoulder'), artery: 'axillary artery' }
    if (p.y > 1.1) return { name: cap('upper arm'), artery: 'brachial artery' }
    if (p.y > 0.88) return { name: cap('forearm'), artery: 'radial and ulnar arteries' }
    return { name: cap('hand'), artery: 'arteries of the hand' }
  }
  if (p.y > 1.13) return { name: 'Chest', artery: 'heart and aorta' }
  if (p.y > 0.93) return { name: 'Abdomen', artery: 'abdominal aorta' }
  if (p.y > 0.83) return { name: 'Pelvis', artery: 'iliac arteries' }
  if (p.y > 0.52) return { name: cap('thigh'), artery: 'femoral artery', leg: true }
  if (p.y > 0.42) return { name: cap('knee'), artery: 'popliteal artery', leg: true }
  if (p.y > 0.1) return { name: cap('lower leg'), artery: 'tibial arteries', leg: true }
  return { name: cap('foot'), artery: 'arteries of the foot', leg: true }
}

// the usual place for leg plaque: the femoral artery just above the knee
export const LEG_SITE_Y = 0.61
export const LEG_PLAQUE = { name: 'Left thigh', artery: 'femoral artery, where the plaque sits', leg: true, dist: 0.2, point: v(0.052, LEG_SITE_Y, 0.016) }
