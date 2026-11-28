// OMGO CRAWLER: PBR-Materialien für Voxel-Meshes.
//
// Texturen werden prozedural erzeugt (256²): je Satz eine Albedo-Detailkarte (Helligkeit, 0.5 = neutral – sie
// moduliert die Voxelfarbe), eine Rauheitskarte und eine Normal-Map (aus einer Höhenkarte per Sobel).
// Sätze: stone (Poren, Körnung, Risse), organic (Hautporen, Falten, Adern), fabric (Webmuster), wood (Maserung),
// metal (Kratzer, Lochfraß), blood (Flecken: Albedo + Alpha + Normal).
//
// Der Shader legt die Texturen über das Voxelgitter (aVox) der Fläche – jede Voxelfläche bekommt so feine,
// gleichmäßig skalierte Details, unabhängig von der Mesh-Topologie. Metallische Voxel (aSurf.y) nehmen den
// metal-Satz. Dazu die abgerundeten Voxelkanten aus dem FARM-Material (DETAIL_GLSL).
import * as THREE from 'three'
import { DETAIL_GLSL } from '../omgo-farm/render/materials.js'
import { createRng } from './dungeon.js'

const SIZE = 256

/** gemeinsame Zeit für alle Voxel-Materialien (Schwingen von Pflanzen, Netzen, Wurzeln) */
export const sharedUniforms = { uTime: { value: 0 } }

// ---------- Rauschen (kachelbar) ----------
function makeNoise(seed) {
  const rng = createRng(seed)
  const P = 64
  const grid = new Float32Array(P * P).map(() => rng())
  const at = (x, y) => grid[((y % P) + P) % P * P + (((x % P) + P) % P)]
  return (x, y, period) => {
    // x, y in Texturkoordinaten 0..1, period = Zellen über die Kachel
    const fx = x * period
    const fy = y * period
    const ix = Math.floor(fx)
    const iy = Math.floor(fy)
    const tx = fx - ix
    const ty = fy - iy
    const sx = tx * tx * (3 - 2 * tx)
    const sy = ty * ty * (3 - 2 * ty)
    const wrap = (v) => ((v % period) + period) % period
    const a = at(wrap(ix), wrap(iy))
    const b = at(wrap(ix + 1), wrap(iy))
    const c = at(wrap(ix), wrap(iy + 1))
    const d = at(wrap(ix + 1), wrap(iy + 1))
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
  }
}

function fbm(noise, x, y, base, octaves = 4) {
  let v = 0
  let amp = 0.5
  let f = base
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    v += noise(x, y, f) * amp
    norm += amp
    amp *= 0.5
    f *= 2
  }
  return v / norm
}

// Zellrauschen (kachelbar): Abstand zum nächsten und zweitnächsten Punkt
function makeCells(seed, count) {
  const rng = createRng(seed)
  const pts = Array.from({ length: count }, () => [rng(), rng()])
  return (x, y) => {
    let d1 = 9
    let d2 = 9
    for (const [px, py] of pts) {
      for (let ox = -1; ox <= 1; ox++)
        for (let oy = -1; oy <= 1; oy++) {
          const d = Math.hypot(x - px - ox, y - py - oy)
          if (d < d1) (d2 = d1), (d1 = d)
          else if (d < d2) d2 = d
        }
    }
    return [d1, d2]
  }
}

// Höhenkarte + Albedo + Rauheit aus einer Funktion (x, y) → [height, albedo, rough]
function bake(fn) {
  const h = new Float32Array(SIZE * SIZE)
  const alb = new Float32Array(SIZE * SIZE)
  const rgh = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const [hh, a, r] = fn(x / SIZE, y / SIZE)
      const i = y * SIZE + x
      h[i] = hh
      alb[i] = a
      rgh[i] = r
    }
  return { h, alb, rgh }
}

function dataTexture(data, color) {
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.needsUpdate = true
  return t
}

