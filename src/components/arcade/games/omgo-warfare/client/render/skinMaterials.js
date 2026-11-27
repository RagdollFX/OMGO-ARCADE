// PBR-Materialien für Waffenskins: Farben, Metall/Matt, Muster-Texturen, Emissive-Masken und
// animierte Effekte für Legendary-Skins (rein optisch, keine Spielwerte).
import * as THREE from 'three'
import { createRng } from '../../shared/math.js'
import { getSkin, DEFAULT_SKIN } from '../../shared/skins.js'

const SIZE = 256
const patternCache = new Map()
const materialCache = new Map()
const animated = new Set()

const css = (hex) => `#${new THREE.Color(hex).getHexString()}`

/** Zeichnet ein Muster. emissive=true liefert die Leuchtmaske (weiß = leuchtet). */
function drawPattern(ctx, pattern, c1, c2, emissive) {
  const N = SIZE
  const rnd = createRng(pattern.length * 977 + 13)
  const A = emissive ? '#000' : css(c1)
  const B = emissive ? '#fff' : css(c2)
  ctx.fillStyle = A
  ctx.fillRect(0, 0, N, N)
  ctx.fillStyle = B
  ctx.strokeStyle = B
  switch (pattern) {
    case 'camo':
      // Pixel-Camo (passt zum Voxel-Stil)
      for (let i = 0; i < 70; i++) {
        const x = Math.floor(rnd() * 16) * 16
        const y = Math.floor(rnd() * 16) * 16
        const w = (1 + Math.floor(rnd() * 4)) * 16
        const h = (1 + Math.floor(rnd() * 3)) * 16
        ctx.globalAlpha = emissive ? 0 : 0.55 + rnd() * 0.45
        ctx.fillRect(x, y, w, h)
        ctx.fillRect(x - N, y, w, h)
        ctx.fillRect(x, y - N, w, h)
      }
      break
    case 'digital':
      for (let y = 0; y < N; y += 8) {
        for (let x = 0; x < N; x += 8) {
          if (rnd() < 0.32) {
            ctx.globalAlpha = 0.5 + rnd() * 0.5
            ctx.fillRect(x, y, 8, 8)
          }
        }
      }
      break
    case 'stripes':
      ctx.lineWidth = 22
      for (let i = -N; i < N * 2; i += 64) {
        ctx.beginPath()
        ctx.moveTo(i, 0)
        ctx.lineTo(i + N * 0.6, N)
        ctx.stroke()
      }
      break
    case 'hex': {
      ctx.lineWidth = emissive ? 3 : 4
      const r = 18
      const h = Math.sqrt(3) * r
      for (let row = -1; row < N / h + 1; row++) {
        for (let col = -1; col < N / (r * 1.5) + 1; col++) {
          const cx = col * r * 1.5
          const cy = row * h + (col % 2 ? h / 2 : 0)
          ctx.beginPath()
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k
            ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2))
          }
          ctx.closePath()
          ctx.stroke()
        }
      }
      break
    }
    case 'carbon':
      for (let y = 0; y < N; y += 16) {
        for (let x = 0; x < N; x += 16) {
          const g = ctx.createLinearGradient(x, y, x + 16, y + 16)
          const flip = ((x + y) / 16) % 2
          g.addColorStop(0, flip ? A : B)
          g.addColorStop(1, flip ? B : A)
          ctx.fillStyle = g
          ctx.fillRect(x, y, 16, 16)
        }
      }
      break
    case 'damascus':
      ctx.lineWidth = 3
      for (let i = 0; i < 40; i++) {
        ctx.globalAlpha = 0.5 + rnd() * 0.5
        ctx.beginPath()
        const y0 = i * 7
        for (let x = 0; x <= N; x += 8) ctx.lineTo(x, y0 + Math.sin(x * 0.04 + i * 0.7) * 14 + Math.sin(x * 0.11) * 4)
        ctx.stroke()
      }
      break
    case 'marble':
      ctx.lineWidth = 2
      for (let i = 0; i < 26; i++) {
        ctx.globalAlpha = 0.25 + rnd() * 0.6
        ctx.lineWidth = 1 + rnd() * 5
        ctx.beginPath()
        let x = rnd() * N
        let y = rnd() * N
        ctx.moveTo(x, y)
        for (let k = 0; k < 30; k++) {
          x += (rnd() - 0.3) * 22
          y += (rnd() - 0.5) * 22
          ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
      break
    case 'circuit':
      ctx.lineWidth = 3
      for (let i = 0; i < 36; i++) {
        let x = Math.floor(rnd() * 16) * 16
        let y = Math.floor(rnd() * 16) * 16
        ctx.beginPath()
        ctx.moveTo(x, y)
        for (let k = 0; k < 5; k++) {
          if (rnd() < 0.5) x += (rnd() < 0.5 ? -1 : 1) * 32
          else y += (rnd() < 0.5 ? -1 : 1) * 32
          ctx.lineTo(x, y)
        }
        ctx.stroke()
        ctx.fillRect(x - 4, y - 4, 8, 8)
      }
      break
    case 'gradient': {
      const g = ctx.createLinearGradient(0, 0, N, N)
      g.addColorStop(0, A)
      g.addColorStop(1, B)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, N, N)
      if (emissive) {
        ctx.fillStyle = '#000'
        for (let y = 0; y < N; y += 32) ctx.fillRect(0, y, N, 24)
      }
      break
    }
    case 'wood':
      // Wavy, tileable grain running along the length of the furniture.
      for (let y = 0; y < N; y += 3) {
        const phase = Math.PI * 2 * Math.sin(y * Math.PI * 2 / N)
        ctx.globalAlpha = 0.18 + rnd() * 0.38
        ctx.lineWidth = 0.75 + rnd() * 2.5
        ctx.beginPath()
        for (const offset of [-N, 0, N]) {
          for (let x = 0; x <= N; x += 4) {
            const wave = x * Math.PI * 2 / N
            const v = y + offset + 4 * Math.sin(wave + phase) + 1.8 * Math.sin(2 * wave - phase)
            if (x === 0) ctx.moveTo(x, v)
            else ctx.lineTo(x, v)
          }
        }
        ctx.stroke()
      }
      break
    case 'checker':
      for (let y = 0; y < N; y += 32) for (let x = 0; x < N; x += 32) if (((x + y) / 32) % 2) ctx.fillRect(x, y, 32, 32)
      break
    default:
  }
  ctx.globalAlpha = 1
}

