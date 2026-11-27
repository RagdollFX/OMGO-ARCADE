// Prozedurale PBR-Texturen für die Voxelwelt, zur Laufzeit auf Canvas gemalt (keine Bilddateien).
// Jede Textur deckt 4 × 4 Voxel (2 m) ab. Pro Material entstehen:
//   map           Albedo (sRGB)
//   normalMap     aus einer Höhenkarte berechnet: abgeschrägte Voxelkanten + Materialdetails
//   roughnessMap  Rauheit (G-Kanal) und Metallanteil (B-Kanal), wie three.js es erwartet
import * as THREE from 'three'
import { createRng } from '../../shared/math.js'

export const TEX_SIZE = 512
export const TEX_WORLD = 2 // Meter pro Texturkachel
const VOX_PX = TEX_SIZE / 4 // Pixel pro Voxel

function canvas(size = TEX_SIZE) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  return c
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v)

/** Wertrauschen (glatt), für Flecken und Verläufe. */
function valueNoise(seed, cells) {
  const rnd = createRng(seed)
  const grid = new Float32Array((cells + 1) * (cells + 1))
  for (let i = 0; i < grid.length; i++) grid[i] = rnd()
  for (let i = 0; i <= cells; i++) {
    grid[i * (cells + 1) + cells] = grid[i * (cells + 1)]
    grid[cells * (cells + 1) + i] = grid[i]
  }
  return (u, v) => {
    const x = u * cells
    const y = v * cells
    const x0 = Math.floor(x) % cells
    const y0 = Math.floor(y) % cells
    const fx = x - Math.floor(x)
    const fy = y - Math.floor(y)
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const g = (a, b) => grid[b * (cells + 1) + a]
    const a = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * sx
    const b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * sx
    return a + (b - a) * sy
  }
}

function fbm(seed, u, v, octaves = 4) {
  let sum = 0
  let amp = 0.5
  for (let o = 0; o < octaves; o++) {
    sum += amp * NOISES[(seed + o) % NOISES.length](u, v)
    amp *= 0.5
  }
  return sum
}
const NOISES = [valueNoise(11, 4), valueNoise(12, 8), valueNoise(13, 16), valueNoise(14, 32), valueNoise(15, 64)]

/**
 * Erzeugt ein Texturset.
 * @param spec.height(u, v, px, py, rnd) → Höhe 0..1 (Details), Voxelkanten kommen automatisch dazu
 * @param spec.color(u, v, h, px, py)    → [r, g, b] 0..255
 * @param spec.rough(u, v, h)            → 0..1
 * @param spec.metal(u, v, h)            → 0..1
 */