// Gepackt: R = Albedo-Detail, G = Rauheit, B/A = Normal xy (Normal-Map aus der Höhe, Sobel)
function packSet({ h, alb, rgh }, strength) {
  const out = new Uint8Array(SIZE * SIZE * 4)
  const H = (x, y) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x - 1, y) - H(x - 1, y + 1)) * strength
      const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x, y - 1) - H(x + 1, y - 1)) * strength
      const len = Math.hypot(dx, dy, 1)
      const i = (y * SIZE + x) * 4
      out[i] = Math.max(0, Math.min(255, alb[y * SIZE + x] * 255))
      out[i + 1] = Math.max(0, Math.min(255, rgh[y * SIZE + x] * 255))
      out[i + 2] = ((-dx / len) * 0.5 + 0.5) * 255
      out[i + 3] = ((-dy / len) * 0.5 + 0.5) * 255
    }
  return dataTexture(out, false)
}

const SETS = {
  stone() {
    const n = makeNoise(3)
    const cells = makeCells(5, 22)
    return packSet(
      bake((x, y) => {
        const grain = fbm(n, x, y, 16, 4)
        const [d1, d2] = cells(x, y)
        const crack = Math.max(0, 1 - (d2 - d1) * 40)
        const pit = fbm(n, x + 0.3, y + 0.7, 32, 2) > 0.72 ? 0.5 : 0
        const height = grain * 0.6 - crack * 0.8 - pit * 0.4
        return [height, 0.35 + grain * 0.35 - crack * 0.25, 0.75 + grain * 0.2 - pit * 0.2]
      }),
      2.2,
    )
  },
  organic() {
    const n = makeNoise(17)
    const cells = makeCells(19, 40)
    return packSet(
      bake((x, y) => {
        const pores = fbm(n, x, y, 64, 2)
        const [d1, d2] = cells(x, y)
        const wrinkle = Math.max(0, 1 - (d2 - d1) * 55) * 0.6
        const vein = Math.max(0, 1 - Math.abs(fbm(n, x * 1.3, y * 0.7, 8, 3) - 0.5) * 30) * 0.5
        const height = pores * 0.45 - wrinkle * 0.5 + vein * 0.35
        return [height, 0.45 + pores * 0.15 - wrinkle * 0.12 - vein * 0.1, 0.55 + pores * 0.25 - vein * 0.15]
      }),
      2.6,
    )
  },
  fabric() {
    const n = makeNoise(29)
    return packSet(
      bake((x, y) => {
        const wx = Math.sin(x * Math.PI * 2 * 48)
        const wy = Math.sin(y * Math.PI * 2 * 48)
        const over = (Math.floor(x * 48) + Math.floor(y * 48)) % 2 ? wx : wy
        const fuzz = fbm(n, x, y, 32, 3)
        const height = over * 0.35 + fuzz * 0.3
        return [height, 0.42 + over * 0.08 + fuzz * 0.15, 0.9 + fuzz * 0.08]
      }),
      1.6,
    )
  },
  wood() {
    const n = makeNoise(41)
    return packSet(
      bake((x, y) => {
        const ring = Math.sin((x + fbm(n, x, y, 4, 3) * 0.6) * Math.PI * 2 * 14)
        const fine = fbm(n, x * 4, y * 0.5, 32, 2)
        const height = ring * 0.25 + fine * 0.4
        return [height, 0.4 + ring * 0.12 + fine * 0.15, 0.7 + fine * 0.2]
      }),
      2,
    )
  },
  metal() {
    const n = makeNoise(53)
    const rng = createRng(57)
    const scratches = Array.from({ length: 70 }, () => [rng(), rng(), rng() * Math.PI, 0.05 + rng() * 0.25])
    return packSet(
      bake((x, y) => {
        let s = 0
        for (const [sx, sy, a, len] of scratches) {
          const dx = x - sx
          const dy = y - sy
          const along = dx * Math.cos(a) + dy * Math.sin(a)
          const across = -dx * Math.sin(a) + dy * Math.cos(a)
          if (Math.abs(along) < len && Math.abs(across) < 0.0025) s = 1
        }
        const pit = fbm(n, x, y, 24, 3)
        const rust = pit > 0.66 ? (pit - 0.66) * 3 : 0
        return [-s * 0.3 - rust * 0.6 + pit * 0.1, 0.5 + s * 0.15 - rust * 0.3, 0.3 + rust * 0.6 - s * 0.15 + pit * 0.1]
      }),
      2,
    )
  },
}

