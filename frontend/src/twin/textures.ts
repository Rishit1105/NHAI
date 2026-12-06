import * as THREE from 'three'

/** Procedural detail textures (no downloads). All tile seamlessly; built once and shared. */

function rng(seed: number) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

/** value noise that wraps on a `period`-cell lattice */
function tileNoise(size: number, period: number, seed: number) {
  const r = rng(seed)
  const g = new Float32Array(period * period).map(() => r())
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = (x / size) * period, fy = (y / size) * period
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty)
    const a = g[(y0 % period) * period + (x0 % period)], b = g[(y0 % period) * period + ((x0 + 1) % period)]
    const c = g[((y0 + 1) % period) * period + (x0 % period)], d = g[((y0 + 1) % period) * period + ((x0 + 1) % period)]
    out[y * size + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
  }
  return out
}

function fbm(size: number, seed: number, octaves: [number, number][]) {
  const acc = new Float32Array(size * size)
  let norm = 0
  octaves.forEach(([period, w], i) => {
    const n = tileNoise(size, period, seed + i * 101)
    for (let k = 0; k < acc.length; k++) acc[k] += n[k] * w
    norm += w
  })
  for (let k = 0; k < acc.length; k++) acc[k] /= norm
  return acc
}

function toTexture(size: number, fill: (img: ImageData) => void, srgb: boolean, repeat = 1) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const ctx = cv.getContext('2d')!
  const img = ctx.createImageData(size, size)
  fill(img)
  ctx.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 16
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.needsUpdate = true
  return t
}

let _pave: { map: THREE.Texture; bump: THREE.Texture } | null = null
/** Pavement / earthwork multiplier: near-white grain with aggregate speckle, wheel-path wear and patching. UV = metres / 6. */
export function paveTextures() {
  if (_pave) return _pave
  const S = 512
  const base = fbm(S, 7, [[4, 0.35], [16, 0.3], [64, 0.2], [128, 0.15]])
  const r = rng(99)
  const speck = new Float32Array(S * S)
  for (let i = 0; i < 26000; i++) {
    const x = Math.floor(r() * S), y = Math.floor(r() * S), v = r() > 0.5 ? 1 : -1, rad = r() < 0.15 ? 1 : 0
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) speck[((y + dy + S) % S) * S + ((x + dx + S) % S)] += v * (0.5 + r() * 0.5)
  }
  const map = toTexture(S, img => {
    for (let i = 0; i < S * S; i++) {
      const v = 0.86 + (base[i] - 0.5) * 0.26 + speck[i] * 0.045
      const c = Math.max(0, Math.min(255, v * 255))
      img.data[i * 4] = c; img.data[i * 4 + 1] = c; img.data[i * 4 + 2] = c * 0.99; img.data[i * 4 + 3] = 255
    }
  }, true)
  const bump = toTexture(S, img => {
    for (let i = 0; i < S * S; i++) {
      const v = 128 + (base[i] - 0.5) * 60 + speck[i] * 70
      const c = Math.max(0, Math.min(255, v))
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = c; img.data[i * 4 + 3] = 255
    }
  }, false)
  _pave = { map, bump }
  return _pave
}

let _detail: THREE.Texture | null = null
/** Ground detail for the satellite drape: R = fine grass / soil grain, G = mid patches, B = clumps. */
export function groundDetail() {
  if (_detail) return _detail
  const S = 512
  const a = fbm(S, 3, [[32, 0.3], [64, 0.35], [128, 0.35]])
  const b = fbm(S, 11, [[4, 0.5], [8, 0.3], [16, 0.2]])
  const c = fbm(S, 23, [[12, 0.6], [24, 0.4]])
  _detail = toTexture(S, img => {
    for (let i = 0; i < S * S; i++) {
      img.data[i * 4] = a[i] * 255; img.data[i * 4 + 1] = b[i] * 255; img.data[i * 4 + 2] = c[i] * 255; img.data[i * 4 + 3] = 255
    }
  }, false)
  _detail.generateMipmaps = true
  _detail.minFilter = THREE.LinearMipmapLinearFilter
  return _detail
}

let _water: THREE.Texture | null = null
export function waterNormal() {
  if (_water) return _water
  const S = 256
  const h = fbm(S, 41, [[8, 0.5], [16, 0.3], [32, 0.2]])
  _water = toTexture(S, img => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x
      const dx = h[y * S + ((x + 1) % S)] - h[y * S + ((x - 1 + S) % S)]
      const dy = h[((y + 1) % S) * S + x] - h[((y - 1 + S) % S) * S + x]
      img.data[i * 4] = 128 + dx * 500; img.data[i * 4 + 1] = 128 + dy * 500; img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255
    }
  }, false, 6)
  return _water
}

let _puff: THREE.Texture | null = null
/** soft round sprite for dust */
export function puffSprite() {
  if (_puff) return _puff
  const S = 64
  const cv = document.createElement('canvas'); cv.width = cv.height = S
  const ctx = cv.getContext('2d')!
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S)
  _puff = new THREE.CanvasTexture(cv)
  return _puff
}

