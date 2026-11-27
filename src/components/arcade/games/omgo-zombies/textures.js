// OMGO ZOMBIES: alle Texturen werden zur Laufzeit auf Canvas gemalt, das Spiel braucht keine Bilddateien.
import * as THREE from 'three'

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

function canvasTexture(size, draw, { repeat = true, color = true, height = size } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = height
  const ctx = canvas.getContext('2d')
  draw(ctx, size, height)
  const texture = new THREE.CanvasTexture(canvas)
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.anisotropy = 8
  return texture
}

// Körniges Rauschen über die ganze Fläche
function speckle(ctx, size, height, random, count, alpha) {
  for (let i = 0; i < count; i++) {
    const v = random() < 0.5 ? 0 : 255
    ctx.fillStyle = `rgba(${v},${v},${v},${random() * alpha})`
    ctx.fillRect(random() * size, random() * height, 1 + random() * 2, 1 + random() * 2)
  }
}

function crack(ctx, random, x, y, length) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  let angle = random() * Math.PI * 2
  for (let i = 0; i < length; i++) {
    angle += (random() - 0.5) * 1.2
    x += Math.cos(angle) * 9
    y += Math.sin(angle) * 9
    ctx.lineTo(x, y)
  }
  ctx.stroke()
}

// Arena-Boden: Betonplatten 2x2 mit Fugen, Rissen und Flecken (eine Textur = 4x4 Kacheln)
export function concreteTexture() {
  const random = seededRandom(5)
  return canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = '#2a2838'
    ctx.fillRect(0, 0, size, size)
    const tile = size / 2
    for (let ty = 0; ty < 2; ty++) {
      for (let tx = 0; tx < 2; tx++) {
        const shade = 38 + random() * 14
        ctx.fillStyle = `rgb(${shade},${shade - 2},${shade + 12})`
        ctx.fillRect(tx * tile + 3, ty * tile + 3, tile - 6, tile - 6)
      }
    }
    // Ölflecken und Schmutz
    for (let i = 0; i < 14; i++) {
      const x = random() * size
      const y = random() * size
      const r = 10 + random() * 50
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, `rgba(10,8,20,${0.25 + random() * 0.3})`)
      g.addColorStop(1, 'rgba(10,8,20,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    speckle(ctx, size, size, random, 9000, 0.12)
    ctx.strokeStyle = 'rgba(8,6,16,0.75)'
    ctx.lineWidth = 1.5
    for (let i = 0; i < 6; i++) crack(ctx, random, random() * size, random() * size, 6 + random() * 10)
    // Fugen
    ctx.fillStyle = '#14121e'
    ctx.fillRect(0, 0, size, 3)
    ctx.fillRect(0, tile - 3, size, 6)
    ctx.fillRect(0, 0, 3, size)
    ctx.fillRect(tile - 3, 0, 6, size)
  })
}

// Asphalt außerhalb des Zauns
export function asphaltTexture() {
  const random = seededRandom(9)
  return canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = '#1a1726'
    ctx.fillRect(0, 0, size, size)
    speckle(ctx, size, size, random, 6000, 0.18)
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'
    for (let i = 0; i < 3; i++) crack(ctx, random, random() * size, random() * size, 8)
  })
}

