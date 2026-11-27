// Spiel-Client: verbindet Sitzung (Solo oder Multiplayer), Darstellung, Eingabe, Sound und HUD.
// game.js kennt keine Spielregeln – die stecken in shared/. Hier wird nur angezeigt, was die Sitzung liefert.
import * as THREE from 'three'
import { watch } from 'vue'
import { WEAPONS, WEAPON_ORDER, COMBAT, MOVEMENT, TICK_RATE } from '../shared/config.js'
import { currentSpread, weaponDef } from '../shared/weapons.js'
import { BTN } from '../shared/movement.js'
import { DEG } from '../shared/math.js'
import { createRenderer } from './render/renderer.js'
import { createMapleDetails } from './render/mapleDetails.js'
import { createWorldMaterials, buildWorldMesh, MAT_PARTICLE_COLOR } from './render/worldMesh.js'
import { disposeWorldTextures } from './render/textures.js'
import { createEffects } from './render/effects.js'
import { createCharacter, disposeCharacterGeometries } from './render/characters.js'
import { createViewmodel } from './render/viewmodel.js'
import { createFirstPersonMotion } from './render/firstPersonMotion.js'
import { updateSkinEffects, disposeSkinMaterials } from './render/skinMaterials.js'
import { disposeWeaponGeometries } from './render/weaponModels.js'
import { createInput } from './input.js'
import { getAudio } from './audio.js'

const HUD_RATE = 30
const MULTI_KILL = ['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL', 'RAMPAGE']

/**
 * @param o.canvas    Canvas für three.js
 * @param o.session   LocalSession oder NetSession (client/sessions.js)
 * @param o.settings  reaktive Einstellungen (meta/settings.js)
 * @param o.skins     ausgerüstete Skins { ar: 'ar-midas', … }
 * @param o.onHud     wird ~30× pro Sekunde mit dem HUD-Zustand aufgerufen
 * @param o.onEnd     Match vorbei ({ results, reward? })
 * @param o.onLock    Pointer Lock an/aus (Pausenmenü)
 */
