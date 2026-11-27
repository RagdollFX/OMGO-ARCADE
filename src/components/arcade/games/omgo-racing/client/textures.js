// Prozedurale Texturen (Canvas) für PBR-Materialien: Farbe, Normal Map (aus Höhenbild), Roughness.
// Keine Bilddateien – alles wird beim Laden einer Strecke erzeugt und beim Verlassen freigegeben.
import * as THREE from 'three'
import { createRng } from '../shared/math.js'

function canvas(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  return c
}

/** Normal Map aus einem Graustufen-Höhenbild (Sobel). */
export function normalFromHeight(heightCanvas, strength = 2) {
  const w = heightCanvas.width
  const h = heightCanvas.height
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data
  const out = canvas(w)
  const ctx = out.getContext('2d')
  const img = ctx.createImageData(w, h)
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x - 1, y) - H(x - 1, y + 1)) * strength
      const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x, y - 1) - H(x + 1, y - 1)) * strength
      const l = Math.hypot(dx, dy, 1)
      const i = (y * w + x) * 4
      img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255
      img.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255
      img.data[i + 2] = (1 / l) * 255
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return out
}

function tex(c, { repeat = [1, 1], srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat[0], repeat[1])
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = aniso
  t.needsUpdate = true
  return t
}

/** Asphalt/Fahrbahn: Körnung, Risse, Mittellinie und Fahrbahnränder sind Teil der Textur (u quer, v längs). */
export function roadTextures(theme, seed = 1, surface = 'road') {
  const S = 256
  const rng = createRng(seed)
  const color = canvas(S)
  const height = canvas(S)
  const rough = canvas(S)
  const c = color.getContext('2d')
  const hgt = height.getContext('2d')
  const r = rough.getContext('2d')
  c.fillStyle = surface === 'bridge' ? '#947250' : surface === 'dirt' ? '#ad8150' : theme.road.base
  c.fillRect(0, 0, S, S)
  hgt.fillStyle = '#808080'
  hgt.fillRect(0, 0, S, S)
  r.fillStyle = theme.night ? '#404040' : '#c8c8c8'
  r.fillRect(0, 0, S, S)
  // Körnung (Voxel-Kacheln: kleine Quadrate)
  for (let i = 0; i < 1400; i++) {
    const x = Math.floor(rng() * S / 4) * 4
    const y = Math.floor(rng() * S / 4) * 4
    const v = rng()
    c.fillStyle = `rgba(${v < 0.5 ? '26,17,12' : '255,234,197'},${0.025 + rng() * 0.085})`
    c.fillRect(x, y, 2 + Math.floor(rng() * 3), 3 + Math.floor(rng() * 5))
    hgt.fillStyle = `rgba(${v < 0.5 ? '0,0,0' : '255,255,255'},${0.12 + rng() * 0.18})`
    hgt.fillRect(x, y, 4, 4)
  }
  // Pfützen-/Glanzflecken (Roughness)
  for (let i = 0; i < (theme.night ? 26 : 10); i++) {
    const x = rng() * S
    const y = rng() * S
    const rad = 8 + rng() * 26
    const g = r.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(0, theme.night ? 'rgba(0,0,0,0.7)' : 'rgba(155,146,130,0.32)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    r.fillStyle = g
    r.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  // Risse
  hgt.strokeStyle = 'rgba(0,0,0,0.7)'
  c.strokeStyle = 'rgba(0,0,0,0.12)'
  for (let i = 0; i < 2; i++) {
    let x = rng() * S
    let y = rng() * S
    hgt.beginPath()
    c.beginPath()
    hgt.moveTo(x, y)
    c.moveTo(x, y)
    for (let k = 0; k < 6; k++) {
      x += (rng() - 0.5) * 30
      y += rng() * 20
      hgt.lineTo(x, y)
      c.lineTo(x, y)
    }
    hgt.stroke()
    c.stroke()
  }
  if (surface === 'bridge') {
    for (let y = 0; y < S; y += 12) {
      c.fillStyle = 'rgba(39,29,24,.6)'
      c.fillRect(0, y, S, 1.5)
      for (let k = 0; k < 12; k++) {
        c.fillStyle = 'rgba(255,212,157,.13)'
        c.fillRect(rng() * S, y + 2 + rng() * 8, 6 + rng() * 45, 1)
      }
    }
  }
  // Rubber in the two wheel paths catches grazing light on night asphalt.
  for (const lane of [0.22, 0.35, 0.65, 0.78]) {
    const x = S * lane
    const band = c.createLinearGradient(x - 10, 0, x + 10, 0)
    band.addColorStop(0, 'rgba(0,0,0,0)')
    band.addColorStop(0.5, 'rgba(32,21,20,0.17)')
    band.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = band
    c.fillRect(x - 10, 0, 20, S)
  }
  if (surface === 'road') {
    c.fillStyle = theme.night ? theme.road.line : '#eee8d7'
    c.fillRect(3, 0, 3, S)
    c.fillRect(S - 6, 0, 3, S)
    c.fillStyle = theme.road.line
    c.fillRect(S / 2 - 1.6, 12, 3.2, S * 0.53)
  }
  r.fillStyle = '#b0b0b0'
  r.fillRect(10, 0, 6, S)
  r.fillRect(S - 16, 0, 6, S)
  const map = tex(color)
  const normalMap = tex(normalFromHeight(height, 2.2), { srgb: false })
  const roughnessMap = tex(rough, { srgb: false })
  return { map, normalMap, roughnessMap }
}

/** Allgemeine Voxel-Oberfläche (Gras, Fels, Sand, Beton …): Kachelmuster mit Höhenvariation. */
export function blockTextures(base, { seed = 2, size = 128, cells = 8, contrast = 0.12, bumps = 1.6, roughness = 0.85 } = {}) {
  const rng = createRng(seed)
  const color = canvas(size)
  const height = canvas(size)
  const c = color.getContext('2d')
  const h = height.getContext('2d')
  c.fillStyle = base
  c.fillRect(0, 0, size, size)
  h.fillStyle = '#808080'
  h.fillRect(0, 0, size, size)
  const cs = size / cells
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const v = (rng() - 0.5) * 2
      c.fillStyle = v > 0 ? `rgba(255,255,255,${v * contrast})` : `rgba(0,0,0,${-v * contrast})`
      c.fillRect(x * cs, y * cs, cs, cs)
      const hv = 128 + v * 40
      h.fillStyle = `rgb(${hv},${hv},${hv})`
      h.fillRect(x * cs + 1, y * cs + 1, cs - 2, cs - 2)
      // feine Körnung
      for (let k = 0; k < 4; k++) {
        c.fillStyle = `rgba(0,0,0,${rng() * 0.08})`
        c.fillRect(x * cs + rng() * cs, y * cs + rng() * cs, 2, 2)
      }
    }
  }
  // Fugen
  h.fillStyle = 'rgba(0,0,0,0.6)'
  for (let i = 0; i <= cells; i++) {
    h.fillRect(i * cs - 1, 0, 2, size)
    h.fillRect(0, i * cs - 1, size, 2)
  }
  const map = tex(color)
  const normalMap = tex(normalFromHeight(height, bumps), { srgb: false })
  return { map, normalMap, roughness }
}

