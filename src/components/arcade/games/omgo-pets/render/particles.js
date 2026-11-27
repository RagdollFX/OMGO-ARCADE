// Leichtes Partikelsystem: ein fester Pool aus Sprites, Symbole einmalig auf Canvas gezeichnet (weiß, per
// Materialfarbe eingefärbt). Keine Allokationen im Betrieb – geeignet für das Desktop Pet.
import '../../../core/fonts.js'
import * as THREE from 'three'

const textures = new Map()

function draw(type) {
  const S = 64
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')
  g.fillStyle = '#fff'
  g.strokeStyle = '#fff'
  g.lineJoin = 'round'
  g.lineCap = 'round'
  const px = (x, y, w = 1, h = 1) => g.fillRect(x * 8, y * 8, w * 8, h * 8)
  switch (type) {
    case 'heart':
      // Pixel-Herz (8×8)
      ;[[1, 1, 2], [5, 1, 2], [0, 2, 8], [0, 3, 8], [1, 4, 6], [2, 5, 4], [3, 6, 2]].forEach(([x, y, w]) => px(x, y, w))
      g.fillStyle = 'rgba(255,255,255,0.6)'
      break
    case 'star':
      g.beginPath()
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 12 : 28
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2
        g.lineTo(32 + Math.cos(a) * r, 33 + Math.sin(a) * r)
      }
      g.fill()
      break
    case 'sparkle':
      g.beginPath()
      g.moveTo(32, 2)
      g.quadraticCurveTo(36, 28, 62, 32)
      g.quadraticCurveTo(36, 36, 32, 62)
      g.quadraticCurveTo(28, 36, 2, 32)
      g.quadraticCurveTo(28, 28, 32, 2)
      g.fill()
      break
    case 'bubble':
      g.lineWidth = 5
      g.beginPath()
      g.arc(32, 32, 24, 0, Math.PI * 2)
      g.stroke()
      g.globalAlpha = 0.25
      g.fill()
      g.globalAlpha = 1
      g.beginPath()
      g.arc(23, 22, 6, 0, Math.PI * 2)
      g.fill()
      break
    case 'note':
      g.beginPath()
      g.ellipse(20, 48, 11, 8, -0.4, 0, Math.PI * 2)
      g.fill()
      g.fillRect(27, 10, 6, 38)
      g.fillRect(27, 10, 22, 7)
      break
    case 'petal':
      g.beginPath()
      g.ellipse(32, 32, 14, 26, 0.6, 0, Math.PI * 2)
      g.fill()
      break
    case 'moon':
      g.beginPath()
      g.arc(32, 32, 26, 0, Math.PI * 2)
      g.fill()
      g.globalCompositeOperation = 'destination-out'
      g.beginPath()
      g.arc(44, 24, 22, 0, Math.PI * 2)
      g.fill()
      g.globalCompositeOperation = 'source-over'
      break
    case 'sheep':
      for (const [x, y, r] of [[22, 30, 12], [34, 26, 13], [44, 32, 11], [30, 38, 12], [40, 40, 10]]) {
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fill()
      }
      g.fillStyle = '#3a3040'
      g.fillRect(48, 28, 12, 12)
      g.fillRect(24, 48, 4, 10)
      g.fillRect(40, 48, 4, 10)
      break
    case 'zzz':
      g.font = 'bold 50px "Press Start 2P", monospace'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 8
      g.strokeStyle = 'rgba(40,40,80,0.55)'
      g.strokeText('z', 32, 34)
      g.fillText('z', 32, 34)
      break
    case 'crumb':
      px(2, 2, 4, 4)
      break
    case 'spark':
      g.beginPath()
      g.arc(32, 32, 14, 0, Math.PI * 2)
      g.fill()
      break
    case 'hungry': {
      // Sprechblase mit Fisch (farbig, wird nicht eingefärbt)
      g.fillStyle = '#ffffff'
      g.strokeStyle = '#3a2a40'
      g.lineWidth = 4
      g.beginPath()
      g.roundRect(4, 4, 56, 42, 12)
      g.moveTo(22, 46)
      g.lineTo(18, 60)
      g.lineTo(34, 46)
      g.fill()
      g.stroke()
      g.fillStyle = '#ffffff'
      g.fillRect(19, 42, 14, 6)
      g.fillStyle = '#4fa8ff'
      g.beginPath()
      g.ellipse(30, 25, 13, 8, 0, 0, Math.PI * 2)
      g.fill()
      g.beginPath()
      g.moveTo(42, 25)
      g.lineTo(52, 16)
      g.lineTo(52, 34)
      g.fill()
      g.fillStyle = '#1b1020'
      g.fillRect(22, 21, 4, 4)
      break
    }
    case 'question':
      g.font = 'bold 44px "Press Start 2P", monospace'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 8
      g.strokeStyle = 'rgba(40,40,80,0.6)'
      g.strokeText('?', 34, 34)
      g.fillText('?', 34, 34)
      break
    case 'exclaim':
      g.font = 'bold 44px "Press Start 2P", monospace'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 8
      g.strokeStyle = 'rgba(40,40,80,0.6)'
      g.strokeText('!', 34, 34)
      g.fillText('!', 34, 34)
      break
    default:
      px(2, 2, 4, 4)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = type === 'heart' || type === 'crumb' ? THREE.NearestFilter : THREE.LinearFilter
  return tex
}

