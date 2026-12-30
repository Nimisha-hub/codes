import * as THREE from 'three'

// Makes blood visibly stream along the vessels: soft streaks that travel with the flow and a
// brighter pulse that leaves the heart with every beat. It is drawn in the vessel surface itself.
//
// vessel_flow.bin holds, for every point of every vessel, how far blood has travelled from the
// heart to reach it (worked out from the arohan_*.glb meshes, in the same point order).
const BASE = '/models/arohan/'
const UNIT = 5e-5 // metres per step in the file

let file
export function loadStream() {
  file ??= Promise.all([
    fetch(BASE + 'vessel_flow.json').then((r) => r.json()),
    fetch(BASE + 'vessel_flow.bin').then((r) => r.arrayBuffer()),
  ]).catch(() => [{}, null]) // the model still shows, with a simpler flow
  return file
}

/** gives a mesh its travel distances; without a match it falls back to distance from the heart */
export function setDistances(mesh, name, [head, bin]) {
  const g = mesh.geometry
  const pos = g.attributes.position
  const info = head[name]
  const out = new Float32Array(pos.count)
  const v = new THREE.Vector3()
  let ok = info && info.n === pos.count
  if (ok) {
    v.fromBufferAttribute(pos, pos.count >> 1).applyMatrix4(mesh.matrixWorld)
    ok = v.distanceTo(new THREE.Vector3(...info.probe)) < 0.002
  }
  if (ok) {
    const d = new Uint16Array(bin, info.at, info.n)
    for (let i = 0; i < d.length; i++) out[i] = d[i] * UNIT
  } else {
    console.warn(`[CardioVision] no flow data for "${name}"; using distance from the heart`)
    const heart = new THREE.Vector3(0.03, 1.28, 0.02)
    for (let i = 0; i < out.length; i++) out[i] = v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).distanceTo(heart)
  }
  g.setAttribute('aDist', new THREE.BufferAttribute(out, 1))
  return ok
}

// centre line of the thigh artery where the example plaque sits: [x, y, z, radius], 6 mm apart, top first
export const THIGH = [[0.0616,0.7,0.0359,0.0046],[0.0606,0.694,0.035,0.0046],[0.0596,0.688,0.0342,0.0046],[0.0587,0.682,0.0334,0.0046],[0.0578,0.676,0.0326,0.0046],[0.0569,0.67,0.0319,0.0046],[0.0561,0.664,0.031,0.0046],[0.0552,0.658,0.0301,0.0046],[0.0543,0.652,0.029,0.0047],[0.0536,0.646,0.0278,0.0047],[0.053,0.64,0.0265,0.0047],[0.0525,0.634,0.0249,0.0047],[0.0523,0.628,0.0231,0.0047],[0.0521,0.622,0.0211,0.0048],[0.0522,0.616,0.0188,0.0048],[0.0525,0.61,0.0163,0.0049],[0.053,0.604,0.0134,0.0049],[0.0538,0.598,0.0102,0.0049],[0.0549,0.592,0.0068,0.005],[0.0563,0.586,0.003,0.005],[0.058,0.58,-0.0009,0.0049],[0.06,0.574,-0.005,0.0049],[0.0622,0.568,-0.0091,0.0047],[0.0645,0.562,-0.013,0.0046],[0.0669,0.556,-0.0166,0.0044],[0.0691,0.55,-0.0197,0.0043],[0.0709,0.544,-0.0221,0.0041],[0.0724,0.538,-0.0241,0.004],[0.0733,0.532,-0.0261,0.0039],[0.0737,0.526,-0.0282,0.0037]]
export const SITE_Y = 0.61
export const plaqueShape = (y) => Math.exp(-Math.pow(Math.abs(y - SITE_Y) / 0.03, 2.6))

/**
 * Controls shared by all vessels: one clock for the whole circulation.
 * There is a single set for the whole app, because the loaded models (and their materials) are
 * reused when the user moves between pages; a new set per page would leave the vessels frozen.
 */
