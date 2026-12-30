
import { use, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, Html } from '@react-three/drei'
import * as THREE from 'three'
import { crossSection } from './lib/risk'
import { addTissue } from './lib/tissue'
import { addGlassSkin, addLiquid, STREAM, addStream, loadStream, setDistances } from './lib/bloodStream'
import BloodFlow from './BloodFlow'
import LegPlaque from './explore/LegPlaque'
import { LEG_SITE_Y, REGIONS } from './explore/regions'
import { createNarrowingMarker, updateNarrowingMarker } from './narrowingMarker'

const BASE = '/models/arohan/'
const BODY_URL = BASE + 'arohan_body.glb'
const VESSELS_URL = BASE + 'arohan_vessels.glb'
const ORGANS_URL = BASE + 'arohan_organs.glb'
// Draco decoder served from /public/draco, so the models load without the gstatic CDN
const DRACO = '/draco/'

export const STOPS = ['full', 'cardio', 'heart', 'narrowing']

const CHAMBERS = ['heart_LA', 'heart_LV', 'heart_RA', 'heart_RV']

const GREAT = {
  aorta: '#b5262d',
  pulmonary_trunk: '#3d5fc0',
  vena_cava: '#34529f',
  pulmonary_veins: '#b5262d',
}

const VESSEL_COLORS = {
  body_arteries: '#e8935a',
  body_veins: '#a99be0',
  lung_arteries: '#a99be0',
  lung_veins: '#e8935a',
}

const ORGAN_COLORS = [
  ['lung', '#f4b8b8'],
  ['airways', '#cfe8f7'],
  ['brain', '#f3c6d3'],
  ['liver', '#b5735f'],
  ['gallbladder', '#8fbf7a'],
  ['stomach', '#f2b8a2'],
  ['oesophagus', '#e9a5a5'],
  ['pancreas', '#f1d08a'],
  ['spleen', '#a8667a'],
  ['small_intestine', '#f5c9b0'],
  ['large_intestine', '#e8b59a'],
  ['kidney', '#c97a6d'],
  ['bladder', '#f0d58c'],
]

const STYLE = {
  full: {
    skin: 0.22,
    vessels: 0.95,
    organs: 0.85,
    lungs: 0.3,
    coronary: 1,
    flow: false,
    glow: 0.4,
  },
  cardio: {
    skin: 0.05,
    vessels: 1,
    organs: 0.07,
    lungs: 0.05,
    coronary: 1,
    flow: true,
    glow: 0.2,
  },
  heart: {
    skin: 0,
    vessels: 0,
    organs: 0,
    lungs: 0,
    coronary: 0.62,
    flow: true,
    glow: 0.1,
  },
  narrowing: {
    skin: 0,
    vessels: 0,
    organs: 0,
    lungs: 0,
    // see-through so the plaque and the flow inside the LAD show
    coronary: 0.35,
    flow: true,
    glow: 0.1,
  },
}

// Zoomed body regions (explore/regions.js)
STYLE.head = { ...STYLE.cardio, skin: 0.12, organs: 0.12 }
STYLE.chest = { ...STYLE.cardio, lungs: 0.12 }
STYLE.abdomen = { ...STYLE.cardio, organs: 0.22 }
STYLE.legs = { ...STYLE.cardio, skin: 0.2, vessels: 1, veins: 0.42 }
STYLE.legInside = STYLE.legs
STYLE.wall = STYLE.narrowing

// Heart parts. arohan_vessels.glb and arohan_organs.glb were exported with a copy
// of the heart in them; those copies are hidden so only the animated heart in
// arohan_body.glb shows (otherwise they z-fight with it and never narrow).
const HEART_PARTS = [
  ...CHAMBERS,
  'LMCA', 'LAD', 'LCx', 'RCA',
  'plaque', 'ischemic_zone',
  ...Object.keys(GREAT),
].map((name) => name.toLowerCase())

function isHeartPart(name) {
  const n = name.toLowerCase()
  return HEART_PARTS.some(
    (part) => n === part || n.startsWith(part + '.') || n.startsWith(part + '_'),
  )
}

function hideHeartCopies(root) {
  root.traverse((item) => {
    if (item.isMesh && isHeartPart(item.name)) {
      item.visible = false
      item.userData.heartCopy = true
    }
  })
}

const smooth = (x) => x * x * (3 - 2 * x)

function bump(p, a, peak, b) {
  if (p <= a || p >= b) return 0

  return p < peak
    ? smooth((p - a) / (peak - a))
    : 1 - smooth((p - peak) / (b - peak))
}