function makeSet(spec) {
  const N = TEX_SIZE
  const heights = new Float32Array(N * N)
  const rnd = createRng(spec.seed ?? 1)
  const bevel = spec.bevel ?? 6
  const grid = spec.grid ?? VOX_PX
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const u = px / N
      const v = py / N
      let h = spec.height ? spec.height(u, v, px, py, rnd) : 0.5
      // Abgeschrägte Kanten jedes Voxels (der "Voxel-Look")
      if (grid) {
        const ex = Math.min(px % grid, grid - 1 - (px % grid))
        const ey = Math.min(py % grid, grid - 1 - (py % grid))
        const e = Math.min(ex, ey)
        if (e < bevel) h -= ((bevel - e) / bevel) ** 1.5 * (spec.bevelDepth ?? 0.35)
      }
      heights[py * N + px] = h
    }
  }

  const albedo = canvas()
  const normal = canvas()
  const rough = canvas()
  const actx = albedo.getContext('2d')
  const nctx = normal.getContext('2d')
  const rctx = rough.getContext('2d')
  const aImg = actx.createImageData(N, N)
  const nImg = nctx.createImageData(N, N)
  const rImg = rctx.createImageData(N, N)
  const strength = spec.normalStrength ?? 6
  const H = (x, y) => heights[((y + N) % N) * N + ((x + N) % N)]
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const i = (py * N + px) * 4
      const u = px / N
      const v = py / N
      const h = H(px, py)
      const [r, g, b] = spec.color(u, v, h, px, py)
      aImg.data[i] = clamp255(r)
      aImg.data[i + 1] = clamp255(g)
      aImg.data[i + 2] = clamp255(b)
      aImg.data[i + 3] = 255
      // Normale aus Sobel-Gradient der Höhe
      const dx = (H(px + 1, py - 1) + 2 * H(px + 1, py) + H(px + 1, py + 1) - H(px - 1, py - 1) - 2 * H(px - 1, py) - H(px - 1, py + 1)) * strength
      const dy = (H(px - 1, py + 1) + 2 * H(px, py + 1) + H(px + 1, py + 1) - H(px - 1, py - 1) - 2 * H(px, py - 1) - H(px + 1, py - 1)) * strength
      const len = Math.hypot(dx, dy, 1)
      nImg.data[i] = ((-dx / len) * 0.5 + 0.5) * 255
      nImg.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255
      nImg.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255
      nImg.data[i + 3] = 255
      rImg.data[i] = 255
      rImg.data[i + 1] = clamp255((spec.rough ? spec.rough(u, v, h) : 0.8) * 255)
      rImg.data[i + 2] = clamp255((spec.metal ? spec.metal(u, v, h) : 0) * 255)
      rImg.data[i + 3] = 255
    }
  }
  actx.putImageData(aImg, 0, 0)
  nctx.putImageData(nImg, 0, 0)
  rctx.putImageData(rImg, 0, 0)
  if (spec.paint) spec.paint(actx, N, rnd)

  const tex = (c, color) => {
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.generateMipmaps = true
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.anisotropy = 8
    return t
  }
  return { map: tex(albedo, true), normalMap: tex(normal, false), roughnessMap: tex(rough, false) }
}

const mix = (a, b, t) => a + (b - a) * t
const shade = (rgb, f) => [rgb[0] * f, rgb[1] * f, rgb[2] * f]
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255]

