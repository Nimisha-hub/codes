
// Adds living-tissue detail (fibres, fat, unevenness, wet shine) to a plain material.
// It uses the position before the heartbeat, so the pattern moves with the muscle.
const NOISE = `
varying vec3 vTissue;
float tHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float tNoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(tHash(i), tHash(i + vec3(1,0,0)), f.x), mix(tHash(i + vec3(0,1,0)), tHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(tHash(i + vec3(0,0,1)), tHash(i + vec3(1,0,1)), f.x), mix(tHash(i + vec3(0,1,1)), tHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float tFbm(vec3 p){ return 0.5 * tNoise(p) + 0.25 * tNoise(p * 2.1) + 0.13 * tNoise(p * 4.3) + 0.07 * tNoise(p * 8.7); }
float tHeight(vec3 p, float fibre){
  vec3 q = p + 0.35 * vec3(tNoise(p * 1.7), tNoise(p * 1.7 + 9.0), tNoise(p * 1.7 + 21.0));
  float along = tNoise(vec3((q.x + q.y * 1.3) * 3.6, (q.y - q.x) * 0.45, q.z * 1.6));
  return 0.75 * tFbm(p * 0.8) + 0.12 * tNoise(p * 5.0) + fibre * 0.35 * along;
}`

export function addTissue(material, { scale = 90, bump = 1, fibre = 1, fat = 0, roughness = 0.4 } = {}) {
  if (material.userData.tissue) return
  material.userData.tissue = true
  material.roughness = roughness
  material.metalness = 0
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tScale = { value: scale }
    shader.uniforms.tBump = { value: bump }
    shader.uniforms.tFibre = { value: fibre }
    shader.uniforms.tFat = { value: fat }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTissue;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTissue = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float tScale, tBump, tFibre, tFat;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 tp = vTissue * tScale;
        float tH = tHeight(tp, tFibre);
        diffuseColor.rgb *= 0.78 + 0.42 * tH;
        float tF = smoothstep(0.46, 0.74, tFbm(tp * 0.32 + 4.0) + 0.05 * tNoise(tp * 2.0)) * tFat;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.42, 0.26) * (0.7 + 0.45 * tH), tF);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float tHb = tH * tBump * 0.0026 + tF * 0.0006;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 g = sign(det) * (dFdx(tHb) * r1 + dFdy(tHb) * r2);
          normal = normalize(abs(det) * normal - g);
        }`,
      )
  }
  material.customProgramCacheKey = () => 'tissue'
  material.needsUpdate = true
}