export function createArenaGame({ canvas, session, settings, skins, onHud, onEnd, onLock }) {
  const graphics = () => ({ ...settings.graphics })
  const r = createRenderer(canvas, session.map, graphics())
  const renderWorld = session.map.renderWorld ?? session.map.world
  const worldMaterials = createWorldMaterials(graphics(), renderWorld)
  const worldMesh = buildWorldMesh(renderWorld, worldMaterials)
  r.scene.add(worldMesh)
  const details = session.map.id === 'maple' ? createMapleDetails(session.map.details, renderWorld) : null
  if (details) r.scene.add(details.group)
  const fx = createEffects(r.scene)
  const audio = getAudio()
  audio.setVolume(settings.gameplay.volume)
  const input = createInput(canvas, settings)
  const myInfo = session.roster.get(session.localId) ?? { color: 0xffc547 }
  const viewmodel = createViewmodel(r.viewScene, r.viewCamera, { skins, color: myInfo.color })
  const motion = createFirstPersonMotion(session.map.world)
  const characters = new Map()
  const clock = new THREE.Clock()

  // ---------- Zustand für HUD und Kamera ----------
  const hud = {
    killfeed: [],
    hitmarker: null,
    damage: [],
    messages: [],
    killedBy: null,
    streak: 0,
    multi: 0,
    multiTime: 0,
    stats: { shots: 0, kills: 0 },
  }
  let shake = 0
  let deathCam = null
  let lastLocalAlive = true
  let fps = 60
  let fpsAcc = 0
  let fpsFrames = 0
  let hudAcc = 0
  let ended = false
  let raf = 0
  let running = true
  let sprintRequested = false
  let time = 0
  let lastCountdownBeep = -1

  input.onLockChange((locked) => {
    onLock?.(locked)
    if (locked) audio.resume()
  })

  const stopWatchers = [
    watch(() => ({ ...settings.graphics }), (g) => r.setQuality(g), { deep: true }),
    watch(() => settings.gameplay.volume, (v) => audio.setVolume(v)),
  ]

  // ---------- Größe ----------
  const ro = new ResizeObserver(() => resize())
  ro.observe(canvas.parentElement ?? canvas)
  function resize() {
    const el = canvas.parentElement ?? canvas
    r.resize(el.clientWidth, el.clientHeight)
  }
  resize()

  function character(id) {
    if (characters.has(id)) return characters.get(id)
    const info = session.roster.get(id)
    if (!info) return null
    const c = createCharacter(info, { shadows: settings.graphics.shadows !== 'off' })
    r.scene.add(c.root)
    characters.set(id, c)
    return c
  }

  const nameOf = (id) => session.roster.get(id)?.name ?? '???'
  const colorOf = (id) => session.roster.get(id)?.color ?? 0xffffff

  // ---------- Kamera-Hilfen ----------
  const camWorld = new THREE.Vector3()
  // Hilfskamera für die Todeskamera (Kameras richten bei lookAt -Z aufs Ziel aus, normale Objekte +Z)
  const lookHelper = new THREE.PerspectiveCamera()
  lookHelper.rotation.order = 'YXZ'
  const muzzleWorld = new THREE.Vector3()
  const tmp = new THREE.Vector3()

  function localMuzzleWorld(origin) {
    const m = viewmodel.muzzleInCamera()
    // Ansichtskamera hat andere FOV – Mündung grob in die Welt übertragen
    muzzleWorld.set(m.x * 0.9, m.y * 0.9, m.z * 0.9)
    r.camera.localToWorld(muzzleWorld)
    // A forward-facing viewmodel can reach beyond nearby cover. Keep the
    // tracer start on the same side of that surface as the simulated shot.
    tmp.set(muzzleWorld.x - origin[0], muzzleWorld.y - origin[1], muzzleWorld.z - origin[2])
    const distance = tmp.length()
    if (distance > 1e-5) {
      tmp.divideScalar(distance)
      const hit = session.map.world.raycast(...origin, tmp.x, tmp.y, tmp.z, distance)
      if (hit) muzzleWorld.fromArray(origin).addScaledVector(tmp, Math.max(0, hit.dist - 0.015))
    }
    return muzzleWorld
  }

  // ---------- Ereignisse ----------
  function handleEvent(e) {
    const me = session.localId
    switch (e.t) {
      case 'shot': {
        const isMe = e.p === me
        const from = isMe ? localMuzzleWorld(e.o).clone() : character(e.p)?.muzzle().clone()
        if (!from) break
        if (isMe) {
          hud.stats.shots++
          fx.light(tmp.set(r.camera.position.x, r.camera.position.y, r.camera.position.z), 0xffb85a, 3, 0.05)
          // Sniper: zusätzlicher Kamera-Ruck zum Rückstoß aus der Simulation
          if (e.w === 'sniper') shake = Math.min(1, shake + 0.55)
        } else {
          fx.muzzleFlash(from, e.w === 'shotgun' || e.w === 'sniper' ? 0.7 : 0.45)
          character(e.p)?.fired(e.w)
        }
        audio.shot(e.w, { x: e.o[0], y: e.o[1], z: e.o[2] }, isMe)
        const color = isMe ? 0xffe9a8 : 0xffc88a
        e.e.forEach((pl, i) => {
          const end = tmp.set(pl[0], pl[1], pl[2])
          if (e.w !== 'shotgun' || i % 3 === 0) fx.tracer(from, end, color)
          if (pl[3] === 0) fx.impact({ x: pl[0], y: pl[1], z: pl[2] }, { x: pl[4], y: pl[5], z: pl[6] }, MAT_PARTICLE_COLOR[pl[7]] ?? 0x888888, e.w === 'sniper')
        })
        break
      }
      case 'hit': {
        const victimColor = colorOf(e.v)
        if (e.v !== me) fx.hit({ x: e.x, y: e.y, z: e.z }, victimColor, !!e.h)
        if (e.v !== me) character(e.v)?.hit()
        if (e.a === me) {
          hud.hitmarker = { t: time, head: !!e.h, kill: false, dmg: e.d }
          audio.play(e.h ? 'headshot' : 'hit')
        }
        if (e.v === me) {
          const att = character(e.a)
          const loc = session.local()
          if (att && loc) {
            const ang = Math.atan2(-(att.root.position.x - loc.x), -(att.root.position.z - loc.z))
            hud.damage.push({ angle: ang, t: time, dmg: e.d })
          }
          shake = Math.min(1, shake + e.d / 60)
          audio.play('hurt', null, 0.7)
        }
        break
      }
      case 'kill': {
        const entry = {
          id: `${time}-${e.v}`,
          killer: e.k ? nameOf(e.k) : null,
          victim: nameOf(e.v),
          killerColor: e.k ? colorOf(e.k) : 0xffffff,
          victimColor: colorOf(e.v),
          weapon: e.w,
          head: !!e.h,
          me: e.k === me || e.v === me,
          t: time,
        }
        hud.killfeed.push(entry)
        if (hud.killfeed.length > 6) hud.killfeed.shift()
        const pos = { x: e.x, y: e.y, z: e.z }
        // Eigene Eliminierung: keinen Würfelregen direkt in der Kamera
        if (e.v !== me) fx.death(pos, colorOf(e.v))
        audio.play('death', e.v === me ? null : pos, 0.6)
        if (e.k === me && e.v !== me) {
          hud.stats.kills++
          hud.hitmarker = { t: time, head: !!e.h, kill: true }
          audio.play('kill')
          hud.multi = time - hud.multiTime < 3.5 ? hud.multi + 1 : 1
          hud.multiTime = time
          if (MULTI_KILL[Math.min(hud.multi, 5)]) message(MULTI_KILL[Math.min(hud.multi, 5)], 'gold')
          if (e.s && e.s % 5 === 0) message(`KILLSTREAK ${e.s}`, 'pink')
          else if (e.h) message('HEADSHOT', 'gold', true)
        }
        if (e.v === me) {
          hud.killedBy = e.k && e.k !== me ? { name: nameOf(e.k), weapon: e.w, color: colorOf(e.k), head: !!e.h } : { name: null }
          deathCam = { x: e.x, y: e.y, z: e.z, killer: e.k !== me ? e.k : null, t: 0 }
          hud.multi = 0
        }
        break
      }
      case 'spawn':
        if (e.p === me) {
          input.setView(e.yaw, 0)
          deathCam = null
          hud.killedBy = null
          audio.play('spawn', null, 0.6)
        }
        break
      case 'fx': {
        const isMe = e.p === me
        const c = isMe ? null : character(e.p)
        const pos = isMe ? null : c?.root.position
        if (!isMe && !pos) break
        if (e.k === 'jump') {
          audio.play('jump', pos, isMe ? 0.5 : 0.8)
          if (isMe && e.v) audio.play('perfectHop')
        } else if (e.k === 'land') {
          audio.play('land', pos, isMe ? 0.6 : 1, Math.min(1.5, e.v / 10))
          if (isMe) viewmodel.landed(e.v)
          const l = isMe ? session.local() : null
          fx.dust(isMe ? { x: l.x, y: l.y, z: l.z } : pos, Math.min(12, Math.round(e.v)))
        } else if (e.k === 'slide') {
          audio.play('slide', pos, isMe ? 0.6 : 1)
        } else if (e.k === 'reload' || e.k === 'switch' || e.k === 'empty') {
          audio.play(e.k, pos, isMe ? 0.7 : 0.8)
        }
        break
      }
      case 'join':
        if (e.p !== me) message(`${e.name} ist beigetreten`, 'cyan', true)
        break
      case 'leave': {
        const c = characters.get(e.p)
        if (c) {
          c.dispose()
          characters.delete(e.p)
        }
        message(`${nameOf(e.p)} hat das Spiel verlassen`, 'cyan', true)
        break
      }
      case 'phase':
        if (e.phase === 'playing') message('LOS!', 'gold')
        break
      case 'end':
        if (!ended) {
          ended = true
          input.unlock()
          onEnd?.({ results: e.results ?? session.results(), reward: e.reward ?? null, reason: e.reason })
        }
        break
      default:
    }
  }

  function message(text, tone = 'gold', small = false) {
    hud.messages.push({ id: `${time}-${text}`, text, tone, small, t: time })
    if (hud.messages.length > 3) hud.messages.shift()
  }

  // ---------- Hauptschleife ----------
  function frame() {
    if (!running) return
    raf = requestAnimationFrame(frame)
    const dt = Math.min(clock.getDelta(), 0.1)
    time += dt
    fpsAcc += dt
    fpsFrames++
    if (fpsAcc > 0.5) {
      fps = Math.round(fpsFrames / fpsAcc)
      fpsAcc = 0
      fpsFrames = 0
    }

    const loc0 = session.local()
    if (loc0) {
      input.setCurrentWeapon(loc0.s.weapon)
    }
    input.setEnabled(session.phase !== 'ended')
    session.update(dt, () => {
      const cmd = input.command()
      // nur Dev: Tasten und Waffenwahl für automatische Tests simulieren
      if (debugApi?.buttons) cmd.buttons |= debugApi.buttons
      if (debugApi?.weapon) {
        cmd.weapon = debugApi.weapon
        debugApi.weapon = 0
      }
      sprintRequested = cmd.fwd > 0 && !!(cmd.buttons & BTN.SPRINT) && !(cmd.buttons & (BTN.AIM | BTN.FIRE))
      return cmd
    })
    const events = session.drainEvents()
    let fired = false
    for (const e of events) {
      if (e.t === 'shot' && e.p === session.localId) {
        fired = true
        viewmodel.fire()
      }
    }

    // Countdown-Pieptöne
    if (session.phase === 'countdown') {
      const c = Math.ceil(session.countdown)
      if (c !== lastCountdownBeep && c > 0) {
        lastCountdownBeep = c
        audio.play('beep', null, 1, 0)
      }
    } else if (lastCountdownBeep !== 0 && session.phase === 'playing') {
      lastCountdownBeep = 0
      audio.play('beep', null, 1, 1)
    }

    const loc = session.local()
    const previousFoot = Math.floor(motion.state.phase / Math.PI)
    motion.update(loc, input.yaw, input.pitch, sprintRequested, settings.gameplay.viewBob, dt, fired)
    updateCamera(loc, dt)

    // Andere Spieler
    const seen = new Set()
    for (const st of session.remotes()) {
      const c = character(st.id)
      if (!c) continue
      seen.add(st.id)
      c.update(st, dt, time, r.camera)
    }
    for (const [id, c] of characters) {
      if (!seen.has(id)) c.root.visible = false
    }

    // Waffe in der Hand
    if (loc) {
      const look = input.takeLook()
      viewmodel.setVisible(loc.alive && !debugApi?.debugCam)
      viewmodel.update(loc.s, dt, look, time, { viewBob: settings.gameplay.viewBob, sprint: sprintRequested, motion: motion.state })
      // Schritte
      const speed = Math.hypot(loc.s.vx, loc.s.vz)
      if (loc.alive && speed > 1.5 && Math.floor(motion.state.phase / Math.PI) !== previousFoot) {
        audio.play('step', null, loc.s.low ? 0.3 : 0.6)
      }
    }

    for (const e of events) handleEvent(e)
    updateSkinEffects(time)
    fx.update(dt, r.camera.position)
    audio.setListener(r.camera.position.x, r.camera.position.y, r.camera.position.z, input.yaw)
    r.render(dt)

    hudAcc += dt
    if (hudAcc >= 1 / HUD_RATE) {
      hudAcc = 0
      emitHud(loc)
    }
  }

  // Nur im Entwicklungsmodus: feste Kamera für Screenshots/Tests (window.__omgArena.debugCam = {...})
  const debugApi = import.meta.env?.DEV ? (window.__omgWarfare = { debugCam: null, buttons: 0, session }) : null

  function updateCamera(loc, dt) {
    const cam = r.camera
    if (debugApi?.debugCam) {
      const d = debugApi.debugCam
      cam.position.set(d.x, d.y, d.z)
      cam.lookAt(d.tx, d.ty, d.tz)
      viewmodel.setVisible(false)
      return
    }
    shake = Math.max(0, shake - dt * 3)
    const hfov = settings.gameplay.fov
    let zoom = 1
    if (loc && loc.alive) {
      const s = loc.s
      const def = weaponDef(s)
      zoom = 1 + (def.adsZoom - 1) * motion.state.aim
      input.setZoom(zoom)
      camWorld.set(loc.x, loc.y + loc.eye, loc.z)
      cam.position.copy(camWorld)
      cam.position.x += Math.cos(input.yaw) * motion.state.sway
      cam.position.z -= Math.sin(input.yaw) * motion.state.sway
      cam.position.y += motion.state.rise + motion.state.restHeight
      const sx = (Math.random() - 0.5) * shake * 0.02
      const sy = (Math.random() - 0.5) * shake * 0.02
      cam.rotation.set(input.pitch + s.recoil + sy + motion.state.pitch, input.yaw + s.recoilYaw + sx + motion.state.yaw, 0)
      // Leichtes Neigen beim Sliden und Strafen
      const right = s.vx * Math.cos(input.yaw) - s.vz * Math.sin(input.yaw)
      cam.rotation.z = -right * 0.004 + (s.sliding ? 0.03 : 0) + motion.state.roll - motion.state.lean * 0.155
      lastLocalAlive = true
    } else if (deathCam) {
      // Todeskamera: hebt sich über die Stelle und schaut zum Gegner
      deathCam.t += dt
      const k = Math.min(1, deathCam.t / 1.2)
      cam.position.set(deathCam.x, deathCam.y + 1.6 + k * 2.2, deathCam.z)
      const killer = deathCam.killer ? characters.get(deathCam.killer) : null
      if (killer && killer.root.visible) {
        tmp.copy(killer.root.position)
        tmp.y += 1.2
        lookHelper.position.copy(cam.position)
        lookHelper.lookAt(tmp)
        cam.quaternion.slerp(lookHelper.quaternion, Math.min(1, dt * 4))
      } else {
        cam.rotation.x = Math.max(-1.2, cam.rotation.x - dt * 0.5)
      }
      lastLocalAlive = false
    }
    const aspect = cam.aspect
    const vfov = (2 * Math.atan(Math.tan((hfov * DEG) / 2) / aspect)) / DEG
    const target = Math.max(10, vfov / zoom)
    if (Math.abs(cam.fov - target) > 0.01) {
      cam.fov = target
      cam.updateProjectionMatrix()
    }
  }

  function emitHud(loc) {
    if (!onHud) return
    const s = loc?.s
    const def = s ? weaponDef(s) : WEAPONS.ar
    const cam = r.camera
    // Streuung in Pixel für das dynamische Fadenkreuz
    const h = canvas.clientHeight || 600
    const spreadDeg = s ? currentSpread(s) : 0
    const spreadPx = (Math.tan(spreadDeg * DEG) / Math.tan((cam.fov * DEG) / 2)) * (h / 2)
    hud.damage = hud.damage.filter((d) => time - d.t < 1.5)
    hud.messages = hud.messages.filter((m) => time - m.t < 2.6)
    hud.killfeed = hud.killfeed.filter((k) => time - k.t < 7)
    const board = session.scoreboard()
    const mine = board.find((b) => b.id === session.localId)
    onHud({
      time,
      phase: session.phase,
      countdown: Math.ceil(session.countdown),
      timeLeft: session.timeLeft,
      alive: loc ? loc.alive : false,
      hp: loc ? Math.ceil(loc.hp) : 0,
      maxHp: COMBAT.maxHp,
      protect: loc ? loc.protect > 0 : false,
      respawnIn: loc && !loc.alive && loc.respawn > 0 ? Math.ceil(loc.respawn) : null,
      weapon: s ? { id: WEAPON_ORDER[s.weapon], name: def.name, short: def.short, ammo: s[`ammo${s.weapon}`], mag: def.magazine } : null,
      reload: s && s.reloadTime > 0 ? 1 - s.reloadTime / def.reloadTime : null,
      weapons: WEAPON_ORDER.map((id, i) => ({ id, slot: i + 1, short: WEAPONS[id].short, ammo: s ? s[`ammo${i}`] : 0, active: s?.weapon === i })),
      speed: s ? Math.hypot(s.vx, s.vz) : 0,
      maxGroundSpeed: MOVEMENT.maxGroundSpeed,
      airborne: s ? !s.grounded : false,
      sliding: s ? !!s.sliding : false,
      aimT: motion.state.aim,
      scoped: !!(s && def.scope && motion.state.aim > 0.9),
      spreadPx,
      kills: mine?.kills ?? 0,
      deaths: mine?.deaths ?? 0,
      killLimit: session.match?.settings.killLimit ?? null,
      scoreboard: board,
      localId: session.localId,
      killfeed: hud.killfeed,
      hitmarker: hud.hitmarker && time - hud.hitmarker.t < 0.3 ? hud.hitmarker : null,
      damage: hud.damage.map((d) => ({ angle: d.angle - input.yaw, alpha: 1 - (time - d.t) / 1.5 })),
      messages: hud.messages,
      killedBy: hud.killedBy,
      ping: session.ping,
      fps,
      locked: input.locked,
    })
  }

  raf = requestAnimationFrame(frame)

  return {
    lock: () => input.lock(),
    unlock: () => input.unlock(),
    get locked() {
      return input.locked
    },
    get session() {
      return session
    },
    setSkins(next) {
      viewmodel.setSkins(next)
    },
    renderStats: () => ({ calls: r.info.render.calls, triangles: r.info.render.triangles, fps }),
    destroy() {
      running = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      stopWatchers.forEach((s) => s())
      input.dispose()
      for (const c of characters.values()) c.dispose()
      characters.clear()
      viewmodel.dispose()
      fx.dispose()
      details?.dispose()
      worldMesh.traverse((o) => o.geometry?.dispose())
      for (const m of Object.values(worldMaterials)) m.dispose()
      disposeWorldTextures()
      disposeSkinMaterials()
      disposeWeaponGeometries()
      disposeCharacterGeometries()
      session.dispose()
      r.dispose()
      if (debugApi) delete window.__omgWarfare
    },
  }
}

export { TICK_RATE }