export const STREAM = {
  uTravel: { value: 0 }, // how far the stream has moved
  uTravelLeg: { value: 0 }, // the same, below a narrowed leg artery
  uCycles: { value: 0 }, // heartbeats so far
  uStop: { value: 0 }, // 1 = the heart has stopped
  uPinch: { value: 0 }, // narrowing of the thigh artery (0..1)
  uShut: { value: 0 }, // 1 = the thigh artery is blocked
  uThigh: { value: THIGH.map((p) => new THREE.Vector4(...p)) },
}

export function addStream(material, shared, { vein = false, leg = false, strength = 1 } = {}) {
  if (material.userData.stream) return
  material.userData.stream = true
  const before = material.onBeforeCompile
  const key = `${material.customProgramCacheKey?.() ?? ''}|stream${vein ? 'v' : 'a'}${leg ? 'l' : ''}`
  material.onBeforeCompile = (s, r) => {
    before?.call(material, s, r)
    Object.assign(s.uniforms, shared, { uStrength: { value: strength } })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aDist;
        varying float vDist; varying vec3 vAround; varying vec3 vPlace;
        uniform float uPinch; uniform vec4 uThigh[${THIGH.length}];`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vDist = aDist; vAround = normal;
        ${leg ? `
        {
          float i = (0.7 - position.y) / 0.006;
          if (uPinch > 0.0 && i > 0.0 && i < ${(THIGH.length - 1).toFixed(1)} && position.x > 0.0) {
            int a = int(floor(i));
            vec4 c = mix(uThigh[a], uThigh[a + 1], fract(i));
            vec2 off = position.xz - c.xz;
            float near = 1.0 - smoothstep(c.w * 1.25, c.w * 1.7, length(off));
            float shape = exp(-pow(abs(position.y - ${SITE_Y.toFixed(3)}) / 0.03, 2.6));
            transformed.xz -= off * uPinch * shape * near;
          }
        }` : ''}
        vPlace = position;`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vDist; varying vec3 vAround; varying vec3 vPlace;
        uniform float uTravel, uTravelLeg, uCycles, uStop, uPinch, uShut, uStrength;
        float fHash(vec3 p){ p = fract(p * 0.3183099 + 0.13); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float fNoise(vec3 x){
          vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(fHash(i), fHash(i + vec3(1,0,0)), f.x), mix(fHash(i + vec3(0,1,0)), fHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(fHash(i + vec3(0,0,1)), fHash(i + vec3(1,0,1)), f.x), mix(fHash(i + vec3(0,1,1)), fHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float streak(float moved, float fine){
          vec3 a = vAround * 2.1;
          float wide = fNoise(vec3(moved * 34.0, a.x, a.z + a.y));
          float thin = fNoise(vec3(moved * 150.0, a.x * 2.4, (a.z + a.y) * 2.4));
          return smoothstep(0.3, 0.7, mix(wide, 0.45 * wide + 0.55 * thin, fine));
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float below = ${leg ? `step(0.0, vPlace.x) * step(vPlace.x, 0.2) * smoothstep(${SITE_Y.toFixed(3)}, ${(SITE_Y - 0.03).toFixed(3)}, vPlace.y)` : '0.0'};
          // two layers of soft streaks; the fine one fades out when it would be too small to see
          float fine = 1.0 - smoothstep(0.25, 0.9, fwidth(vDist * 150.0));
          float s = streak(vDist ${vein ? '+' : '-'} uTravel, fine);
          ${leg ? 'if (below > 0.0) s = mix(s, streak(vDist - uTravelLeg, fine), below);' : ''}
          float beat = pow(0.5 + 0.5 * cos(6.2831853 * (vDist * 1.15 ${vein ? '+' : '-'} uCycles)), 7.0) * (1.0 - uStop) * (1.0 - 0.85 * below * uPinch);
          vec3 base = diffuseColor.rgb;
          vec3 stream = base * mix(0.34, 1.5, s) + base * ${vein ? '0.18' : '0.75'} * beat;
          diffuseColor.rgb = mix(base, stream, uStrength);
          ${leg ? `
          // starved of blood: dull and dark below the plaque; clot in the narrowed part
          float poor = below * clamp(0.9 * uShut + 0.55 * pow(uPinch, 2.5), 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.045, 0.065), 0.85 * poor);
          float clot = step(0.0, vPlace.x) * step(vPlace.x, 0.075) * uShut * (1.0 - smoothstep(0.014, 0.024, abs(vPlace.y - ${(SITE_Y + 0.006).toFixed(3)})));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.008, 0.012), clot);` : ''}
        }`)
  }
  material.customProgramCacheKey = () => key
  material.needsUpdate = true
}

/**
 * Liquid blood for the vessels of the body: a dark fluid that swirls as it moves along, inside a
 * glass-like wall. Every heartbeat sends a wave from the heart toward the hands, head and feet;
 * the arteries swell slightly as it passes. Veins carry a calmer purple stream back.
 */
export function addLiquid(material, shared, { vein = false, back = false, leg = false } = {}) {
  if (material.userData.stream) return
  material.userData.stream = true
  const colours = vein
    ? { uDeep: '#1c0636', uBody: '#4a1688', uLight: '#8f55d6' }
    : { uDeep: '#1c0003', uBody: '#70020b', uLight: '#c4101c' }
  const own = Object.fromEntries(Object.entries(colours).map(([k, v]) => [k, { value: new THREE.Color(v) }]))
  own.uCalm = { value: vein ? 0.3 : 1 }
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, own)
    const wave = `
        // front of the pulse: rises quickly, then fades behind it
        float wavePhase(float d, float beats){ return fract(beats - d * 1.55); }
        float waveAt(float ph){ return smoothstep(0.0, 0.10, ph) * exp(-3.6 * ph); }`
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aDist;
        varying float vDist; varying vec3 vAround; varying vec3 vPlace;
        uniform float uCycles, uStop, uCalm, uPinch; uniform vec4 uThigh[${THIGH.length}];${wave}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vDist = aDist; vAround = normal; vPlace = position;
        transformed += normal * 0.0007 * uCalm * (1.0 - uStop) * waveAt(wavePhase(aDist, ${back ? 'uCycles + 2.0 * aDist * 1.55' : 'uCycles'}));
        ${leg ? `
        {
          float i = (0.7 - position.y) / 0.006;
          if (uPinch > 0.0 && i > 0.0 && i < ${(THIGH.length - 1).toFixed(1)} && position.x > 0.0) {
            int a = int(floor(i));
            vec4 c = mix(uThigh[a], uThigh[a + 1], fract(i));
            vec2 off = position.xz - c.xz;
            float near = 1.0 - smoothstep(c.w * 1.25, c.w * 1.7, length(off));
            float shape = exp(-pow(abs(position.y - ${SITE_Y.toFixed(3)}) / 0.03, 2.6));
            transformed.xz -= off * uPinch * shape * near;
          }
        }` : ''}`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vDist; varying vec3 vAround; varying vec3 vPlace;
        uniform float uTravel, uTravelLeg, uCycles, uStop, uPinch, uShut, uCalm;
        uniform vec3 uDeep, uBody, uLight;${wave}
        float lHash(vec3 p){ p = fract(p * 0.3183099 + 0.17); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float lNoise(vec3 x){
          vec3 i = floor(x), f = fract(x); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
          return mix(mix(mix(lHash(i), lHash(i + vec3(1,0,0)), f.x), mix(lHash(i + vec3(0,1,0)), lHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(lHash(i + vec3(0,0,1)), lHash(i + vec3(1,0,1)), f.x), mix(lHash(i + vec3(0,1,1)), lHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        // fluid that folds over itself while it is carried along the vessel; returns (thickness, bright folds)
        vec2 fluid(float moved, float boil){
          vec3 q = vec3(moved * 34.0, vAround.x * 1.15, (vAround.z + 0.6 * vAround.y) * 1.15);
          vec3 fold = vec3(lNoise(q + vec3(0.0, 0.0, boil)), lNoise(q + vec3(5.2, 1.3, -boil)), lNoise(q + vec3(9.7, 7.1, boil * 0.7))) - 0.5;
          float a = lNoise(q * vec3(1.0, 1.4, 1.4) + 2.3 * fold);
          float b = lNoise(q * vec3(1.9, 2.0, 2.0) + 3.4 * fold + 11.0);
          float silk = 1.0 - abs(2.0 * b - 1.0);
          return vec2(smoothstep(0.22, 0.8, a), pow(silk, 3.2));
        }
        float vSheen;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float below = ${leg ? `step(0.0, vPlace.x) * step(vPlace.x, 0.2) * smoothstep(${SITE_Y.toFixed(3)}, ${(SITE_Y - 0.03).toFixed(3)}, vPlace.y)` : '0.0'};
          float dir = ${back ? '1.0' : '-1.0'};
          // folds too small to see from far away are smoothed out, so nothing flickers
          float seen = 1.0 - smoothstep(0.35, 1.1, fwidth(vDist * 34.0));
          vec2 f = fluid(vDist + dir * uTravel, uTravel * 3.0);
          ${leg ? 'if (below > 0.0) f = mix(f, fluid(vDist - uTravelLeg, uTravelLeg * 3.0), below);' : ''}
          f = mix(vec2(0.55, 0.12), f, seen);
          float w = waveAt(wavePhase(vDist, ${back ? 'uCycles + 2.0 * vDist * 1.55' : 'uCycles'})) * uCalm * (1.0 - uStop) * (1.0 - 0.9 * below * max(uPinch, uShut));
          vec3 deep = uDeep, mid = uBody, light = uLight;
          ${leg ? `
          // little oxygen gets past the plaque: the liquid turns purple, and stands still when blocked
          float poor = below * clamp(uPinch * 1.5 + uShut, 0.0, 1.0);
          deep = mix(deep, vec3(0.012, 0.002, 0.035), poor);
          mid = mix(mid, vec3(0.055, 0.010, 0.17), poor);
          light = mix(light, vec3(0.20, 0.07, 0.46), poor);` : ''}
          vec3 c = mix(deep, mid, f.x);
          c = mix(c, light, 0.95 * f.y * (0.45 + 0.65 * f.x));
          c = mix(c, light, 0.6 * w);
          ${leg ? `
          float clot = step(0.0, vPlace.x) * step(vPlace.x, 0.075) * uShut * (1.0 - smoothstep(0.014, 0.024, abs(vPlace.y - ${(SITE_Y + 0.006).toFixed(3)})));
          c = mix(c, vec3(0.03, 0.004, 0.008), clot);` : ''}
          diffuseColor.rgb = c;
          vSheen = 0.35 * f.y * seen + 0.5 * w;
        }`)
      .replace('#include <opaque_fragment>', `
        {
          // the wall: a clear, brighter edge around the liquid, like a glass tube
          float facing = abs(dot(normalize(normal), normalize(vViewPosition)));
          float edge = pow(1.0 - facing, 2.2);
          vec3 glass = mix(vec3(1.0, 0.90, 0.88), vec3(0.93, 0.89, 1.0), ${vein ? '1.0' : '0.0'});
          outgoingLight += diffuseColor.rgb * vSheen * 0.8;
          outgoingLight = mix(outgoingLight, glass, 0.62 * edge);
          diffuseColor.a *= 1.0 - 0.35 * edge;
        }
        #include <opaque_fragment>`)
      .replace('float vSheen;', 'float vSheen = 0.0;')
  }
  material.roughness = 0.16
  material.metalness = 0
  material.envMapIntensity = 0.9
  material.customProgramCacheKey = () => `liquid${vein ? 'v' : 'a'}${back ? 'b' : ''}${leg ? 'l' : ''}`
  material.needsUpdate = true
}

// Skin like clear glass: faint in the middle, brighter at the outline of the body
export function addGlassSkin(material) {
  material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.4);
      diffuseColor.a *= 0.35 + 3.6 * rim;
      outgoingLight = mix(outgoingLight, vec3(0.93, 0.62, 0.55), 0.55 * rim);
      diffuseColor.a = min(diffuseColor.a, 0.9);
      #include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => 'glass-skin'
  material.needsUpdate = true
}