/** Patch the satellite drape: up close it gains photographed grass / soil grain (CC0), chosen by how green the imagery is. */
export function withGroundDetail(m: THREE.MeshStandardMaterial) {
  const grass = photoTex('grass_diff.jpg', true, 1), soil = photoTex('soil_diff.jpg', true, 1)
  const grassN = photoTex('grass_nor.jpg', false, 1)
  m.onBeforeCompile = sh => {
    sh.uniforms.grassMap = { value: grass }
    sh.uniforms.soilMap = { value: soil }
    sh.uniforms.grassNor = { value: grassN }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D grassMap; uniform sampler2D soilMap; uniform sampler2D grassNor;
varying vec3 vWPos;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float dist = length(vWPos - cameraPosition);
          float near = 1.0 - smoothstep(150.0, 1200.0, dist);
          vec3 img = diffuseColor.rgb;
          float green = smoothstep(-0.01, 0.06, img.g - 0.5 * (img.r + img.b));
          vec2 uv = vWPos.xz;
          // two scales so the tile never repeats visibly
          vec3 g = texture2D(grassMap, uv / 5.0).rgb * 0.6 + texture2D(grassMap, uv / 19.0 + 0.37).rgb * 0.4;
          vec3 s = texture2D(soilMap, uv / 6.0).rgb * 0.6 + texture2D(soilMap, uv / 23.0 + 0.61).rgb * 0.4;
          // textures are decoded to linear on sampling: normalise by their linear mean luminance
          float lg = dot(g, vec3(0.299, 0.587, 0.114)) / 0.052;
          float ls = dot(s, vec3(0.299, 0.587, 0.114)) / 0.201;
          float d = mix(ls, lg, green);
          diffuseColor.rgb = img * mix(1.0, clamp(d, 0.45, 1.6), near * 0.7);
          float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, 1.06);
        }`)
  }
  m.customProgramCacheKey = () => 'ground-detail-v3'
  return m
}

/* ------------------------------------------------ CC0 photo textures (Poly Haven, see /assets/CREDITS.md) */
const loader = new THREE.TextureLoader()
const texCache = new Map<string, THREE.Texture>()
export function photoTex(file: string, srgb = true, metres = 1) {
  const key = `${file}|${metres}`
  let t = texCache.get(key)
  if (!t) {
    t = loader.load(`/assets/tex/${file}`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.anisotropy = 16
    t.repeat.set(1 / metres, 1 / metres)
    texCache.set(key, t)
  }
  return t
}
export type PbrSet = 'asphalt' | 'gravel' | 'soil' | 'dirt' | 'grass' | 'concrete'
/** one PBR set; UVs are in metres and `metres` is the size of one texture tile on the ground */
export function pbr(set: PbrSet, metres: number) {
  return { map: photoTex(`${set}_diff.jpg`, true, metres), normalMap: photoTex(`${set}_nor.jpg`, false, metres), roughnessMap: photoTex(`${set}_rough.jpg`, false, metres) }
}

const MEAN_SRGB: Record<PbrSet, [number, number, number]> = {
  grass: [0.311, 0.241, 0.083], soil: [0.517, 0.476, 0.413], asphalt: [0.355, 0.352, 0.332],
  gravel: [0.475, 0.346, 0.249], dirt: [0.438, 0.388, 0.315], concrete: [0.723, 0.71, 0.613],
}
const triCache = new Map<string, THREE.MeshStandardMaterial>()
/**
 * Standard material whose colour is modulated by a photo texture projected in world space from three axes,
 * so a 30 m wall and a 1 m kerb both get real-scale grain without UVs. Works on instanced meshes.
 */
export function triplanar(set: PbrSet, color: THREE.ColorRepresentation, metres: number, roughness = 0.85, strength = 1) {
  const key = `${set}|${new THREE.Color(color).getHexString()}|${metres}|${roughness}|${strength}`
  let m = triCache.get(key)
  if (m) return m
  m = new THREE.MeshStandardMaterial({ color, roughness })
  const map = photoTex(`${set}_diff.jpg`, true, 1)
  const lin = MEAN_SRGB[set].map(v => Math.pow(v, 2.2))
  const meanL = 0.299 * lin[0] + 0.587 * lin[1] + 0.114 * lin[2]
  m.onBeforeCompile = sh => {
    sh.uniforms.triMap = { value: map }
    sh.uniforms.triScale = { value: 1 / metres }
    sh.uniforms.triMean = { value: meanL }
    sh.uniforms.triK = { value: strength }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vTriP; varying vec3 vTriN;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
mat4 triM = modelMatrix;
#ifdef USE_INSTANCING
triM = modelMatrix * instanceMatrix;
#endif
vTriP = (triM * vec4(transformed, 1.0)).xyz;
vTriN = normalize(mat3(triM) * objectNormal);`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D triMap; uniform float triScale; uniform float triMean; uniform float triK;
varying vec3 vTriP; varying vec3 vTriN;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 w = pow(abs(normalize(vTriN)), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-5);
          vec3 t = texture2D(triMap, vTriP.zy * triScale).rgb * w.x + texture2D(triMap, vTriP.xz * triScale).rgb * w.y + texture2D(triMap, vTriP.xy * triScale).rgb * w.z;
          float l = dot(t, vec3(0.299, 0.587, 0.114)) / triMean;
          diffuseColor.rgb *= mix(1.0, clamp(l, 0.45, 1.7), triK);
        }`)
  }
  m.customProgramCacheKey = () => `tri-${set}`
  triCache.set(key, m)
  return m
}
