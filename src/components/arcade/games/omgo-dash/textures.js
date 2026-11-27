// Prozedurale PBR-Texturen für OMGO-DASH. Jede Oberfläche entsteht aus einer kachelbaren Höhenkarte:
// daraus werden Bump-, Normal- und Roughness-Map abgeleitet. So braucht das Spiel keine Bilddateien.
import * as THREE from 'three'
import logoSvg from '../../../../img/logo.svg?raw'

// ---------- Rauschen ----------
function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Kachelbares Value-Noise mit mehreren Oktaven, Werte 0..1
function createFbm(seed, baseCells = 8, octaves = 4) {
  const random = seededRandom(seed)
  const grids = []
  for (let o = 0; o < octaves; o++) {
    const cells = baseCells * 2 ** o
    grids.push({ cells, values: Float32Array.from({ length: cells * cells }, random) })
  }
  const smooth = (t) => t * t * (3 - 2 * t)

  return (u, v) => {
    let sum = 0
    let amp = 1
    let norm = 0
    for (const { cells, values } of grids) {
      const x = u * cells
      const y = v * cells
      const x0 = Math.floor(x)
      const y0 = Math.floor(y)
      const fx = smooth(x - x0)
      const fy = smooth(y - y0)
      const at = (ix, iy) => values[((iy % cells) + cells) % cells * cells + (((ix % cells) + cells) % cells)]
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx
      sum += (a + (b - a) * fy) * amp
      norm += amp
      amp *= 0.5
    }
    return sum / norm
  }
}

// ---------- Maps aus einer Höhenkarte ----------
function dataTexture(size, fill, colorSpace = THREE.NoColorSpace) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(size, size)
  fill(image.data)
  ctx.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = colorSpace
  texture.anisotropy = 8
  return texture
}

/**
 * Erzeugt Bump-, Normal- und Roughness-Map.
 * height(u, v) → 0..1, roughness(u, v, h) → 0..1, strength = Stärke der Normalen.
 */
function createSurface({ size = 256, height, roughness, strength = 2 }) {
  const h = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) h[y * size + x] = height(x / size, y / size)
  }
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)]

  const bumpMap = dataTexture(size, (d) => {
    for (let i = 0; i < h.length; i++) {
      const value = h[i] * 255
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = value
      d[i * 4 + 3] = 255
    }
  })

  const normalMap = dataTexture(size, (d) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * strength
        const dy = (at(x, y + 1) - at(x, y - 1)) * strength
        const len = Math.hypot(dx, dy, 1)
        const i = (y * size + x) * 4
        d[i] = (-dx / len * 0.5 + 0.5) * 255
        d[i + 1] = (dy / len * 0.5 + 0.5) * 255
        d[i + 2] = (1 / len * 0.5 + 0.5) * 255
        d[i + 3] = 255
      }
    }
  })

  const roughnessMap = dataTexture(size, (d) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        const value = Math.min(1, Math.max(0, roughness(x / size, y / size, h[i]))) * 255
        d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = value
        d[i * 4 + 3] = 255
      }
    }
  })

  return { bumpMap, normalMap, roughnessMap }
}

// ---------- Oberflächen ----------

// Boden: Metallplatten mit Fugen und gebürsteten Streifen
export function groundSurface() {
  const fine = createFbm(11, 32, 3)
  const coarse = createFbm(12, 4, 3)
  const brush = createFbm(13, 2, 1)
  return createSurface({
    size: 512,
    strength: 6,
    height: (u, v) => {
      const gx = Math.min(u % 0.5, 0.5 - (u % 0.5)) * 2
      const gy = Math.min(v % 0.5, 0.5 - (v % 0.5)) * 2
      const groove = Math.min(1, Math.min(gx, gy) * 40)
      const streak = brush(u * 0.05, v * 40) * 0.15
      return groove * (0.75 + fine(u, v) * 0.15 + streak)
    },
    roughness: (u, v, h) => 0.18 + coarse(u, v) * 0.35 + (h < 0.5 ? 0.4 : 0),
  })
}

// Blöcke: Paneel mit Fase, Nieten und Kratzern
export function panelSurface() {
  const fine = createFbm(21, 24, 4)
  const smudge = createFbm(22, 3, 3)
  const scratchRandom = seededRandom(23)
  const scratches = Array.from({ length: 14 }, () => ({
    x: scratchRandom(),
    y: scratchRandom(),
    angle: scratchRandom() * Math.PI,
    length: 0.1 + scratchRandom() * 0.3,
  }))
  const rivets = [
    [0.12, 0.12],
    [0.88, 0.12],
    [0.12, 0.88],
    [0.88, 0.88],
  ]
  const scratchAt = (u, v) => {
    for (const s of scratches) {
      const dx = u - s.x
      const dy = v - s.y
      const along = dx * Math.cos(s.angle) + dy * Math.sin(s.angle)
      const across = -dx * Math.sin(s.angle) + dy * Math.cos(s.angle)
      if (Math.abs(along) < s.length / 2 && Math.abs(across) < 0.0025) return 1
    }
    return 0
  }
  return createSurface({
    size: 256,
    strength: 5,
    height: (u, v) => {
      const edge = Math.min(u, v, 1 - u, 1 - v)
      const bevel = Math.min(1, edge / 0.06)
      let rivet = 0
      for (const [rx, ry] of rivets) {
        const d = Math.hypot(u - rx, v - ry)
        if (d < 0.035) rivet = Math.max(rivet, Math.sqrt(1 - (d / 0.035) ** 2) * 0.3)
      }
      return bevel * 0.7 + rivet + fine(u, v) * 0.06 - scratchAt(u, v) * 0.15
    },
    roughness: (u, v) => 0.12 + smudge(u, v) * 0.4 + scratchAt(u, v) * 0.4,
  })
}

// Spikes: gehämmertes Goldmetall
export function hammeredSurface() {
  const dents = createFbm(31, 10, 2)
  const fine = createFbm(32, 48, 2)
  return createSurface({
    size: 256,
    strength: 4,
    height: (u, v) => dents(u, v) * 0.8 + fine(u, v) * 0.2,
    roughness: (u, v, h) => 0.15 + (1 - h) * 0.3,
  })
}

// Spielfigur: feine Lackstruktur unter dem Klarlack
export function lacquerSurface() {
  const fine = createFbm(41, 64, 2)
  const blotch = createFbm(42, 4, 3)
  return createSurface({
    size: 256,
    strength: 1.2,
    height: (u, v) => fine(u, v),
    roughness: (u, v) => 0.25 + blotch(u, v) * 0.25,
  })
}

// Farbtextur der Spielfigur: OMG-Logo auf blauem Verlauf mit gelbem Rand
export function logoTexture() {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')

  const gradient = ctx.createLinearGradient(0, size, size, 0)
  gradient.addColorStop(0, '#1f56a8')
  gradient.addColorStop(1, '#4b3fbf')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = '#ffc547'
  ctx.lineWidth = size * 0.07
  ctx.strokeRect(0, 0, size, size)

  const paths = [...logoSvg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1])
  const scale = (size * 0.78) / 90
  ctx.save()
  ctx.translate(size / 2, size / 2)
  ctx.scale(scale, scale)
  ctx.translate(-45, -22.5)
  ctx.fillStyle = '#fff'
  ctx.fill(new Path2D(paths[1]))
  ctx.beginPath()
  ctx.arc(22.645, 22.47, 5.705, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