let cache = null
export function pbrTextures() {
  if (cache) return cache
  cache = {}
  for (const [k, make] of Object.entries(SETS)) cache[k] = make()
  return cache
}

export function disposePbrTextures() {
  if (!cache) return
  for (const t of Object.values(cache)) t.dispose()
  cache = null
}

// ---------- Blutfleck-Texturen ----------
// RGBA: Farbe (dunkelrot, Ränder heller), Alpha = Form; zweite Karte: Normal (Rand wölbt sich) + Rauheit in B
export function bloodStainTextures(variants = 4) {
  const W = 128
  const list = []
  for (let v = 0; v < variants; v++) {
    const rng = createRng(900 + v * 31)
    const n = makeNoise(910 + v)
    const blobs = Array.from({ length: 3 + Math.floor(rng() * 4) }, () => [0.5 + (rng() - 0.5) * 0.35, 0.5 + (rng() - 0.5) * 0.35, 0.12 + rng() * 0.16])
    const drops = Array.from({ length: 14 }, () => {
      const a = rng() * Math.PI * 2
      const r = 0.3 + rng() * 0.17
      return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, 0.01 + rng() * 0.025]
    })
    const field = new Float32Array(W * W)
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++) {
        const u = x / W
        const w = y / W
        let f = 0
        for (const [bx, by, br] of blobs) f = Math.max(f, 1 - Math.hypot(u - bx, w - by) / br)
        for (const [bx, by, br] of drops) f = Math.max(f, 1 - Math.hypot(u - bx, w - by) / br)
        f += (n(u, w, 8) - 0.5) * 0.25
        field[y * W + x] = f
      }
    const color = new Uint8Array(W * W * 4)
    const normal = new Uint8Array(W * W * 4)
    const F = (x, y) => field[Math.max(0, Math.min(W - 1, y)) * W + Math.max(0, Math.min(W - 1, x))]
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x
        const f = field[i]
        const inside = f > 0
        const edge = inside ? Math.min(1, f * 6) : 0
        // dicker in der Mitte (dunkler), dünner am Rand (heller, durchscheinend)
        color[i * 4] = 70 + (1 - edge) * 70
        color[i * 4 + 1] = 4 + (1 - edge) * 6
        color[i * 4 + 2] = 8 + (1 - edge) * 6
        color[i * 4 + 3] = inside ? 255 : 0
        const h = (a, b) => Math.min(1, Math.max(0, F(a, b)) * 6)
        const dx = (h(x + 1, y) - h(x - 1, y)) * 2.5
        const dy = (h(x, y + 1) - h(x, y - 1)) * 2.5
        const len = Math.hypot(dx, dy, 1)
        normal[i * 4] = ((-dx / len) * 0.5 + 0.5) * 255
        normal[i * 4 + 1] = ((-dy / len) * 0.5 + 0.5) * 255
        normal[i * 4 + 2] = (1 / len) * 255
        normal[i * 4 + 3] = 255
      }
    const mk = (data, srgb) => {
      const t = new THREE.DataTexture(data, W, W, THREE.RGBAFormat)
      t.magFilter = THREE.LinearFilter
      t.minFilter = THREE.LinearMipmapLinearFilter
      t.generateMipmaps = true
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.needsUpdate = true
      return t
    }
    list.push({ map: mk(color, true), normalMap: mk(normal, false) })
  }
  return list
}

// ---------- Voxel-Material ----------
/**
 * MeshStandardMaterial mit Vertexfarben und Voxel-Details.
 * set: Name des Textursatzes, tile: Voxel je Texturwiederholung, normal: Stärke der Normal-Map,
 * bevel: Fasenbreite der Voxelkanten (0 = aus)
 */