export function iconTexture(type) {
  let t = textures.get(type)
  if (!t) {
    t = draw(type)
    textures.set(type, t)
  }
  return t
}

const tmpColor = new THREE.Color()

export function createParticles(parent, { max = 48 } = {}) {
  const pool = []
  for (let i = 0; i < max; i++) {
    const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, opacity: 0 })
    const sp = new THREE.Sprite(mat)
    sp.visible = false
    sp.renderOrder = 10
    parent.add(sp)
    pool.push({ sp, mat, life: 0, max: 1, vx: 0, vy: 0, vz: 0, g: 0, size: 0.1, spin: 0, drift: 0, phase: 0, grow: 0 })
  }
  let cursor = 0
  let alive = 0

  // Dauerhaftes Statussymbol über dem Kopf (Hunger, Fragezeichen …)
  const statusMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, opacity: 0 })
  const status = new THREE.Sprite(statusMat)
  status.visible = false
  status.renderOrder = 11
  parent.add(status)
  let statusType = null
  let statusFade = 0
  let statusT = 0

  /**
   * @param type    Symbol (heart, star, sparkle, bubble, note, petal, moon, sheep, zzz, crumb, spark)
   * @param o.pos   Startposition (Welt)
   * @param o.count Anzahl
   * @param o.colors Farben (zufällig gewählt)
   */
  function emit(type, o = {}) {
    const n = o.count ?? 1
    const tex = iconTexture(type)
    for (let i = 0; i < n; i++) {
      const p = pool[cursor]
      cursor = (cursor + 1) % pool.length
      if (p.life <= 0) alive++
      const spread = o.spread ?? 0.15
      p.sp.position.set(
        (o.pos?.x ?? 0) + (Math.random() - 0.5) * spread,
        (o.pos?.y ?? 0) + (Math.random() - 0.5) * spread * 0.5,
        (o.pos?.z ?? 0) + (Math.random() - 0.5) * spread * 0.6,
      )
      const v = o.vel ?? [0, 0.5, 0]
      const jitter = o.velJitter ?? 0.25
      p.vx = v[0] + (Math.random() - 0.5) * jitter
      p.vy = v[1] + Math.random() * jitter * 0.5
      p.vz = v[2] + (Math.random() - 0.5) * jitter * 0.4
      p.g = o.gravity ?? 0
      p.max = p.life = (o.life ?? 1.4) * (0.8 + Math.random() * 0.4)
      p.size = (o.size ?? 0.12) * (0.75 + Math.random() * 0.5)
      p.spin = (Math.random() - 0.5) * (o.spin ?? 1)
      p.drift = o.drift ?? 0
      p.phase = Math.random() * 6
      p.grow = o.grow ?? 0
      p.mat.map = tex
      const colors = o.colors ?? ['#ffffff']
      p.mat.color.copy(tmpColor.set(colors[Math.floor(Math.random() * colors.length)]))
      if (o.glow) p.mat.color.multiplyScalar(1.6)
      p.mat.rotation = (Math.random() - 0.5) * (o.rotate ?? 0.4)
      p.mat.needsUpdate = true
      p.sp.visible = true
    }
  }

  function setStatus(type) {
    if (type === statusType) return
    statusType = type
    if (type) {
      statusMat.map = iconTexture(type)
      statusMat.needsUpdate = true
      status.visible = true
    }
  }

  function update(dt, statusPos = null, statusSize = 0.2) {
    for (const p of pool) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) {
        p.sp.visible = false
        alive--
        continue
      }
      p.vy -= p.g * dt
      p.phase += dt * 3
      p.sp.position.x += (p.vx + Math.sin(p.phase) * p.drift) * dt
      p.sp.position.y += p.vy * dt
      p.sp.position.z += p.vz * dt
      const t = 1 - p.life / p.max
      const pop = t < 0.15 ? t / 0.15 : 1
      const s = p.size * (0.6 + 0.4 * pop) * (1 + p.grow * t)
      p.sp.scale.set(s, s, s)
      p.mat.opacity = Math.min(1, pop) * Math.min(1, p.life / (p.max * 0.35))
      p.mat.rotation += p.spin * dt
    }
    // Statussymbol ein-/ausblenden und leicht schweben lassen
    statusT += dt
    statusFade += ((statusType ? 1 : 0) - statusFade) * Math.min(1, dt * 6)
    if (statusFade < 0.01 && !statusType) status.visible = false
    if (status.visible && statusPos) {
      status.position.set(statusPos.x, statusPos.y + Math.sin(statusT * 2.4) * statusSize * 0.08, statusPos.z)
      const s = statusSize * (0.7 + 0.3 * statusFade)
      status.scale.set(s, s, s)
      statusMat.opacity = statusFade
    }
  }

  function clear() {
    for (const p of pool) {
      p.life = 0
      p.sp.visible = false
    }
    alive = 0
  }

  function dispose() {
    for (const p of pool) {
      parent.remove(p.sp)
      p.mat.dispose()
    }
    parent.remove(status)
    statusMat.dispose()
  }

  return {
    emit,
    update,
    setStatus,
    clear,
    dispose,
    get active() {
      return alive > 0 || status.visible
    },
  }
}