function meshesOf(obj) {
  const result = []

  obj?.traverse((item) => {
    if (item.isMesh) result.push(item)
  })

  return result
}

// Finds an object even when Blender adds suffixes such as .001 or .002.
function findObject(root, name) {
  const exact = root.getObjectByName(name)

  if (exact) return exact

  const normalized = name.toLowerCase()

  let match = null

  root.traverse((item) => {
    if (match) return

    const itemName = item.name.toLowerCase()

    if (
      itemName === normalized ||
      itemName.startsWith(normalized + '.') ||
      itemName.startsWith(normalized + '_')
    ) {
      match = item
    }
  })

  return match
}

function prep(root) {
  root.traverse((item) => {
    if (!item.isMesh || item.userData.prepped) return

    item.userData.prepped = true

    const prepareMaterial = (material) => {
      const cloned = material.clone()
      cloned.transparent = true
      return cloned
    }

    item.material = Array.isArray(item.material)
      ? item.material.map(prepareMaterial)
      : prepareMaterial(item.material)

    item.frustumCulled = false
  })
}

const ISCHEMIC = new THREE.Color('#8e2f6e') // purple, as in the heart-attack reference videos
const INFARCT = new THREE.Color('#3a2a30')
const CYAN_CHAMBER = new THREE.Color('#5d6aa8')
const CYAN_ARTERY = new THREE.Color('#3f57c9')

// Lerp each material from the colour it started with toward `color` by t (0 = original)
function tintToward(meshes, color, t) {
  forEachMaterial(meshes, (material) => {
    if (!material.color) return
    material.userData.baseColor ??= material.color.clone()
    material.color.copy(material.userData.baseColor).lerp(color, t)
  })
}

function forEachMaterial(meshes, callback) {
  meshes.forEach((mesh) => {
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material]

    materials.forEach(callback)
  })
}

function fade(meshes, target, dt) {
  for (const mesh of meshes) {
    const current = mesh.userData.op ?? target
    const value = THREE.MathUtils.damp(current, target, 6, dt)

    mesh.userData.op = value

    forEachMaterial([mesh], (material) => {
      material.opacity = value
      material.depthWrite = value > 0.6
    })

    mesh.visible = value > 0.01
  }
}

function setColor(meshes, color) {
  forEachMaterial(meshes, (material) => {
    if (material.color) material.color.set(color)
  })
}

function setEmissive(meshes, color, intensity = 0.5) {
  forEachMaterial(meshes, (material) => {
    if (material.emissive) {
      material.emissive.set(color)
      material.emissiveIntensity = intensity
    }
  })
}

function getCenterAndSize(objects, fallbackObject) {
  const bounds = new THREE.Box3()

  objects.forEach((object) => {
    bounds.expandByObject(object)
  })

  if (bounds.isEmpty()) {
    bounds.setFromObject(fallbackObject)
  }

  return {
    center: bounds.getCenter(new THREE.Vector3()),
    size: bounds.getSize(new THREE.Vector3()),
  }
}