/** Werbetafel mit eigenem (Fantasie-)Schriftzug. */
export function billboardTexture(text, colorA, colorB, seed = 1, W = 256) {
  const H = 128
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, colorA)
  g.addColorStop(1, colorB)
  ctx.fillStyle = '#0b0b14'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = g
  ctx.lineWidth = 8
  ctx.strokeRect(6, 6, W - 12, H - 12)
  ctx.fillStyle = g
  ctx.font = '44px "Press Start Compact", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, W / 2, H / 2 + 2)
  const rng = createRng(seed)
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rng() * 0.15})`
    ctx.fillRect(rng() * W, rng() * H, 4, 4)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Boost-Pad: Pfeile, im Material per offset animiert. */
export function arrowTexture(colorA = '#ffb21e', colorB = '#ff4fd8') {
  const S = 128
  const c = canvas(S)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#1b0f2a'
  ctx.fillRect(0, 0, S, S)
  const g = ctx.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0, colorA)
  g.addColorStop(1, colorB)
  ctx.fillStyle = g
  for (let k = 0; k < 2; k++) {
    const y = k * 64
    ctx.beginPath()
    ctx.moveTo(16, y + 50)
    ctx.lineTo(64, y + 12)
    ctx.lineTo(112, y + 50)
    ctx.lineTo(112, y + 62)
    ctx.lineTo(64, y + 26)
    ctx.lineTo(16, y + 62)
    ctx.closePath()
    ctx.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Item-Box: Fragezeichen auf Glas. */
export function itemBoxTexture() {
  const S = 128
  const c = canvas(S)
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, S, S)
  g.addColorStop(0, '#ddffff')
  g.addColorStop(0.45, '#49d8ff')
  g.addColorStop(1, '#2568b9')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  ctx.fillStyle = '#2673a1'
  ctx.fillRect(6, 10, S - 12, S - 20)
  ctx.fillStyle = '#fff'
  ctx.font = '84px "Press Start Compact", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('?', S / 2, S / 2 + 4)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Lackierung: Muster + Dekoration als Textur für die Karosserie (u/v über die Box-Seiten). */
const paintCache = new Map()
export function paintTexture(body, decal) {
  const key = JSON.stringify([body.paint, body.paint2, body.pattern, decal.style, decal.color, decal.color2])
  if (paintCache.has(key)) return paintCache.get(key)
  const S = 128
  const c = canvas(S)
  const ctx = c.getContext('2d')
  const rng = createRng(7)
  ctx.fillStyle = body.paint
  ctx.fillRect(0, 0, S, S)
  ctx.fillStyle = body.paint2
  switch (body.pattern) {
    case 'stripe':
      ctx.fillRect(S * 0.42, 0, S * 0.16, S)
      break
    case 'twin':
      ctx.fillRect(S * 0.3, 0, S * 0.12, S)
      ctx.fillRect(S * 0.58, 0, S * 0.12, S)
      break
    case 'split':
      ctx.fillRect(0, S / 2, S, S / 2)
      break
    case 'camo':
      for (let i = 0; i < 14; i++) ctx.fillRect(Math.floor(rng() * 8) * 16, Math.floor(rng() * 8) * 16, 16 + rng() * 32, 16)
      break
    case 'carbon':
      for (let y = 0; y < S; y += 8) for (let x = 0; x < S; x += 8) if (((x + y) / 8) % 2 === 0) ctx.fillRect(x, y, 8, 8)
      break
    case 'grid':
      for (let i = 0; i < S; i += 16) {
        ctx.fillRect(i, 0, 2, S)
        ctx.fillRect(0, i, S, 2)
      }
      break
    case 'stars':
      for (let i = 0; i < 40; i++) ctx.fillRect(Math.floor(rng() * 32) * 4, Math.floor(rng() * 32) * 4, 4, 4)
      break
    default:
  }
  // Dekoration
  ctx.fillStyle = decal.color
  switch (decal.style) {
    case 'number':
      ctx.beginPath()
      ctx.arc(S / 2, S / 2, 22, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = decal.color2
      ctx.font = '30px "Press Start Compact", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('7', S / 2, S / 2 + 1)
      break
    case 'checker':
      for (let y = 0; y < 3; y++) for (let x = 0; x < S / 12; x++) {
        ctx.fillStyle = (x + y) % 2 ? decal.color : decal.color2
        ctx.fillRect(x * 12, S - 36 + y * 12, 12, 12)
      }
      break
    case 'dots':
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = i % 2 ? decal.color : decal.color2
        ctx.fillRect(12 + (i % 5) * 22, 16 + Math.floor(i / 5) * 80, 10, 10)
      }
      break
    case 'flames':
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? decal.color : decal.color2
        ctx.beginPath()
        ctx.moveTo(i * 22, S)
        ctx.lineTo(i * 22 + 11, S - 50 - rng() * 30)
        ctx.lineTo(i * 22 + 22, S)
        ctx.fill()
      }
      break
    case 'bolt':
      ctx.beginPath()
      ctx.moveTo(70, 10)
      ctx.lineTo(40, 70)
      ctx.lineTo(62, 70)
      ctx.lineTo(50, 120)
      ctx.lineTo(92, 50)
      ctx.lineTo(70, 50)
      ctx.closePath()
      ctx.fill()
      break
    case 'tribal':
      ctx.lineWidth = 8
      ctx.strokeStyle = decal.color
      ctx.beginPath()
      ctx.moveTo(10, 100)
      ctx.bezierCurveTo(40, 20, 90, 120, 120, 30)
      ctx.stroke()
      ctx.strokeStyle = decal.color2
      ctx.lineWidth = 3
      ctx.stroke()
      break
    case 'crown':
      ctx.beginPath()
      ctx.moveTo(30, 90)
      ctx.lineTo(30, 50)
      ctx.lineTo(48, 68)
      ctx.lineTo(64, 40)
      ctx.lineTo(80, 68)
      ctx.lineTo(98, 50)
      ctx.lineTo(98, 90)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = decal.color2
      ctx.fillRect(58, 74, 12, 10)
      break
    default:
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = THREE.NearestFilter
  paintCache.set(key, t)
  return t
}

export function clearPaintCache() {
  for (const t of paintCache.values()) t.dispose()
  paintCache.clear()
}