// Gelb-schwarze Warnstreifen für Absperrungen
export function hazardTexture() {
  const random = seededRandom(17)
  return canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = '#e8b21c'
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = '#16141c'
    for (let i = -2; i < 4; i++) {
      ctx.beginPath()
      ctx.moveTo(i * 128, size)
      ctx.lineTo(i * 128 + 64, size)
      ctx.lineTo(i * 128 + 64 + size, 0)
      ctx.lineTo(i * 128 + size, 0)
      ctx.fill()
    }
    // Abgenutzt: Beton schaut durch
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(90,88,100,${0.3 + random() * 0.5})`
      ctx.beginPath()
      ctx.ellipse(random() * size, random() * size, 2 + random() * 14, 2 + random() * 6, random() * 3, 0, Math.PI * 2)
      ctx.fill()
    }
    speckle(ctx, size, size, random, 3000, 0.2)
  })
}

// Beton für Oberseiten und Blöcke
export function concreteBlockTexture() {
  const random = seededRandom(21)
  return canvasTexture(128, (ctx, size) => {
    ctx.fillStyle = '#5a5868'
    ctx.fillRect(0, 0, size, size)
    speckle(ctx, size, size, random, 2500, 0.25)
  })
}

// Maschendrahtzaun, transparent zwischen den Drähten
export function chainLinkTexture() {
  return canvasTexture(128, (ctx, size) => {
    ctx.clearRect(0, 0, size, size)
    ctx.strokeStyle = '#9aa3c4'
    ctx.lineWidth = 3
    const step = size / 4
    for (let i = -4; i < 8; i++) {
      ctx.beginPath()
      ctx.moveTo(i * step, 0)
      ctx.lineTo(i * step + size, size)
      ctx.moveTo(i * step + size, 0)
      ctx.lineTo(i * step, size)
      ctx.stroke()
    }
  })
}

// Militärkiste mit Brettern und Schablonenschrift
export function crateTexture() {
  const random = seededRandom(33)
  return canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = '#3d4a2a'
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 5; i++) {
      const shade = 52 + random() * 16
      ctx.fillStyle = `rgb(${shade},${shade + 14},${shade - 14})`
      ctx.fillRect(14, 14 + i * 46, size - 28, 42)
    }
    ctx.fillStyle = '#2a3320'
    ctx.fillRect(0, 0, size, 14)
    ctx.fillRect(0, size - 14, size, 14)
    ctx.fillRect(0, 0, 14, size)
    ctx.fillRect(size - 14, 0, 14, size)
    ctx.fillStyle = 'rgba(232,178,28,0.85)'
    ctx.font = '44px "Press Start Compact", monospace'
    ctx.textAlign = 'center'
    ctx.fillText('OMG', size / 2, size / 2 + 4)
    ctx.font = '20px "Press Start Compact", monospace'
    ctx.fillText('AMMO', size / 2, size / 2 + 34)
    speckle(ctx, size, size, random, 3000, 0.2)
  })
}

// Warnschild mit Biohazard-Symbol
export function biohazardTexture() {
  const random = seededRandom(41)
  return canvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = '#d9a417'
      ctx.fillRect(0, 0, size, size)
      ctx.strokeStyle = '#1a1410'
      ctx.lineWidth = 10
      ctx.strokeRect(14, 14, size - 28, size - 28)
      const cx = size / 2
      const cy = size / 2 + 6
      ctx.fillStyle = '#1a1410'
      // Drei Sicheln um einen Ring
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 3
        const x = cx + Math.cos(a) * 40
        const y = cy + Math.sin(a) * 40
        ctx.beginPath()
        ctx.arc(x, y, 44, 0, Math.PI * 2)
        ctx.fill()
        ctx.save()
        ctx.globalCompositeOperation = 'destination-out'
        ctx.beginPath()
        ctx.arc(cx + Math.cos(a) * 54, cy + Math.sin(a) * 54, 30, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      ctx.save()
      ctx.globalCompositeOperation = 'destination-out'
      ctx.beginPath()
      ctx.arc(cx, cy, 16, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#d9a417'
      ctx.fillRect(0, 0, size, size)
      ctx.globalCompositeOperation = 'source-over'
      ctx.lineWidth = 7
      ctx.beginPath()
      ctx.arc(cx, cy, 36, 0, Math.PI * 2)
      ctx.stroke()
      // Rost
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = `rgba(120,50,20,${random() * 0.45})`
        ctx.beginPath()
        ctx.arc(random() * size, random() * size, 2 + random() * 10, 0, Math.PI * 2)
        ctx.fill()
      }
    },
    { repeat: false },
  )
}

// Fenster der Häuser hinter dem Zaun, ein Teil leuchtet
export function windowsTexture() {
  const random = seededRandom(51)
  return canvasTexture(
    128,
    (ctx, size) => {
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, size, size)
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          if (random() < 0.32) {
            ctx.fillStyle = random() < 0.7 ? '#ffb347' : '#7fd8ff'
            ctx.fillRect(x * 16 + 4, y * 16 + 4, 8, 10)
          }
        }
      }
    },
    { repeat: true },
  )
}

// Klecks für Schleim- und Blutflecken auf dem Boden (weiß, wird per Instanzfarbe eingefärbt)
export function splatTexture() {
  const random = seededRandom(61)
  return canvasTexture(
    128,
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size)
      ctx.fillStyle = '#fff'
      const c = size / 2
      ctx.beginPath()
      ctx.arc(c, c, 26, 0, Math.PI * 2)
      ctx.fill()
      for (let i = 0; i < 14; i++) {
        const a = random() * Math.PI * 2
        const d = 18 + random() * 34
        ctx.beginPath()
        ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, 3 + random() * 10, 0, Math.PI * 2)
        ctx.fill()
      }
    },
    { repeat: false },
  )
}

// Weicher runder Lichtfleck (Mündungsfeuer, Explosionen)
export function glowTexture() {
  return canvasTexture(
    64,
    (ctx, size) => {
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.35, 'rgba(255,255,255,0.6)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, size, size)
    },
    { repeat: false },
  )
}