export default function HeartModel({
  heartRate = 72,
  levelConfig = {},
  stop = 'full',
  miConfirmed = false,
  sync,
  onReady,
  leg,
}) {
  const body = useGLTF(BODY_URL, DRACO).scene
  const vessels = useGLTF(VESSELS_URL, DRACO).scene
  const organs = useGLTF(ORGANS_URL, DRACO).scene
  const streamFile = use(loadStream())

  const beatRef = useRef({ beat: 0, atrial: 0 })
  const stenRef = useRef({ value: 0, occlusion: 0, arrest: 0 })
  // smoothed values so stage changes ease in instead of jumping
  const live = useRef({ rate: heartRate, occlusion: 0, infarct: 0, arrest: 0, st: 0, t: 1, amp: 1 })
  const tagRef = useRef(null)

  const rig = useMemo(() => {
    prep(body)
    prep(vessels)
    prep(organs)

    hideHeartCopies(vessels)
    hideHeartCopies(organs)

    body.updateMatrixWorld(true)
    vessels.updateMatrixWorld(true)
    organs.updateMatrixWorld(true)

    const get = (name) => {
      const object = findObject(body, name)

      if (!object) {
        console.warn(`[CardioVision] "${name}" not found in body model`)
      }

      return meshesOf(object)
    }

    // BODY
    const skin = get('skin')

    setColor(skin, '#f1c4b5')
    forEachMaterial(skin, addGlassSkin)

    forEachMaterial(skin, (material) => {
      material.roughness = 0.75
    })

    skin.forEach((mesh) => {
      mesh.renderOrder = 3
    })

    // HEART CHAMBERS
    const chambers = CHAMBERS.flatMap(get)

    setColor(chambers, '#a83a34')
    setEmissive(chambers, '#7a1015', 0.2)
    forEachMaterial(chambers, (material) => addTissue(material, { scale: 95, fibre: 1, fat: 0.42, roughness: 0.36 }))

    // CORONARY ARTERIES
    const coronaryMeshes = ['LMCA', 'LAD', 'LCx', 'RCA'].flatMap(get)

    setColor(coronaryMeshes, '#ffc83d')
    setEmissive(coronaryMeshes, '#ffb300', 0.9)

    forEachMaterial(coronaryMeshes, (material) => {
      material.depthWrite = false
    })

    coronaryMeshes.forEach((mesh) => {
      mesh.renderOrder = 4
    })

    // MAJOR BLOOD VESSELS
    Object.entries(GREAT).forEach(([name, color]) => {
      setColor(get(name), color)
    })
    const great = Object.keys(GREAT).flatMap(get)

    forEachMaterial(great, (material) => addTissue(material, { scale: 110, bump: 0.45, fibre: 0.5, fat: 0.12, roughness: 0.38 }))

    // PLAQUE
    const plaque = get('plaque')

    // Fatty plaque: pale cream so it reads against the gold arteries.
    // It narrows the channel through its 'stenosis' shape key; it is never scaled
    // (its origin is at the body's feet, so scaling moved it off the heart).
    setColor(plaque, '#fff4cf')
    setEmissive(plaque, '#ffb020', 0)

    forEachMaterial(plaque, (material) => {
      material.roughness = 0.55
    })

    plaque.forEach((mesh) => {
      mesh.renderOrder = 5
    })

    // NARROWING CENTRE (stored on the LAD by the Blender script)
    const lad = findObject(body, 'LAD')
    const centreData = lad?.userData?.stenosis_center_gltf
    const stenosisCentre = Array.isArray(centreData)
      ? lad.parent.localToWorld(new THREE.Vector3(...centreData))
      : null

    const marker = createNarrowingMarker()
    if (stenosisCentre) marker.position.copy(stenosisCentre)

    // ISCHEMIC REGION
    const ischemic = get('ischemic_zone')

    ischemic.forEach((mesh) => {
      forEachMaterial([mesh], (material) => {
        material.depthWrite = false
        material.polygonOffset = true
        material.polygonOffsetFactor = -2
      })

      mesh.renderOrder = 2
    })

    // BODY VESSELS
    const vesselMeshes = []

    Object.entries(VESSEL_COLORS).forEach(([name, color]) => {
      const object = findObject(vessels, name)

      if (!object) {
        console.warn(`[CardioVision] "${name}" not found in vessels model`)
      }

      meshesOf(object).forEach((mesh) => {
        setColor([mesh], color)

        forEachMaterial([mesh], (material) => {
          material.side = THREE.DoubleSide
        })

        mesh.renderOrder = 1
        vesselMeshes.push(mesh)
      })
    })

    // BLOOD STREAM in every vessel
    const stream = STREAM
    const streamIn = (meshes, name, options) =>
      meshes.forEach((mesh) => {
        setDistances(mesh, name, streamFile)
        forEachMaterial([mesh], (material) => addStream(material, stream, options))
      })
    const isNamed = (mesh, name) => mesh.name === name || mesh.name.startsWith(name + '.') || mesh.name.startsWith(name + '_')
    // The vessels of the body are filled with liquid blood
    Object.keys(VESSEL_COLORS).forEach((name) =>
      vesselMeshes.filter((mesh) => isNamed(mesh, name)).forEach((mesh) => {
        setDistances(mesh, name, streamFile)
        forEachMaterial([mesh], (material) =>
          addLiquid(material, stream, {
            vein: name === 'body_veins' || name === 'lung_arteries', // purple: low in oxygen
            back: name === 'body_veins' || name === 'lung_veins', // flows back to the heart
            leg: name === 'body_arteries',
          }),
        )
      }),
    )
    const veins = vesselMeshes.filter((mesh) => isNamed(mesh, 'body_veins'))
    const arteries = vesselMeshes.filter((mesh) => !veins.includes(mesh))
    streamIn(get('aorta'), 'aorta', { strength: 0.7 })
    streamIn(get('pulmonary_veins'), 'pulmonary_veins', { vein: true, strength: 0.6 })
    streamIn(get('pulmonary_trunk'), 'pulmonary_trunk', { strength: 0.6 })
    streamIn(get('vena_cava'), 'vena_cava', { vein: true, strength: 0.6 })

    vesselMeshes.forEach((mesh) => forEachMaterial([mesh], (material) => { material.roughness = 0.16 }))

    // ORGANS
    const organMeshes = []
    const lungMeshes = []

    meshesOf(organs).forEach((mesh) => {
      if (mesh.userData.heartCopy) return

      const key = mesh.name.toLowerCase()
      const match = ORGAN_COLORS.find(([name]) => key.includes(name))

      if (match) {
        setColor([mesh], match[1])
      }

      forEachMaterial([mesh], (material) => addTissue(material, { scale: 60, bump: 0.5, fibre: 0.4, roughness: 0.55 }))

      mesh.renderOrder = key.includes('lung') ? 2 : 1

      if (key.includes('lung')) {
        lungMeshes.push(mesh)
      } else {
        organMeshes.push(mesh)
      }
    })

    // MORPH TARGETS
    const morphs = []

    body.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.morphTargetDictionary) return

      const dictionary = mesh.morphTargetDictionary

      morphs.push({
        mesh,
        beat: dictionary.beat,
        atrial: dictionary.atrial_beat,
        stenosis: dictionary.stenosis,
      })
    })

    console.info(
      '[CardioVision] Morph targets found:',
      morphs.length,
    )

    // PLAQUE LABEL POSITION
    let labelPos = stenosisCentre ? stenosisCentre.clone() : null

    if (!labelPos && plaque.length > 0) {
      const plaqueBounds = new THREE.Box3()

      plaque.forEach((mesh) => {
        plaqueBounds.expandByObject(mesh)
      })

      if (!plaqueBounds.isEmpty()) {
        const worldCenter = plaqueBounds.getCenter(new THREE.Vector3())

        labelPos = body.worldToLocal(worldCenter.clone())
      }
    }

    // CAMERA POSITIONS
    // Calculated from the actual heart and body dimensions.
    // We avoid the extremely close camera coordinates used previously.
    const bodyBounds = new THREE.Box3().setFromObject(body)

    const bodyCenter = bodyBounds.getCenter(new THREE.Vector3())
    const bodySize = bodyBounds.getSize(new THREE.Vector3())

    const heartObjects = [
      ...chambers,
      ...coronaryMeshes,
      ...plaque,
      ...ischemic,
    ]

    const heartBounds = getCenterAndSize(heartObjects, body)

    const heartCenter = heartBounds.center
    const heartSize = heartBounds.size

    const fullDistance = Math.max(
      2.2,
      (bodySize.y / (2 * Math.tan(THREE.MathUtils.degToRad(35 / 2)))) * 1.15,
    )

    const heartDistance = Math.max(
      0.85,
      Math.max(heartSize.x, heartSize.y, heartSize.z) * 2.5,
    )

    const narrowingDistance = Math.max(
      0.65,
      Math.max(heartSize.x, heartSize.y, heartSize.z) * 1.8,
    )

    const computed = {
      full: {
        pos: bodyCenter.clone().add(new THREE.Vector3(0, 0, fullDistance)),
        target: bodyCenter.clone(),
      },

      cardio: {
        pos: heartCenter.clone().add(
          new THREE.Vector3(0, 0.08, heartDistance * 1.8),
        ),
        target: heartCenter.clone(),
      },

      heart: {
        pos: heartCenter.clone().add(
          new THREE.Vector3(0, 0.04, heartDistance),
        ),
        target: heartCenter.clone(),
      },

      narrowing: {
        pos: heartCenter.clone().add(
          new THREE.Vector3(0, 0.02, narrowingDistance),
        ),
        target: labelPos
          ? body.localToWorld(labelPos.clone())
          : heartCenter.clone(),
      },
    }

    // Prefer the camera stops saved in the model (cam_<stop> looking at cam_<stop>_target);
    // fall back to the computed positions if a pair is missing.
    const fromFile = (name) => {
      const cam = body.getObjectByName(`cam_${name}`)
      const target = body.getObjectByName(`cam_${name}_target`)
      if (!cam || !target) return null
      return {
        pos: cam.getWorldPosition(new THREE.Vector3()),
        target: target.getWorldPosition(new THREE.Vector3()),
      }
    }

    const anchors = Object.fromEntries(
      Object.entries(computed).map(([name, a]) => [name, fromFile(name) ?? a]),
    )

    Object.entries(REGIONS).forEach(([name, r]) => {
      anchors[name] = { pos: r.target.clone().add(new THREE.Vector3(0, 0.03, r.dist)), target: r.target.clone() }
    })
    anchors.wall = anchors.narrowing
    const site = new THREE.Vector3(0.055, LEG_SITE_Y, 0.012)
    anchors.legInside = { pos: site.clone().add(new THREE.Vector3(0.02, 0.02, 0.22)), target: site }
    anchors.skin = skin

    return {
      skin,
      stream,
      veins,
      arteries,
      chambers,
      great,
      coronaryMeshes,
      plaque,
      ischemic,
      vesselMeshes,
      organMeshes,
      lungMeshes,
      morphs,
      anchors,
      marker,
      labelPos,
      hasCentre: Boolean(stenosisCentre),
    }
  }, [body, vessels, organs])

  useEffect(() => {
    onReady?.(rig.anchors)
  }, [rig, onReady])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const cfg = STYLE[stop] ?? STYLE.full

    // HEARTBEAT
    const sharedSync = sync?.current

    // Disease state from the page (all optional; 0 = healthy)
    const L = live.current
    const damp = (key, target, k) => {
      L[key] = THREE.MathUtils.damp(L[key], target, k, dt)
      return L[key]
    }
    const occlusion = damp('occlusion', levelConfig?.occlusion ?? 0, 3)
    const infarct = damp('infarct', Math.max(levelConfig?.infarct ?? 0, miConfirmed ? 1 : 0), 2)
    const arrest = damp('arrest', levelConfig?.arrest ?? 0, 2)
    const rate = damp('rate', heartRate * (levelConfig?.hrFactor ?? 1), 1.5)

    if (sharedSync) {
      sharedSync.cycles += (dt * rate) / 60
      sharedSync.phase = sharedSync.cycles % 1
      // ECG shape for EcgStrip: ST shift, T-wave size, overall amplitude
      sharedSync.ecg = {
        st: damp('st', levelConfig?.ecg?.st ?? 0, 2),
        t: damp('t', levelConfig?.ecg?.t ?? 1, 2),
        amp: damp('amp', levelConfig?.ecg?.amp ?? 1, 2),
      }
    }

    const phase = sharedSync?.phase ?? 0

    // the heart settles at rest as it stops
    const atrial = bump(phase, 0, 0.1, 0.25) * (1 - arrest)
    const beat = bump(phase, 0.2, 0.35, 0.6) * (1 - arrest)

    beatRef.current.beat = beat
    beatRef.current.atrial = atrial

    if (sharedSync) {
      sharedSync.beat = beat
      sharedSync.atrial = atrial
    }

    // EDUCATIONAL PLAQUE PROGRESSION
    const requestedStenosis = THREE.MathUtils.clamp(
      Number(levelConfig?.stenosis ?? 0),
      0,
      1,
    )

    const stenosis = THREE.MathUtils.damp(
      stenRef.current.value,
      requestedStenosis,
      1.2,
      dt,
    )

    stenRef.current.value = stenosis
    stenRef.current.occlusion = occlusion
    stenRef.current.arrest = arrest

    if (sharedSync) {
      sharedSync.stenosis = stenosis
    }

    // PLAQUE: the 'stenosis' shape key (applied below) thickens it inward.
    // Here it only gets a warm glow that pulses with the beat and grows with the stage.
    // This is a visual illustration, not measured artery stenosis.
    rig.plaque.forEach((mesh) => {
      forEachMaterial([mesh], (material) => {
        if (material.emissive) {
          material.emissive.setRGB(1, 0.69 - 0.35 * stenosis, 0.13)
          material.emissiveIntensity =
            (0.25 + 0.45 * stenosis) * (0.75 + 0.25 * beat)
        }
      })
    })

    // Glow ring that marks where the narrowing is, sized for each camera stop
    updateNarrowingMarker(rig.marker, {
      stenosis,
      beat,
      stop,
      visible: rig.hasCentre && Boolean(levelConfig?.plaque),
      dt,
    })

    if (tagRef.current) {
      // diameter narrowing, the way CT/angiography grade it
      const narrowed = Math.round(
        100 * (1 - crossSection(stenosis).rChannel),
      )

      tagRef.current.textContent =
        occlusion > 0.5
          ? 'Illustrative · artery blocked'
          : `Illustrative · ${narrowed}% narrowed`

      tagRef.current.style.opacity =
        stenosis > 0.03 && !levelConfig?.hideNarrowing ? '1' : '0'
    }

    // APPLY AVAILABLE MORPH TARGETS
    rig.morphs.forEach(({ mesh, beat: beatIndex, atrial: atrialIndex, stenosis: stenosisIndex }) => {
      const influences = mesh.morphTargetInfluences

      if (!influences) return

      if (beatIndex !== undefined) {
        influences[beatIndex] = beat
      }

      if (atrialIndex !== undefined) {
        influences[atrialIndex] = atrial
      }

      if (stenosisIndex !== undefined) {
        influences[stenosisIndex] = stenosis
      }
    })

    // VIEW VISIBILITY
    fade(rig.skin, cfg.skin, dt)
    fade(rig.arteries, cfg.vessels, dt)
    fade(rig.veins, cfg.veins ?? cfg.vessels, dt)
    fade(rig.organMeshes, cfg.organs, dt)
    fade(rig.lungMeshes, cfg.lungs, dt)
    fade(rig.coronaryMeshes, cfg.coronary, dt)

    // Arteries never write depth, so the plaque and the flow inside them stay visible
    forEachMaterial(rig.coronaryMeshes, (material) => {
      material.depthWrite = false
    })

    fade(
      rig.plaque,
      levelConfig?.plaque && stenosis > 0.02 ? 1 : 0,
      dt,
    )

    // BLOOD STREAM: moves with each beat; slower below a narrowed leg artery
    const U = rig.stream
    const inLegs = stop === 'legs' || stop === 'legInside'
    const legNarrow = inLegs ? 1 - crossSection(leg?.stenosis ?? 0).rChannel : 0
    U.uPinch.value = THREE.MathUtils.damp(U.uPinch.value, legNarrow, 2.5, dt)
    U.uShut.value = THREE.MathUtils.damp(U.uShut.value, inLegs ? (leg?.occlusion ?? 0) : 0, 2.5, dt)
    U.uStop.value = arrest
    U.uCycles.value = sharedSync?.cycles ?? 0
    const step = dt * 0.17 * (rate / 72) * (0.5 + 1.1 * beat)
    U.uTravel.value = (U.uTravel.value + step) % 200 // kept small so the pattern stays sharp
    U.uTravelLeg.value += step * Math.max(0, 1 - 0.8 * U.uPinch.value) * (1 - U.uShut.value)


    // ISCHEMIC REGION
    fade(
      rig.ischemic,
      levelConfig?.tint ?? 0,
      dt,
    )

    // ischaemic (pink) -> dying muscle (dark) as the blocked zone infarcts
    forEachMaterial(rig.ischemic, (material) => {
      if (material.color) material.color.copy(ISCHEMIC).lerp(INFARCT, infarct)
    })

    // Blood and heart turn blue as the heart stops
    tintToward(rig.chambers, CYAN_CHAMBER, 0.7 * arrest)
    tintToward(rig.coronaryMeshes, CYAN_ARTERY, 0.65 * arrest)
    tintToward(rig.great, CYAN_ARTERY, 0.6 * arrest)

    // HEART CHAMBER PULSE
    rig.chambers.forEach((mesh) => {
      forEachMaterial([mesh], (material) => {
        if (material.emissive) {
          material.emissiveIntensity =
            (cfg.glow + 0.25 * beat) * (1 - 0.8 * arrest)
        }
      })
    })
  })

  return (
    <group>
      <primitive object={body} />
      <primitive object={vessels} />
      <primitive object={organs} />
      <primitive object={rig.marker} />

      <BloodFlow beatRef={beatRef} stenRef={stenRef} heartRate={heartRate} stop={stop} visible={STYLE[stop]?.flow ?? false} />
      <LegPlaque visible={stop === 'legs' || stop === 'legInside'} uniforms={rig.stream} />

      {rig.plaque.length > 0 &&
        (stop === 'heart' || stop === 'narrowing') && (
          <Html
            position={rig.labelPos ?? rig.plaque[0].position}
            style={{ pointerEvents: 'none' }}
          >
            <div ref={tagRef} className="plaque-tag" />
          </Html>
        )}
    </group>
  )
}

useGLTF.preload(BODY_URL, DRACO)
useGLTF.preload(VESSELS_URL, DRACO)
useGLTF.preload(ORGANS_URL, DRACO)
