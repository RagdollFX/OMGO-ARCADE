// Spielschleife: verbindet Sitzung (Simulation), Renderer, Strecke, Kart-Modelle, Effekte, Kamera, Sound
// und HUD. Simulation im festen Takt (Sitzung), Darstellung mit requestAnimationFrame und Interpolation.
import * as THREE from 'three'
import { RACE, KART, DRIFT, BOOST, WORLD } from '../shared/config.js'
import { driftTier, kartSpeed } from '../shared/physics.js'
import { ITEMS } from '../shared/items.js'
import { resolveLook } from '../shared/cosmetics.js'
import { createRenderer } from './renderer.js'
import { createItemGeometry } from './itemModels.js'
import { createTrackScene } from './trackScene.js'
import { createKartModel } from './kartModel.js'
import { createEffects } from './effects.js'
import { createChaseCamera, CAMERA_MODES } from './camera.js'
import { getAudio } from './audio.js'
import { createDriftScore } from './driftScore.js'
import { settings, GRAPHICS_PRESETS } from '../meta/settings.js'

const SURF_FX = {
  grass: { kind: 'dust', color: '#6fae4a' },
  sand: { kind: 'dust', color: '#e0c088' },
  gravel: { kind: 'dust', color: '#a5765a' },
  dirt: { kind: 'dust', color: '#9a7650' },
  crystal: { kind: 'sparkle', color: '#b65cff' },
  mud: { kind: 'mud', color: '#5a4030' },
  water: { kind: 'water', color: '#9fd8ff' },
}

function nameSprite(name, color) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const ctx = c.getContext('2d')
  ctx.fillStyle = 'rgba(10,8,24,0.65)'
  ctx.fillRect(0, 12, 256, 40)
  ctx.fillStyle = color
  ctx.fillRect(0, 12, 6, 40)
  ctx.fillStyle = '#fff'
  ctx.font = '26px "Press Start Compact", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(name.slice(0, 16), 130, 33)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true, fog: false }))
  sp.scale.set(2.2, 0.55, 1)
  sp.position.y = 2.9
  return sp
}

/**
 * @param canvas   <canvas>
 * @param session  Sitzung (client/sessions.js)
 * @param hud      reaktives Objekt für die Vue-Oberfläche (wird hier befüllt)
 * @param o        { input, onEnd(results), localLook }
 */