// ---------- Materialdefinitionen ----------
export const TEXTURE_SPECS = {
  // Betonboden: Platten (2 m) mit Fugen, Poren und Flecken
  floor: {
    seed: 3,
    bevel: 3,
    bevelDepth: 0.12,
    height: (u, v) => {
      const seam = Math.min(u % 1, v % 1) < 0.008 || Math.max(u % 1, v % 1) > 0.992 ? -0.4 : 0
      return 0.5 + (fbm(2, u, v) - 0.5) * 0.25 + seam + (NOISES[4](u * 3, v * 3) > 0.82 ? -0.15 : 0)
    },
    color: (u, v, h) => {
      const n = fbm(0, u, v)
      const base = [118, 116, 112]
      const stain = NOISES[1](u + 0.3, v) > 0.66 ? 0.85 : 1
      return shade(base, (0.78 + n * 0.4) * stain * (0.85 + h * 0.3))
    },
    rough: (u, v, h) => 0.82 + (1 - h) * 0.1 - (NOISES[1](u + 0.3, v) > 0.66 ? 0.15 : 0),
    metal: () => 0,
  },
  // Sichtbeton-Wand mit Schalungsporen
  wall: {
    seed: 4,
    height: (u, v) => 0.55 + (fbm(1, u * 2, v * 2) - 0.5) * 0.2 + (NOISES[3](u * 2, v * 2) > 0.85 ? -0.2 : 0),
    color: (u, v, h) => {
      const n = fbm(3, u, v)
      return shade([92, 98, 112], (0.8 + n * 0.35) * (0.8 + h * 0.4))
    },
    rough: () => 0.9,
    metal: () => 0,
  },
  // Riffelblech
  plate: {
    seed: 5,
    bevelDepth: 0.25,
    height: (u, v) => {
      const cu = (u * 16) % 1
      const cv = (v * 16 + ((Math.floor(u * 16) % 2) * 0.5)) % 1
      const d1 = Math.abs(cu - 0.5) + Math.abs(cv - 0.5) * 2.2
      return 0.45 + (d1 < 0.35 ? 0.25 : 0) + (fbm(4, u, v) - 0.5) * 0.08
    },
    color: (u, v, h) => {
      const n = fbm(5, u, v)
      const rust = NOISES[2](u, v) > 0.84 ? 1 : 0
      return rust ? [112, 82, 62] : shade([120, 126, 136], 0.75 + n * 0.35 + (h - 0.5) * 0.4)
    },
    rough: (u, v, h) => (NOISES[2](u, v) > 0.84 ? 0.85 : 0.38 + (1 - h) * 0.25),
    metal: (u, v) => (NOISES[2](u, v) > 0.84 ? 0.2 : 0.85),
  },
  // Container: Wellblech mit Lack, Kratzern und Rost an den Kanten
  container: (tint, seed) => ({
    seed,
    bevel: 4,
    bevelDepth: 0.2,
    height: (u) => 0.5 + Math.sin(u * Math.PI * 2 * 8) * 0.18,
    color: (u, v, h, px, py) => {
      const n = fbm(seed, u, v)
      const scratch = NOISES[4](u * 2, v) > 0.86
      const edge = Math.min(px % VOX_PX, py % VOX_PX) < 3
      if (scratch || (edge && NOISES[3](u, v) > 0.6)) return [128, 96, 72]
      return shade(tint, 0.82 + n * 0.3 + (h - 0.5) * 0.35)
    },
    rough: (u, v) => (NOISES[4](u * 2, v) > 0.86 ? 0.8 : 0.45 + fbm(seed + 1, u, v) * 0.15),
    metal: (u, v) => (NOISES[4](u * 2, v) > 0.86 ? 0.6 : 0.25),
  }),
  // Kiste: Holzplanken mit Rahmen
  crate: {
    seed: 7,
    grid: VOX_PX * 2, // eine Kiste = 1 m
    bevel: 10,
    bevelDepth: 0.5,
    height: (u, v) => {
      const lu = (u * 2) % 1
      const lv = (v * 2) % 1
      const frame = lu < 0.1 || lu > 0.9 || lv < 0.1 || lv > 0.9
      const diag = Math.abs(lu - lv) < 0.06
      const plank = Math.abs(((lv * 5) % 1) - 0.5) > 0.47 ? -0.12 : 0
      return frame || diag ? 0.75 : 0.45 + plank + (NOISES[3](u * 4, v) - 0.5) * 0.08
    },
    color: (u, v, h) => {
      const grain = NOISES[4](u, v * 6)
      const base = h > 0.7 ? [140, 96, 52] : [168, 120, 68]
      return shade(base, 0.75 + grain * 0.35)
    },
    rough: (u, v, h) => (h > 0.7 ? 0.6 : 0.75),
    metal: () => 0,
  },
  // Warnstreifen gelb/schwarz
  hazard: {
    seed: 8,
    height: (u, v) => 0.5 + (fbm(6, u, v) - 0.5) * 0.1,
    color: (u, v) => {
      const stripe = ((u + v) * 8) % 1 < 0.5
      const n = fbm(7, u, v)
      const worn = NOISES[3](u, v) > 0.72
      if (worn) return [70, 70, 72]
      return stripe ? shade([238, 184, 40], 0.85 + n * 0.25) : shade([28, 28, 30], 0.9 + n * 0.3)
    },
    rough: () => 0.55,
    metal: () => 0.1,
  },
  // Leuchtpaneele (Emissive kommt über das Material)
  glow: {
    seed: 9,
    bevelDepth: 0.5,
    height: (u, v) => 0.6,
    color: (u, v, h) => shade([255, 255, 255], 0.8 + h * 0.3),
    rough: () => 0.3,
    metal: () => 0,
  },
  // Dunkler Stahl mit Schrauben
  steel: {
    seed: 10,
    height: (u, v, px, py) => {
      const lx = (px % VOX_PX) / VOX_PX
      const ly = (py % VOX_PX) / VOX_PX
      const bolt = [0.15, 0.85].some((a) => [0.15, 0.85].some((b) => Math.hypot(lx - a, ly - b) < 0.05))
      return 0.5 + (bolt ? 0.35 : 0) + (fbm(8, u, v) - 0.5) * 0.06
    },
    color: (u, v, h) => {
      const n = fbm(9, u * 2, v * 2)
      return shade([104, 112, 128], 0.75 + n * 0.4 + (h - 0.5) * 0.5)
    },
    rough: (u, v) => 0.4 + fbm(10, u * 3, v * 3) * 0.25,
    metal: () => 0.6,
  },
  // Innenboden: helle Fliesen (0,5 m)
  tile: {
    seed: 11,
    bevel: 5,
    bevelDepth: 0.3,
    height: () => 0.6,
    color: (u, v, h, px, py) => {
      const t = (Math.floor(px / VOX_PX) + Math.floor(py / VOX_PX)) % 2
      const n = fbm(11, u, v)
      return shade(t ? [178, 182, 188] : [150, 156, 166], 0.85 + n * 0.25)
    },
    rough: (u, v) => 0.35 + fbm(12, u, v) * 0.2,
    metal: () => 0,
  },
}