function patternTexture(pattern, c1, c2, emissive) {
  const key = `${pattern}|${c1}|${c2}|${emissive ? 1 : 0}`
  if (patternCache.has(key)) return patternCache.get(key)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  drawPattern(canvas.getContext('2d'), pattern, c1, c2, emissive)
  const t = new THREE.CanvasTexture(canvas)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = emissive ? THREE.NoColorSpace : THREE.SRGBColorSpace
  t.anisotropy = 4
  patternCache.set(key, t)
  return t
}

function partMaterial(def, fallback, fx) {
  const d = { ...fallback, ...def }
  const params = {
    color: d.pattern ? 0xffffff : d.color,
    metalness: d.metal ?? 0.5,
    roughness: d.rough ?? 0.5,
    envMapIntensity: 1.2,
  }
  if (d.pattern) params.map = patternTexture(d.pattern, d.color, d.color2 ?? d.color, false)
  if (d.emissive) {
    params.emissive = d.emissive
    params.emissiveIntensity = 1.6
    if (d.pattern && ['circuit', 'hex', 'gradient', 'marble', 'stripes'].includes(d.pattern)) {
      params.emissiveMap = patternTexture(d.pattern, d.color, d.color2 ?? d.color, true)
    }
  }
  if (fx === 'rainbow') {
    params.iridescence = 1
    params.iridescenceIOR = 1.6
    params.iridescenceThicknessRange = [200, 900]
  }
  if (d.metal >= 0.9 && d.rough <= 0.2) params.clearcoat = 0.6
  return new THREE.MeshPhysicalMaterial(params)
}

/**
 * Materialien eines Skins: { body, accent, metal, glow, fx }. Werden zwischengespeichert und
 * von Ansichtsmodell, Spielfiguren und Vorschau gemeinsam genutzt.
 */
export function getSkinMaterials(skinId, weapon) {
  const skin = getSkin(skinId, weapon)
  const key = `${skin.id}|${weapon}`
  if (materialCache.has(key)) return materialCache.get(key)
  const base = DEFAULT_SKIN.mat
  const m = skin.mat
  const glowColor = (m.glow ?? base.glow).color
  const set = {
    skin,
    body: partMaterial(m.body, base.body, skin.fx),
    accent: partMaterial(m.accent ?? base.accent, base.accent),
    metal: new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.9, roughness: 0.32, envMapIntensity: 1.2 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(glowColor).multiplyScalar(2.2), toneMapped: false }),
    fx: skin.fx ?? null,
  }
  if (set.fx) animated.add(set)
  materialCache.set(key, set)
  return set
}

const tmpColor = new THREE.Color()
/** Animiert Legendary-Effekte. Einmal pro Frame aufrufen. */
export function updateSkinEffects(time) {
  for (const set of animated) {
    switch (set.fx) {
      case 'pulse': {
        const k = 0.5 + 0.5 * Math.sin(time * 3)
        set.glow.color.set(set.skin.mat.glow.color).multiplyScalar(1.6 + k * 2.2)
        set.body.emissive.set(set.skin.mat.glow.color)
        set.body.emissiveIntensity = 0.04 + k * 0.1
        break
      }
      case 'rainbow':
        tmpColor.setHSL((time * 0.12) % 1, 0.9, 0.6)
        set.glow.color.copy(tmpColor).multiplyScalar(2.6)
        set.body.iridescenceThicknessRange = [200 + Math.sin(time) * 120, 900 + Math.cos(time * 0.7) * 200]
        break
      case 'sparkle':
        set.body.emissiveIntensity = 1.2 + Math.max(0, Math.sin(time * 9) * Math.sin(time * 5.3)) * 2.5
        if (set.body.map) set.body.map.offset.set(time * 0.01, 0)
        break
      case 'flow':
        if (set.body.emissiveMap) set.body.emissiveMap.offset.set(0, -time * 0.25)
        if (set.body.map) set.body.map.offset.set(0, -time * 0.05)
        set.body.emissiveIntensity = 1.4 + Math.sin(time * 4) * 0.4
        break
      default:
    }
  }
}

/** Gibt die Grafikressourcen frei (CPU-Daten bleiben für den nächsten Start im Cache). */
export function disposeSkinMaterials() {
  for (const set of materialCache.values()) {
    for (const k of ['body', 'accent', 'metal', 'glow']) set[k].dispose()
  }
  for (const t of patternCache.values()) t.dispose()
}