export function voxelMaterial(set, { tile = 8, normal = 0.9, bevel = 0.16, envIntensity = 0.6 } = {}) {
  const tex = pbrTextures()
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: envIntensity })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tDetail = { value: tex[set] }
    shader.uniforms.tMetal = { value: tex.metal }
    shader.uniforms.uTile = { value: 1 / tile }
    shader.uniforms.uNormalK = { value: normal }
    shader.uniforms.uBevel = { value: bevel }
    shader.uniforms.uTime = sharedUniforms.uTime
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aVox;\nattribute vec2 aSurf;\nattribute float aSway;\nuniform float uTime;\nvarying vec3 vVox;\nvarying vec3 vVoxN;\nvarying vec2 vSurf;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vVox = aVox;
        vVoxN = normal;
        vSurf = aSurf;
        {
          vec3 wb = modelMatrix[3].xyz;
          #ifdef USE_INSTANCING
            wb += instanceMatrix[3].xyz;
          #endif
          float ph = wb.x * 1.7 + wb.z * 1.3;
          float sw = aSway * aSway;
          // Luftzug im Verlies: langsames Pendeln plus feines Zittern
          transformed.x += sw * (sin(uTime * 1.1 + ph) * 0.03 + sin(uTime * 4.7 + ph * 2.0) * 0.006);
          transformed.z += sw * cos(uTime * 0.9 + ph * 1.3) * 0.025;
        }`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D tDetail;
        uniform sampler2D tMetal;
        uniform float uTile;
        uniform float uNormalK;
        uniform float uBevel;
        varying vec3 vVox;
        varying vec3 vVoxN;
        varying vec2 vSurf;
        ${DETAIL_GLSL}
        vec4 crawlerDetail;
        vec2 crawlerGrid;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 ax = abs(vVoxN);
          crawlerGrid = ax.x > 0.5 ? vVox.zy : (ax.y > 0.5 ? vVox.xz : vVox.xy);
          // Versatz je Voxel-Ebene, damit benachbarte Flächen nicht gleich aussehen
          vec2 uv = crawlerGrid * uTile + vec2(dot(vVox, vVoxN) * 0.37, dot(vVox, vVoxN) * 0.61);
          vec4 a = texture2D(tDetail, uv);
          vec4 m = texture2D(tMetal, uv);
          crawlerDetail = mix(a, m, step(0.5, vSurf.y));
          diffuseColor.rgb *= 0.55 + crawlerDetail.r * 1.0;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = clamp(vSurf.x + (crawlerDetail.g - 0.55) * 0.55, 0.18, 1.0);`,
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float fade = farmDetailFade(crawlerGrid);
          vec2 slope = (crawlerDetail.ba * 2.0 - 1.0) * uNormalK * 0.9;
          if (uBevel > 0.0) slope += farmBevel(crawlerGrid, uBevel) * 1.2 * fade;
          normal = farmPerturb(normal, -vViewPosition, crawlerGrid, slope * mix(0.35, 1.0, fade) * mix(1.0, 0.36, vSurf.y));
        }`,
      )
  }
  mat.customProgramCacheKey = () => `crawler-voxel-${set}`
  return mat
}

// Leuchtende Voxel (Augen, Pilze, Pusteln): unbeleuchtet, heller als 1 für Bloom
export function glowMaterial(boost = 3) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true })
  mat.color.setScalar(boost)
  return mat
}

export function createMaterialSet() {
  return {
    stone: voxelMaterial('stone', { tile: 10, normal: 1.0, bevel: 0.12 }),
    organic: voxelMaterial('organic', { tile: 6, normal: 0.8, bevel: 0.14 }),
    wood: voxelMaterial('wood', { tile: 8, normal: 0.8, bevel: 0.16 }),
    fabric: voxelMaterial('fabric', { tile: 5, normal: 0.6, bevel: 0.08 }),
    metal: voxelMaterial('metal', { tile: 8, normal: 0.6, bevel: 0.18 }),
    glow: glowMaterial(3.2),
    flame: glowMaterial(6),
  }
}