// ---------- Vorstadt-Materialien ----------
const frac = (x) => x - Math.floor(x)

Object.assign(TEXTURE_SPECS, {
  grass: {
    seed: 31,
    bevel: 3,
    bevelDepth: 0.1,
    normalStrength: 4,
    height: (u, v) => 0.5 + (NOISES[4](u * 4, v * 4) - 0.5) * 0.5 + (fbm(31, u, v) - 0.5) * 0.2,
    color: (u, v, h) => {
      const n = fbm(32, u, v)
      const dry = NOISES[2](u, v) > 0.72 ? 1 : 0
      const base = dry ? [138, 150, 74] : [78, 142, 60]
      return shade(base, 0.72 + n * 0.35 + (h - 0.5) * 0.5)
    },
    rough: () => 0.95,
    metal: () => 0,
  },
  asphalt: {
    seed: 33,
    grid: 0, // durchgehende Fläche, keine Voxelkanten
    normalStrength: 3,
    height: (u, v) => 0.5 + (NOISES[4](u * 4, v * 4) - 0.5) * 0.3,
    color: (u, v) => {
      const n = fbm(34, u, v)
      const pebble = NOISES[4](u * 4 + 0.3, v * 4) > 0.8 ? 1.25 : 1
      const patch = NOISES[1](u, v) > 0.7 ? 0.82 : 1
      return shade([64, 66, 72], (0.8 + n * 0.3) * pebble * patch)
    },
    rough: () => 0.88,
    metal: () => 0,
  },
  sidewalk: {
    seed: 35,
    grid: VOX_PX * 2, // Platten à 1 m
    bevel: 4,
    bevelDepth: 0.3,
    height: (u, v) => 0.55 + (fbm(35, u, v) - 0.5) * 0.12,
    color: (u, v, h) => shade([178, 176, 168], 0.85 + fbm(36, u, v) * 0.22 + (h - 0.5) * 0.3),
    rough: () => 0.82,
    metal: () => 0,
  },
  roadLine: {
    seed: 37,
    grid: 0,
    height: (u, v) => 0.5 + (NOISES[4](u * 4, v * 4) - 0.5) * 0.2,
    color: (u, v) => (NOISES[3](u * 2, v * 2) > 0.78 ? [110, 110, 112] : shade([240, 238, 228], 0.92 + fbm(37, u, v) * 0.1)),
    rough: () => 0.7,
    metal: () => 0,
  },
  // Holzverkleidung: waagerechte überlappende Bretter (3 pro Voxel)
  siding: (tint, seed) => ({
    seed,
    bevel: 3,
    bevelDepth: 0.15,
    normalStrength: 5,
    height: (u, v) => 0.3 + frac(v * 12) * 0.5 + (NOISES[3](u, v * 2) - 0.5) * 0.04,
    color: (u, v, h) => {
      const grain = NOISES[4](u * 2, v * 4)
      return shade(tint, 0.82 + h * 0.22 + (grain - 0.5) * 0.06)
    },
    rough: () => 0.72,
    metal: () => 0,
  }),
  // Dachschindeln: versetzte Reihen
  roof: (tint, seed) => ({
    seed,
    bevel: 2,
    bevelDepth: 0.1,
    normalStrength: 6,
    height: (u, v) => {
      const row = Math.floor(v * 16)
      const cu = frac(u * 8 + (row % 2) * 0.5)
      return 0.3 + frac(v * 16) * 0.5 - (cu < 0.04 ? 0.25 : 0)
    },
    color: (u, v, h) => {
      const row = Math.floor(v * 16)
      const col = Math.floor(u * 8 + (row % 2) * 0.5)
      const vary = 0.85 + (((row * 31 + col * 17) % 11) / 11) * 0.25
      return shade(tint, vary * (0.75 + h * 0.4))
    },
    rough: () => 0.85,
    metal: () => 0,
  }),
  picket: {
    seed: 39,
    bevel: 3,
    bevelDepth: 0.2,
    height: (u) => (frac(u * 16) < 0.12 ? 0.25 : 0.6),
    color: (u, v, h) => shade([236, 232, 222], h < 0.4 ? 0.7 : 0.95 + fbm(39, u, v) * 0.06),
    rough: () => 0.6,
    metal: () => 0,
  },
  hedge: {
    seed: 41,
    grid: 0,
    normalStrength: 3,
    height: (u, v) => fbm(41, u * 2, v * 2) * 0.6 + NOISES[4](u * 4, v * 4) * 0.4,
    color: (u, v, h) => shade(h > 0.58 ? [85, 115, 62] : [61, 94, 50], 0.84 + h * 0.28),
    rough: () => 0.95,
    metal: () => 0,
  },
  canopy: {
    seed: 59,
    grid: 0,
    normalStrength: 1.6,
    height: (u, v) => .4 + .25 * NOISES[3](u, v),
    color: (u, v, h) => shade([248, 248, 240], .87 + .12 * h + .09 * fbm(59, u, v)),
    paint(ctx, size, rnd) {
      // Kurze, kantige Blattpaare; dieselbe Struktur trägt alle Herbstfarben.
      for (let i = 0; i < 640; i++) {
        const x = Math.floor(rnd() * size), y = Math.floor(rnd() * size)
        const length = 5 + Math.floor(rnd() * 10)
        ctx.fillStyle = rnd() < .5 ? 'rgba(43,45,30,.16)' : 'rgba(255,255,235,.25)'
        ctx.fillRect(x, y, length, 4)
        ctx.fillRect(x + 3, y - 3, length - 3, 4)
      }
    },
    rough: () => .94,
  },
  trunk: {
    seed: 43,
    bevelDepth: 0.2,
    height: (u, v) => 0.5 + (NOISES[4](u * 4, v) - 0.5) * 0.6,
    color: (u, v, h) => shade([108, 76, 50], 0.7 + h * 0.5),
    rough: () => 0.95,
    metal: () => 0,
  },
  glass: {
    seed: 45,
    bevel: 6,
    bevelDepth: 0.35,
    height: () => 0.6,
    color: (u, v) => shade([52, 86, 118], 0.9 + (frac(u + v) < 0.08 ? 0.5 : 0)),
    rough: () => 0.06,
    metal: () => 0.2,
  },
  carPaint: (tint, seed) => ({
    seed,
    bevel: 5,
    bevelDepth: 0.25,
    height: () => 0.6,
    color: (u, v, h) => shade(tint, 0.88 + h * 0.15 + (fbm(seed, u, v) - 0.5) * 0.04),
    rough: () => 0.22,
    metal: () => 0.35,
  }),
  wood: {
    seed: 47,
    bevel: 3,
    bevelDepth: 0.2,
    height: (u, v) => (frac(v * 8) < 0.05 ? 0.2 : 0.55 + (NOISES[4](u, v * 8) - 0.5) * 0.15),
    color: (u, v, h) => {
      const plank = Math.floor(v * 8)
      return shade([156, 108, 66], (0.78 + ((plank * 13) % 7) * 0.04) * (0.8 + h * 0.35) + (NOISES[4](u * 2, v * 8) - 0.5) * 0.1)
    },
    rough: () => 0.62,
    metal: () => 0,
  },
  water: {
    seed: 49,
    grid: 0,
    normalStrength: 3,
    height: (u, v) => 0.5 + Math.sin(u * Math.PI * 8 + Math.sin(v * Math.PI * 4) * 2) * 0.15,
    color: () => [62, 150, 196],
    rough: () => 0.05,
    metal: () => 0.1,
  },
  tire: {
    seed: 51,
    height: (u, v) => (frac(u * 16) < 0.3 ? 0.4 : 0.6),
    color: () => [34, 34, 38],
    rough: () => 0.9,
    metal: () => 0,
  },
})