export function createGame(canvas, session, hud, o = {}) {
  const track = session.track
  const theme = track.def.theme
  const quality = () => {
    const g = settings.graphics
    return { ...GRAPHICS_PRESETS.high, ...g }
  }
  const q0 = quality()
  const r = createRenderer(canvas, theme, q0)
  const scene = r.scene
  const trackScene = createTrackScene(track, { quality: q0.detail ?? 1 })
  scene.add(trackScene.group)
  const fx = createEffects(scene, { quality: q0.particles ?? 1 })
  const cam = createChaseCamera(r.camera, track)
  const audio = getAudio()
  audio.resume()
  audio.applyVolumes()
  audio.music.start(theme.id)
  const input = o.input
  const rumble = (strong, weak, ms) => input?.rumble?.(strong, weak, ms)
  let camMode = CAMERA_MODES.includes(settings.camera) ? settings.camera : 'chase'

  // ---------- Karts ----------
  const visuals = new Map() // id → { model, look, tag, prev: {...}, engine }
  function ensureVisual(k) {
    let v = visuals.get(k.id)
    if (v) return v
    const look = resolveLook(k.cosmetics)
    const model = createKartModel(look, { quality: q0.detail ?? 1, name: k.name })
    model.root.scale.setScalar(WORLD.carScale) // Voxel-Fahrzeug auf Autogröße
    scene.add(model.root)
    let tag = null
    if (k.id !== session.localId) {
      tag = nameSprite(k.name, k.color)
      model.root.add(tag)
    }
    const shield = new THREE.Mesh(shieldGeo, shieldMat)
    shield.position.y = 0.7
    shield.scale.set(1.9, 1.3, 2.2)
    shield.visible = false
    model.root.add(shield)
    v = { model, look, tag, shield, grounded: 1, wallT: 0, boostT: 0, trickRot: 0, spin: 0, engine: null, finishedShown: false }
    visuals.set(k.id, v)
    return v
  }
  const shieldGeo = new THREE.IcosahedronGeometry(1, 2)
  const shieldMat = new THREE.MeshPhysicalMaterial({ color: '#3ef0ff', emissive: '#3ef0ff', emissiveIntensity: 0.6, transparent: true, opacity: 0.22, roughness: 0.1, clearcoat: 1, depthWrite: false })

  // Ghost (Zeitfahren)
  let ghostModel = null
  if (session.ghost) {
    ghostModel = createKartModel(o.localLook ?? resolveLook({}), { ghost: true, name: 'ghost' })
    ghostModel.root.scale.setScalar(WORLD.carScale)
    ghostModel.root.visible = false
    scene.add(ghostModel.root)
  }

  // ---------- Items in der Welt ----------
  const hazardMeshes = new Map()
  const mineGeo = createItemGeometry('mine')
  const mineMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.46 })
  const mineLight = new THREE.MeshBasicMaterial({ color: '#ff3b3b', toneMapped: false })
  const lightGeo = new THREE.BoxGeometry(0.3, 0.2, 0.3)
  const slick = new THREE.Shape()
  for (let i = 0; i <= 56; i++) {
    const a = i * Math.PI / 28
    const r = 0.91 + 0.055 * Math.cos(3 * a) + 0.035 * Math.sin(7 * a)
    if (i === 0) slick.moveTo(r, 0)
    else slick.lineTo(r * Math.cos(a), r * Math.sin(a))
  }
  const oilGeo = new THREE.ShapeGeometry(slick).rotateX(-Math.PI / 2)
  const oilMat = new THREE.MeshPhysicalMaterial({ color: '#0b0b12', roughness: 0.05, metalness: 0.2, iridescence: 1, iridescenceIOR: 1.8, clearcoat: 1 })
  const rocketGeo = createItemGeometry('rocket')
  const shotGeo = createItemGeometry('shot')
  const rocketMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.42 })
  const shotMat = new THREE.MeshStandardMaterial({ color: '#ff4fd8', roughness: 0.3, metalness: 0.4, emissive: '#ff4fd8', emissiveIntensity: 0.8 })
  const projMeshes = new Map()

  function syncHazards(t) {
    const live = new Set()
    for (const h of session.hazards) {
      live.add(h.id)
      let m = hazardMeshes.get(h.id)
      if (!m) {
        if (h.kind === 'mine') {
          m = new THREE.Group()
          const body = new THREE.Mesh(mineGeo, mineMat)
          body.castShadow = true
          const l = new THREE.Mesh(lightGeo, mineLight)
          l.position.y = 0.45
          m.add(body, l)
          m.scale.setScalar(WORLD.carScale)
          m.userData.light = l
        } else {
          m = new THREE.Mesh(oilGeo, oilMat)
          m.scale.set(ITEMS.oil.radius, 1, ITEMS.oil.radius)
        }
        scene.add(m)
        hazardMeshes.set(h.id, m)
      }
      m.position.set(h.x, h.y + (h.kind === 'mine' ? 0.55 : 0.05), h.z)
      if (m.userData.light) m.userData.light.visible = Math.sin(t * 10 + h.id) > 0
    }
    for (const [id, m] of hazardMeshes) {
      if (live.has(id)) continue
      scene.remove(m)
      hazardMeshes.delete(id)
    }
  }

  function syncProjectiles() {
    const live = new Set()
    for (const p of session.projectiles) {
      live.add(p.id)
      let m = projMeshes.get(p.id)
      if (!m) {
        m = p.kind === 'shot' ? new THREE.Mesh(shotGeo, shotMat) : new THREE.Mesh(rocketGeo, rocketMat)
        m.scale.setScalar(WORLD.carScale * (p.kind === 'shot' ? 0.7 : 1))
        scene.add(m)
        projMeshes.set(p.id, m)
      }
      m.position.set(p.x, p.y, p.z)
      m.rotation.y = p.yaw
      fx.flame(p.x - Math.sin(p.yaw) * 0.7, p.y, p.z - Math.cos(p.yaw) * 0.7, -Math.sin(p.yaw) * 6, -Math.cos(p.yaw) * 6, ['#ffb21e', '#ff3b1e'], 1.2)
      fx.smoke(p.x - Math.sin(p.yaw) * 0.8, p.y, p.z - Math.cos(p.yaw) * 0.8, '#9aa3ad', 0.4)
    }
    for (const [id, m] of projMeshes) {
      if (live.has(id)) continue
      scene.remove(m)
      projMeshes.delete(id)
    }
  }

  // ---------- HUD-Meldungen ----------
  function message(text, kind = 'info', ms = 1600) {
    hud.message = { text, kind, id: Math.random() }
    clearTimeout(message.timer)
    message.timer = setTimeout(() => (hud.message = null), ms)
  }

  const localKart = () => session.karts.find((k) => k.id === session.localId)
  const nearLocal = (e, d = 60) => {
    const me = localKart()
    if (!me) return true
    return Math.hypot(me.p.x - e.x, me.p.z - e.z) < d
  }
  const posOf = (id) => {
    const k = session.karts.find((x) => x.id === id)
    return k ? { x: k.p.x, y: k.p.y, z: k.p.z } : null
  }

  function onEvent(e) {
    const local = e.id === session.localId
    switch (e.t) {
      case 'count':
        audio.play('count')
        break
      case 'go':
        audio.play('go')
        hud.go = Date.now()
        break
      case 'startBoost':
        if (local) {
          message('START-BOOST!', 'good')
          audio.play('boost', null, 1, 2)
          rumble(0.6, 0.8, 380)
        }
        break
      case 'stall':
        if (local) message('Zu früh Gas gegeben!', 'bad')
        break
      case 'miniTurbo': {
        const v = visuals.get(e.id)
        const p = posOf(e.id)
        if (p) audio.play('miniTurbo', local ? null : p, local ? 1 : 0.6, e.tier)
        if (local) {
          message(DRIFT.tierNames[e.tier - 1], `tier${e.tier}`, 900)
          rumble(0.25 + 0.2 * e.tier, 0.5 + 0.15 * e.tier, 120 + 90 * e.tier)
        }
        if (v && p) {
          const c = v.look.drift.tiers[e.tier - 1]
          for (let i = 0; i < 18 * e.tier; i++) fx.spark(p.x, p.y + 0.3, p.z, c, 1, 6)
        }
        break
      }
      case 'trick':
        if (local) {
          audio.play('trick')
          message('TRICK!', 'good', 800)
          rumble(0.3, 0.6, 160)
        }
        break
      case 'slip':
        if (local) message('Windschatten!', 'good', 800)
        break
      case 'box':
        if (!e.active && e.x != null) {
          fx.burst(e.x, e.y, e.z, ['#ff4fd8', '#ffcf3a', '#3ef0ff'], 24, 6)
          if (e.by === session.localId) audio.play('pickup')
        }
        break
      case 'item':
        if (local) audio.play('item')
        break
      case 'use': {
        const p = { x: e.x, y: e.y, z: e.z }
        const snd = { rocket: 'rocket', triple: 'rocket', mine: 'drop', oil: 'drop', shield: 'shield', emp: 'emp', shockwave: 'wave', turbo: 'boost', mega: 'boost', chaos: 'emp' }[e.item] ?? 'use'
        audio.play(snd, local ? null : p, local ? 1 : 0.7, e.item === 'mega' ? 3 : 1)
        if (local && (e.item === 'turbo' || e.item === 'mega')) cam.shake(0.3)
        break
      }
      case 'hit': {
        fx.explosion(e.x, e.y, e.z, e.type === 'heavy' ? '#ff7a3a' : '#ffcf3a', e.type === 'heavy' ? 1 : 0.6)
        audio.play('hit', local ? null : e, 1)
        if (local) {
          cam.shake(e.type === 'heavy' ? 1 : 0.6)
          message('Getroffen!', 'bad', 900)
          rumble(1, 1, e.type === 'heavy' ? 520 : 320)
        } else if (e.by === session.localId) message('Treffer!', 'good', 900)
        break
      }
      case 'shield':
        fx.ring(e.x, e.y + 0.7, e.z, '#3ef0ff', 3, 0.4)
        audio.play('shieldBreak', local ? null : e)
        break
      case 'zap': {
        const p = posOf(e.id)
        if (p) for (let i = 0; i < 16; i++) fx.spark(p.x, p.y + 0.6, p.z, '#a07bff', 1, 5)
        if (local) message('EMP – verlangsamt!', 'bad', 900)
        break
      }
      case 'emp':
        fx.ring(e.x, e.y + 0.5, e.z, '#a07bff', e.r, 0.6)
        break
      case 'wave':
        fx.ring(e.x, e.y + 0.4, e.z, '#ffe14d', e.r, 0.45)
        cam.shake(nearLocal(e, 15) ? 0.5 : 0)
        break
      case 'chaos':
        if (local) message('CHAOS PULSE!', 'good', 1000)
        else if (e.targets.includes(session.localId)) message('Chaos Pulse!', 'bad', 1000)
        break
      case 'chaosHit':
        for (let i = 0; i < 24; i++) fx.glow.spawn(e.x, e.y + i * 0.7, e.z, 0, 0, 0, i % 2 ? '#ff4fd8' : '#ffffff', { life: 0.35, size: 0.45, fade: 2 })
        break
      case 'hazardGone':
        if (e.boom) {
          fx.explosion(e.x, e.y, e.z, '#ff7a3a', 1)
          audio.play('explosion', e)
        }
        break
      case 'boom':
        fx.explosion(e.x, e.y, e.z, e.kind === 'shot' ? '#ff4fd8' : '#ff7a3a', 0.6)
        audio.play('explosion', e, 0.6)
        break
      case 'bounce':
        for (let i = 0; i < 8; i++) fx.spark(e.x, e.y, e.z, '#ffe14d')
        break
      case 'bump':
        for (let i = 0; i < 10; i++) fx.spark(e.x, e.y, e.z, '#ffe8a0', 1, 3)
        if (e.a === session.localId || e.b === session.localId) {
          audio.play('bump', null, Math.min(1, e.f / 12))
          rumble(Math.min(0.7, e.f / 14), 0.3, 100)
        }
        break
      case 'lap':
        if (local) {
          const total = session.laps
          audio.play('lap')
          message(`Runde ${Math.min(e.lap, total)}/${total}`, 'info', 1300)
        }
        break
      case 'finalLap':
        if (local) {
          audio.play('finalLap')
          message('LETZTE RUNDE!', 'final', 1600)
        }
        break
      case 'finish': {
        const v = visuals.get(e.id)
        const p = posOf(e.id)
        if (local) {
          audio.play('finish')
          message(e.place === 1 ? 'SIEG!' : `ZIEL – Platz ${e.place}`, e.place === 1 ? 'gold' : 'info', 3000)
          hud.finished = true
        }
        if (v && p) {
          fx.finish(v.look.finish.style, v.look.finish.colors, p.x, p.y, p.z)
          if (e.place <= 3 || local) v.model.playVictory(v.look.victory.anim)
          if (v.look.victory.anim === 'fireworks') fx.finish('fireworks', ['#ffcf3a', '#ff4fd8', '#3ef0ff'], p.x, p.y + 4, p.z)
        }
        break
      }
      case 'fall':
        if (local) {
          audio.play('fall')
          message('Abgestürzt!', 'bad', 1100)
        }
        break
      case 'leave': {
        const v = visuals.get(e.id)
        if (v) {
          v.engine?.stop()
          v.model.dispose()
          visuals.delete(e.id)
        }
        break
      }
      case 'end':
        endPending = performance.now()
        break
      default:
    }
  }

  // ---------- Pro-Kart-Effekte ----------
  const v3 = new THREE.Vector3()
  function kartEffects(k, v, dt) {
    const p = k.p
    const root = v.model.root
    const look = v.look
    const local = k.id === session.localId
    const amount = local ? 1 : 0.6
    const world = (pt) => v3.copy(pt).applyMatrix4(root.matrixWorld)
    const speed = Math.abs(p.v)
    // Drift: Funken je Stufe + Reifenrauch
    if (p.drift && p.grounded) {
      const tier = driftTier(p.charge)
      for (const pt of [v.model.effectPoints.rearL, v.model.effectPoints.rearR]) {
        const w = world(pt)
        fx.smoke(w.x, w.y, w.z, look.smoke.color, (0.2 + Math.abs(p.slip) * 0.9) * amount, look.smoke.style)
        if (tier > 0) {
          let c = look.drift.tiers[tier - 1]
          if (look.drift.rainbow) c = `hsl(${(performance.now() / 3) % 360},100%,60%)`
          fx.spark(w.x, w.y, w.z, c, 0.9 * amount, 3 + tier)
        }
      }
    } else if ((p.spinT > 0 || (p.prevBtn & 2 && speed > 12)) && p.grounded) {
      for (const pt of [v.model.effectPoints.rearL, v.model.effectPoints.rearR]) {
        const w = world(pt)
        fx.smoke(w.x, w.y, w.z, look.smoke.color, 0.35 * amount, look.smoke.style)
      }
    }
    // Untergrund: Staub, Wasser, Kristallfunken
    const surf = SURF_FX[k.q?.surface ?? k.surface]
    const surfName = ['asphalt', 'bridge', 'neon', 'dirt', 'grass', 'sand', 'gravel', 'sidewalk', 'crystal', 'mud', 'water'][p.surfFx | 0]
    const sfx = SURF_FX[surfName] ?? surf
    if (sfx && p.grounded && speed > 6) {
      for (const pt of [v.model.effectPoints.rearL, v.model.effectPoints.rearR]) {
        const w = world(pt)
        if (sfx.kind === 'dust') fx.dust(w.x, w.y, w.z, sfx.color, 0.45 * amount)
        else if (sfx.kind === 'water') fx.splash(w.x, w.y, w.z, sfx.color, 0.8 * amount)
        else if (sfx.kind === 'mud') fx.splash(w.x, w.y, w.z, sfx.color, 0.6 * amount)
        else if (sfx.kind === 'sparkle') fx.spark(w.x, w.y + 0.2, w.z, sfx.color, 0.15 * amount, 2)
      }
    }
    // Auspuff: Boost-Flammen oder normale Abgase
    const tips = v.model.effectPoints.exhaust
    const back = -1
    const bx = Math.sin(p.yaw) * back * 8
    const bz = Math.cos(p.yaw) * back * 8
    for (const tp of tips) {
      const w = world(tp)
      if (p.boostT > 0) fx.flame(w.x, w.y, w.z, bx, bz, look.boost.colors, 1.2 * amount, look.boost.style)
      else if (p.prevBtn & 1) {
        const exs = look.exhaustFx
        if (exs.style === 'puff') fx.smoke(w.x, w.y, w.z, exs.color, 0.08 * amount)
        else if (exs.style === 'bubbles') fx.lit.spawn(w.x, w.y, w.z, bx * 0.1, 1, bz * 0.1, exs.color, { life: 1, size: 0.15, grav: -0.5, drag: 1 })
        else if (Math.random() < 0.12 * amount) fx.flame(w.x, w.y, w.z, bx * 0.3, bz * 0.3, [exs.color], 1, exs.style === 'rings' ? 'plasma' : 'flame')
      }
    }
    // Landung: Staub; Wand: Funken
    if (p.grounded && !v.grounded && v.airT > 0.2) {
      const w = world(v.model.effectPoints.center)
      for (let i = 0; i < 12; i++) fx.dust(w.x, w.y - 0.5, w.z, '#c8c0b0', 1)
      if (local) {
        audio.play('land', null, Math.min(1, v.airT))
        rumble(Math.min(0.8, v.airT * 0.9), 0.3, 110)
      }
    }
    if (p.wallT > v.wallT + 0.04) {
      const w = world(v.model.effectPoints.center)
      for (let i = 0; i < 14; i++) fx.spark(w.x, w.y, w.z, '#ffe8a0', 1, 5)
      fx.debris(w.x, w.y, w.z, theme.wall.color, 4)
      if (local) {
        audio.play('wall', null, Math.min(1, p.wallT * 3))
        cam.shake(0.25)
        rumble(0.65, 0.4, 150)
      }
    }
    if (local && !p.grounded && v.grounded && p.hopT > 0) audio.play('hop')
    if (p.boostT > 0 && v.boostT <= 0 && local) {
      audio.play(p.boostFx >= 30 ? 'boost' : 'pad', null, 1, 1)
      rumble(0.35, 0.7, 240)
    }
    // Drift: kurzer Impuls beim Einlenken und bei jeder neuen Funkenstufe
    if (local) {
      const tier = p.drift && p.grounded ? driftTier(p.charge) : 0
      if (p.drift && !v.drift) rumble(0.12, 0.28, 70)
      else if (tier > (v.tier ?? 0)) rumble(0.1, 0.3 + 0.15 * tier, 90)
      v.drift = p.drift
      v.tier = tier
    }
    v.airT = p.grounded ? 0 : (v.airT ?? 0) + dt
    v.grounded = p.grounded
    v.wallT = p.wallT
    v.boostT = p.boostT
    // Geschwindigkeitspartikel (Speedlines) vor dem lokalen Kart
    if (local && settings.gameplay.camEffects && (p.boostT > 0 || speed > KART.maxSpeed * 0.9)) {
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2
        const rr = 2.5 + Math.random() * 2
        const fwd = 14 + Math.random() * 6
        const x = p.x + Math.sin(p.yaw) * fwd + Math.cos(a) * rr * Math.cos(p.yaw)
        const z = p.z + Math.cos(p.yaw) * fwd - Math.cos(a) * rr * Math.sin(p.yaw)
        fx.glow.spawn(x, p.y + 1.4 + Math.sin(a) * rr * 0.6, z, -Math.sin(p.yaw) * 60, 0, -Math.cos(p.yaw) * 60, p.boostT > 0 ? look.boost.colors[0] : '#ffffff', { life: 0.22, size: 0.06, fade: 2 })
      }
    }
  }

  // ---------- Schleife ----------
  let raf = 0
  let last = performance.now()
  let t = 0
  let endPending = null
  let hudTick = 0
  let fpsAcc = 0
  let fpsFrames = 0
  let disposed = false
  // Drift-Wertung des eigenen Autos (nur Anzeige)
  const driftScore = createDriftScore()
  let scoreTime = 0
  const pose = {}
  const ghostP = {}
  const engines = []
  const localEngine = audio.engine(true)

  function frame(now) {
    if (disposed) return
    raf = requestAnimationFrame(frame)
    const realDt = (now - last) / 1000
    const dt = Math.min(0.1, realDt)
    last = now
    t += dt

    if (input?.consume('camera')) {
      camMode = CAMERA_MODES[(CAMERA_MODES.indexOf(camMode) + 1) % CAMERA_MODES.length]
      settings.camera = camMode
    }
    const events = session.step(dt, o.inputEnabled?.() === false ? null : input)
    for (const e of events) onEvent(e)
    {
      const mine = localKart()
      const simDt = session.time - scoreTime
      scoreTime = session.time
      if (mine && simDt > 0 && simDt < 0.5) driftScore.update(mine.p, simDt, session.phase === 'race' && !mine.finished)
    }

    // Karts
    for (const k of session.karts) {
      const v = ensureVisual(k)
      session.pose(k, pose)
      const root = v.model.root
      root.position.set(pose.x, pose.y, pose.z)
      // Trick in der Luft: eine Rolle um die Längsachse
      if (k.p.trick && !k.p.grounded) v.trickRot = Math.min(Math.PI * 2, v.trickRot + dt * 14)
      else if (k.p.grounded) v.trickRot = 0
      root.rotation.set(0, pose.yaw, 0)
      v.model.chassis.rotation.z += 0
      root.rotateZ(v.trickRot)
      v.model.update(k.p, dt)
      // Nur Karts nahe der Kamera werfen Schatten (spart Draw Calls im Schattenpass)
      v.model.setShadow(Math.abs(pose.x - r.camera.position.x) + Math.abs(pose.z - r.camera.position.z) < 60)
      v.shield.visible = k.p.shieldT > 0
      if (v.shield.visible) v.shield.rotation.y += dt * 2
      if (v.tag) v.tag.visible = !k.finished || session.kind === 'net'
      root.updateMatrixWorld()
      kartEffects(k, v, dt)
    }
    // Ghost
    if (ghostModel) {
      const g = session.ghostPose(ghostP)
      ghostModel.root.visible = !!g && !g.done
      if (g) {
        ghostModel.root.position.set(g.x, g.y, g.z)
        ghostModel.root.rotation.set(0, g.yaw, 0)
        ghostModel.update({ v: 25, steer: 0, grounded: 1 }, dt)
      }
    }

    syncHazards(t)
    syncProjectiles()
    trackScene.update(t, dt, session.boxes)
    for (const w of trackScene.waterfalls) if (Math.random() < 0.6) fx.splash(w.x + (Math.random() - 0.5) * 6, w.y, w.z + (Math.random() - 0.5) * 2, '#e8f6ff', 1)
    fx.update(dt, r.camera)

    // Kamera: lokales Kart, sonst (Zuschauer) der Führende
    const me = localKart() ?? session.karts.slice().sort((a, b) => a.place - b.place)[0]
    if (me) {
      session.pose(me, pose)
      const camState = { ...me.p, x: pose.x, y: pose.y, z: pose.z }
      const intro = session.phase === 'intro' ? Math.max(0, session.timer / RACE.intro) : 0
      cam.update(dt, camState, {
        mode: camMode,
        lookBack: input?.held('lookBack'),
        effects: settings.gameplay.camEffects,
        sensitivity: settings.gameplay.camSensitivity,
        intro,
      })
      r.follow(pose.x, pose.y, pose.z)
      audio.setListener(r.camera.position.x, r.camera.position.y, r.camera.position.z, cam.yaw)
      localEngine.update({
        speed: me.p.v,
        throttle: (me.p.prevBtn & 1) !== 0,
        drift: !!me.p.drift && me.p.grounded,
        tier: driftTier(me.p.charge),
        boost: me.p.boostT > 0,
        air: !me.p.grounded,
      })
    }
    // Motoren der nächsten Gegner (max. 3)
    if (me) {
      const others = session.karts
        .filter((k) => k !== me)
        .map((k) => ({ k, d: Math.hypot(k.p.x - me.p.x, k.p.z - me.p.z) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 3)
      while (engines.length < others.length) engines.push(audio.engine(false))
      others.forEach(({ k }, i) => engines[i].update({ speed: k.p.v, throttle: (k.p.prevBtn & 1) !== 0, drift: !!k.p.drift, tier: driftTier(k.p.charge), boost: k.p.boostT > 0, pos: k.p }))
    }

    r.render(t)

    // HUD (10–20 Hz reicht für Texte, Tempo und Minimap zeichnen selbst flüssig)
    if (++hudTick % 3 === 0) updateHud(me)

    // Adaptive Auflösung
    fpsAcc += realDt
    fpsFrames++
    if (fpsAcc >= 2) {
      const fps = fpsFrames / fpsAcc
      hud.fps = Math.round(fps)
      if (settings.graphics.adaptive) {
        if (fps < 45) r.setDynamicScale(Math.max(0.55, r.dynamicScale - 0.1))
        else if (fps > 58 && r.dynamicScale < 1) r.setDynamicScale(Math.min(1, r.dynamicScale + 0.05))
      }
      fpsAcc = 0
      fpsFrames = 0
    }

    if (endPending && performance.now() - endPending > 2600) {
      endPending = null
      o.onEnd?.(session.results())
    }
  }

  function updateHud(me) {
    hud.phase = session.phase
    hud.timer = session.timer
    hud.time = session.time
    hud.laps = session.laps
    hud.racers = session.karts.length
    hud.mode = session.mode
    hud.cameraMode = camMode
    if (me) {
      hud.place = me.place
      hud.lap = Math.max(1, Math.min(session.laps, me.lap))
      hud.speed = kartSpeed(me.p)
      hud.item = me.item
      hud.itemCount = me.itemCount
      hud.roulette = me.roulette > 0 || !!me.rouletteOn
      hud.drift = me.p.drift
      hud.charge = me.p.charge
      hud.tier = driftTier(me.p.charge)
      hud.boost = me.p.boostT > 0
      hud.wrongWay = me.wrongWay
      hud.bestLap = me.bestLap
      hud.lastLap = me.lapTimes?.length ? me.lapTimes[me.lapTimes.length - 1] : me.lastLap ?? null
      hud.shield = me.p.shieldT
      hud.finishedLocal = me.finished
    }
    const ds = driftScore.state
    hud.ds = { active: ds.active, drifting: ds.drifting, angle: ds.angle, combo: Math.round(ds.combo * ds.mult), mult: ds.mult, total: ds.total, best: ds.best, last: ds.last }
    hud.standings = session.karts
      .slice()
      .sort((a, b) => a.place - b.place)
      .map((k) => ({ id: k.id, name: k.name, place: k.place, color: k.color, finished: k.finished, finishTime: k.finishTime, lap: Math.max(1, Math.min(session.laps, k.lap)), isBot: k.isBot, bestLap: k.bestLap, local: k.id === session.localId }))
    hud.dots = session.karts.map((k) => ({ id: k.id, x: k.p.x, z: k.p.z, yaw: k.p.yaw, color: k.color, local: k.id === session.localId }))
    hud.ghostTime = session.ghost?.time ?? null
  }

  function onResize() {
    const rect = canvas.getBoundingClientRect()
    r.resize(rect.width, rect.height)
  }
  const ro = new ResizeObserver(onResize)
  ro.observe(canvas)
  onResize()
  raf = requestAnimationFrame(frame)

  return {
    setQuality() {
      r.setQuality(quality())
    },
    /** Diagnose: Draw Calls, Dreiecke, Frames */
    stats: () => ({ calls: r.renderer.info.render.calls, triangles: r.renderer.info.render.triangles, frames: hudTick, scale: r.dynamicScale }),
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      clearTimeout(message.timer)
      ro.disconnect()
      audio.music.stop()
      localEngine.stop()
      for (const e of engines) e.stop()
      for (const v of visuals.values()) v.model.dispose()
      for (const v of visuals.values()) {
        if (v.tag) {
          v.tag.material.map.dispose()
          v.tag.material.dispose()
        }
      }
      ghostModel?.dispose()
      for (const m of hazardMeshes.values()) scene.remove(m)
      for (const m of projMeshes.values()) scene.remove(m)
      for (const g of [shieldGeo, mineGeo, lightGeo, oilGeo, rocketGeo, shotGeo]) g.dispose()
      for (const m of [shieldMat, mineMat, mineLight, oilMat, rocketMat, shotMat]) m.dispose()
      fx.dispose()
      trackScene.dispose()
      r.dispose()
    },
  }
}

export { BOOST }