const SET_FACTORIES = {
  floor: () => TEXTURE_SPECS.floor,
  wall: () => TEXTURE_SPECS.wall,
  plate: () => TEXTURE_SPECS.plate,
  containerGold: () => TEXTURE_SPECS.container(hex(0xd99a32), 21),
  containerBlue: () => TEXTURE_SPECS.container(hex(0x2f5fa8), 22),
  containerRed: () => TEXTURE_SPECS.container(hex(0xa8382f), 23),
  crate: () => TEXTURE_SPECS.crate,
  hazard: () => TEXTURE_SPECS.hazard,
  glow: () => TEXTURE_SPECS.glow,
  steel: () => TEXTURE_SPECS.steel,
  tile: () => TEXTURE_SPECS.tile,
  grass: () => TEXTURE_SPECS.grass,
  asphalt: () => TEXTURE_SPECS.asphalt,
  sidewalk: () => TEXTURE_SPECS.sidewalk,
  roadLine: () => TEXTURE_SPECS.roadLine,
  sidingMint: () => TEXTURE_SPECS.siding(hex(0x9fd9c2), 61),
  sidingSalmon: () => TEXTURE_SPECS.siding(hex(0xf2a28c), 62),
  sidingCream: () => TEXTURE_SPECS.siding(hex(0xf1e3bf), 63),
  sidingBlue: () => TEXTURE_SPECS.siding(hex(0x9cc0ea), 64),
  roofRed: () => TEXTURE_SPECS.roof(hex(0x9a4a3a), 65),
  roofGrey: () => TEXTURE_SPECS.roof(hex(0x5c6470), 66),
  picket: () => TEXTURE_SPECS.picket,
  hedge: () => TEXTURE_SPECS.hedge,
  canopy: () => TEXTURE_SPECS.canopy,
  trunk: () => TEXTURE_SPECS.trunk,
  glass: () => TEXTURE_SPECS.glass,
  carRed: () => TEXTURE_SPECS.carPaint(hex(0xd8473f), 71),
  carBlue: () => TEXTURE_SPECS.carPaint(hex(0x3f7fd8), 72),
  carYellow: () => TEXTURE_SPECS.carPaint(hex(0xf2c443), 73),
  wood: () => TEXTURE_SPECS.wood,
  water: () => TEXTURE_SPECS.water,
  tire: () => TEXTURE_SPECS.tire,
}

const cache = new Map()
/** Texturset eines Materials – wird erst beim ersten Gebrauch gemalt und dann wiederverwendet. */
export function getTextureSet(key) {
  if (!cache.has(key)) cache.set(key, makeSet(SET_FACTORIES[key]()))
  return cache.get(key)
}

/** Gibt den Grafikspeicher frei. Die Canvas-Bilder bleiben für den nächsten Start im Speicher. */
export function disposeWorldTextures() {
  for (const set of cache.values()) for (const t of Object.values(set)) t.dispose()
}

export { makeSet, mix }
