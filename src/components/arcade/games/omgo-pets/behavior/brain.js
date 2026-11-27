// Verhaltenslogik ("Gehirn") eines Haustiers – gemeinsam für Desktop Pet und Pet Hub.
//
// Zustandsautomat mit gewichteten Zufallsentscheidungen. Einflüsse: Bedürfnisse (Hunger, Energie, Laune),
// Persönlichkeit der Tierart, Tageszeit, Bindung, Nähe/Bewegung des Mauszeigers. Cooldowns verhindern, dass
// das Tier auf jede Mausbewegung reagiert – es soll aufmerksam wirken, aber nie bei der Arbeit stören.
//
// Das Gehirn kennt keine Darstellung: Es schreibt Zielwerte in avatar.pose, bewegt avatar.object und meldet
// Ereignisse (Partikel, Laute, Belohnungen) über onEvent an die jeweilige Szene.
//
// world (von der Szene):
//   mode           'desktop' | 'hub'
//   bounds()       { minX, maxX, minZ, maxZ } begehbarer Bereich (Desktop: minZ = maxZ = 0)
//   cursor()       { x, y, z, speed, present, over: 'head'|'body'|null, idleMs } in Weltkoordinaten oder null
//   spots          optionale Orte im Hub ({ bed: {x, z}, bowl: {x, z} })
//   options()      { reduced, interactions, dance }
//   music()        optional: Stand der Musik (core/musicGroove.js readGroove) – läuft Musik, tanzt das Tier mit
// pet (vom Pet-Store): needs() → { hunger, happiness, energy, bond, sleeping }, setSleeping, interact, spendEnergy
import * as THREE from 'three'

const rand = (a, b) => a + Math.random() * (b - a)
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
const clamp = THREE.MathUtils.clamp
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const wrapHalf = (x) => x - Math.round(x) // -0.5 … 0.5
const TAU = Math.PI * 2
// Tanzen: Vorlauf, damit die (leicht geglätteten) Bewegungen genau auf dem hörbaren Schlag liegen
const DANCE_LEAD = 0.035
// Tanzbewegungen je Stil (wechseln taktweise)
const DANCE_MOVES = {
  sway: [{ m: 'basic', w: 1 }],
  bob: [{ m: 'basic', w: 3 }, { m: 'shoulders', w: 1.5 }, { m: 'lean', w: 1.5 }],
  groove: [{ m: 'basic', w: 3 }, { m: 'wave', w: 1.5 }, { m: 'slide', w: 1.5 }, { m: 'spin', w: 0.6 }],
  rave: [{ m: 'basic', w: 3 }, { m: 'pump', w: 2 }, { m: 'spin', w: 0.5 }],
  headbang: [{ m: 'basic', w: 3 }, { m: 'guitar', w: 1.5 }],
  hyper: [{ m: 'basic', w: 3 }, { m: 'slide', w: 1 }],
}

function weighted(options) {
  const total = options.reduce((s, o) => s + Math.max(0, o.w), 0)
  if (total <= 0) return options[0]
  let r = Math.random() * total
  for (const o of options) {
    r -= Math.max(0, o.w)
    if (r <= 0) return o
  }
  return options[options.length - 1]
}

export function createBrain({ avatar, world, pet, onEvent = () => {} }) {
  const P = avatar.pose
  const obj = avatar.object
  const species = () => avatar.species
  const personality = () => species().personality ?? {}
  const L = () => avatar.length

  let state = null
  let yaw = obj.rotation.y
  let desiredYaw = 0
  let lookTarget = null // Weltpunkt, den der Kopf ansieht
  let smoothLook = null // geglättetes Blickziel
  let watching = false // schaut gerade den Mauszeiger an (mit Hysterese)
  let turnHold = 0 // wie lange der Blick schon weit seitlich liegt
  let idleLook = { yaw: 0, pitch: 0, tilt: 0, t: 0 }
  let jumpVy = 0
  let jumpY = 0
  let fxT = 0
  let auraT = 0
  let lastCursor = null
  let hungerIconT = 0
  let spinLock = false // Drehung wird direkt gesetzt (Pirouette beim Tanzen)
  let musicWake = 0 // wie lange schon laute Musik ein schlafendes Tier weckt
  const cd = { curious: rand(2, 5), play: rand(4, 8), beg: 10, self: 20, look: 0, pet: 0, dance: 0 }

  // Streicheln: langsame, wiederholte Bewegungen über Kopf/Rücken (Richtungswechsel = Striche)
  const stroke = { dist: 0, strokes: 0, lastDir: 0, window: 0, active: 0, sessionT: 0, rewardT: 0, sessions: 0 }

  // ---------- Zustände ----------

  function enter(name, data = {}) {
    if (state?.name === 'sleep' && name !== 'sleep') pet.setSleeping(false)
    state = { name, t: 0, data, phase: data.phase ?? null, pt: 0 }
    spinLock = false
    resetPose()
    STATES[name]?.enter?.(state)
  }

  function resetPose() {
    P.walk = 0
    P.lie = 0
    P.sleep = 0
    P.back = 0
    P.crouch = 0
    P.wave = 0
    P.eat = 0
    P.mouth = 0
    P.wag = 0
    P.lean = 0
    P.eyes = 'auto'
    P.eyeOpen = 1
    P.excite = 0
    P.gillsUp = 0
    P.headTilt = 0
    // Tanz-Kanäle bleiben stehen, die Hüllkurve blendet sie weich aus
    P.dance = 0
  }

  const phase = (s, name) => {
    s.phase = name
    s.pt = 0
  }

  const needs = () => pet.needs()
  const night = () => {
    const h = new Date().getHours()
    return h >= 22 || h < 6
  }

  /** Nächste Aktivität wählen (gewichteter Zufall). */
  function decide() {
    const n = needs()
    const p = personality()
    const o = world.options()
    const c = world.cursor()
    const idleLong = (c?.idleMs ?? 0) > 120000 // Benutzer arbeitet ohne Maus → Nickerchen-Zeit
    const tired = n.energy < 30
    const sleepW = (tired ? 7 : n.energy < 60 ? 0.7 : 0.12) * (0.6 + (p.sleepiness ?? 0.5)) * (night() ? 2.2 : 1) * (idleLong ? 2.5 : 1)
    const choice = weighted([
      { s: 'idle', w: 3 },
      { s: 'walk', w: (o.reduced ? 1 : 3.2) * (1 - (p.laziness ?? 0.5) * 0.45) * (n.hunger < 25 ? 0.5 : 1) * (tired ? 0.4 : 1) },
      { s: 'rest', w: 1.4 * (0.5 + (p.laziness ?? 0.5)) * (idleLong ? 1.8 : 1) },
      { s: 'sleep', w: sleepW },
      { s: 'beg', w: n.hunger < 28 && cd.beg <= 0 ? 4 : 0 },
      { s: 'self', w: !o.reduced && cd.self <= 0 && n.happiness > 55 && n.energy > 40 ? 0.6 * (p.playfulness ?? 0.5) : 0 },
      { s: 'spot', w: world.spots && n.energy < 45 ? 1.2 : 0 },
    ])
    switch (choice.s) {
      case 'walk':
        return enter('walk', { target: randomTarget() })
      case 'self': {
        cd.self = rand(35, 80)
        return enter('trick', { name: pick(['wag', 'roll', 'spin', 'jump', 'wag']), self: true })
      }
      case 'spot':
        return enter('walk', { target: { ...world.spots.bed }, then: 'sleep' })
      default:
        return enter(choice.s)
    }
  }

  function randomTarget() {
    const b = world.bounds()
    const x0 = obj.position.x
    const reach = world.mode === 'desktop' ? rand(0.6, 3.5) * L() : rand(0.8, 2.5)
    let x = clamp(x0 + (Math.random() < 0.5 ? -1 : 1) * reach, b.minX, b.maxX)
    // An der Wand umdrehen
    if (Math.abs(x - x0) < 0.3 * L()) x = clamp(x0 - Math.sign(x - x0 || 1) * reach, b.minX, b.maxX)
    const z = b.maxZ > b.minZ ? rand(b.minZ, b.maxZ) : 0
    return { x, z }
  }

  // ---------- Hindernisse (nur Pet Hub: world.colliders) ----------
  // Möbel sind Ellipsen in der Bodenebene. 'solid' wird umlaufen, 'ring' (Körbchen) hat einen festen Rand,
  // über den das Tier hineinhüpft bzw. wieder herausspringt.
  const colliders = () => world.colliders ?? []
  const bodyR = () => 0.3 * L()
  let hop = null // { fx, fz, fy, tx, tz, ty, t, dur, yaw }

  const ell = (o, x, z, rx, rz) => Math.hypot((x - o.x) / Math.max(0.01, rx), (z - o.z) / Math.max(0.01, rz))
  const outerD = (o, x, z, pad = bodyR()) => ell(o, x, z, o.rx + pad, o.rz + pad)
  const innerRx = (o) => Math.max(0.05, o.rx * o.inner - bodyR() * 0.7)
  const innerRz = (o) => Math.max(0.05, o.rz * o.inner - bodyR() * 0.7)
  const inBed = (o, x, z) => ell(o, x, z, o.rx * o.inner, o.rz * o.inner) < 1

  // Punkt radial (im Ellipsenraum) auf den Rand d = k schieben
  function toEll(o, p, rx, rz, k = 1) {
    let ex = (p.x - o.x) / rx
    let ez = (p.z - o.z) / rz
    const d = Math.hypot(ex, ez)
    if (d < 1e-4) (ex = 0), (ez = 1)
    else (ex /= d), (ez /= d)
    p.x = o.x + ex * rx * k
    p.z = o.z + ez * rz * k
    return p
  }

  function groundAt(x, z) {
    for (const o of colliders()) if (o.floor && o.kind === 'ring' && inBed(o, x, z)) return o.floor
    return 0
  }

  /** Ziel aus festen Möbeln heraus an deren Rand verlegen (z. B. Futter im Napf, Ball neben den Klötzen). */
  function resolveTarget(target) {
    const t = { x: target.x, z: target.z ?? 0 }
    const pr = bodyR()
    for (const o of colliders()) {
      if (outerD(o, t.x, t.z) >= 1) continue
      if (o.kind === 'ring' && inBed(o, t.x, t.z)) {
        if (ell(o, t.x, t.z, innerRx(o), innerRz(o)) > 1) toEll(o, t, innerRx(o), innerRz(o), 0.98)
      } else toEll(o, t, o.rx + pr, o.rz + pr, 1.02)
    }
    return t
  }

  /** Muss das Tier auf dem Weg zum Ziel über einen Körbchenrand? */
  function crossing(target) {
    const p = obj.position
    for (const o of colliders()) {
      if (o.kind !== 'ring') continue
      const petIn = inBed(o, p.x, p.z)
      const tgtIn = inBed(o, target.x, target.z)
      if (petIn !== tgtIn) return { o, enter: tgtIn }
    }
    return null
  }

  function startHop(tx, tz) {
    const p = obj.position
    const d = Math.hypot(tx - p.x, tz - p.z)
    const dur = 0.5 + d * 0.25
    hop = { fx: p.x, fz: p.z, fy: p.y, tx, tz, ty: groundAt(tx, tz), t: 0, dur, yaw: Math.atan2(tx - p.x, tz - p.z) }
    desiredYaw = hop.yaw
    jumpY = Math.max(jumpY, 0.001)
    jumpVy = (9.8 * dur) / 2 // Flugzeit = Hop-Dauer
    emit('sound', { kind: 'pounce' })
  }

  function updateHop(dt) {
    hop.t += dt
    const k = Math.min(1, hop.t / hop.dur)
    obj.position.x = hop.fx + (hop.tx - hop.fx) * k
    obj.position.z = hop.fz + (hop.tz - hop.fz) * k
    obj.position.y = hop.fy + (hop.ty - hop.fy) * k
    desiredYaw = hop.yaw
    P.walk = 0.2
    if (k >= 1) hop = null
  }

  // Ausweichen: Liegt ein festes Möbelstück auf der Geraden zum Ziel, auf dessen Tangente zulaufen
  function steer(dirX, dirZ, dist) {
    const p = obj.position
    const pr = bodyR()
    let best = null
    for (const o of colliders()) {
      if (o.kind === 'ring' && inBed(o, p.x, p.z)) continue
      const R = Math.max(o.rx, o.rz) + pr + 0.04
      const cx = o.x - p.x
      const cz = o.z - p.z
      const t = cx * dirX + cz * dirZ
      if (t <= 0 || t > dist + R) continue
      if (Math.abs(cx * dirZ - cz * dirX) >= R) continue
      if (!best || t < best.t) best = { t, cx, cz, R }
    }
    if (!best) return [dirX, dirZ]
    const cd = Math.hypot(best.cx, best.cz)
    const base = Math.atan2(best.cx, best.cz)
    const off = cd > best.R ? Math.asin(best.R / cd) : Math.PI / 2
    const want = Math.atan2(dirX, dirZ)
    const a1 = base + off
    const a2 = base - off
    const a = Math.abs(wrap(a1 - want)) < Math.abs(wrap(a2 - want)) ? a1 : a2
    return [Math.sin(a), Math.cos(a)]
  }

  /** Nach jeder Bewegung: Tier aus Möbeln herausdrücken (bzw. im Körbchen halten). */
  function resolveCollisions() {
    const p = obj.position
    for (const o of colliders()) {
      if (outerD(o, p.x, p.z) >= 1) continue
      if (o.kind === 'ring' && inBed(o, p.x, p.z)) {
        if (ell(o, p.x, p.z, innerRx(o), innerRz(o)) > 1) toEll(o, p, innerRx(o), innerRz(o), 1)
      } else toEll(o, p, o.rx + bodyR(), o.rz + bodyR(), 1.0005)
    }
  }

  // Bewegung zu einem Ziel. Gibt true zurück, wenn angekommen.
  function moveTo(rawTarget, dt, speedMul = 1, stopDist = 0.04) {
    if (hop) return false
    const target = colliders().length ? resolveTarget(rawTarget) : rawTarget
    const dx = target.x - obj.position.x
    const dz = (target.z ?? 0) - obj.position.z
    const dist = Math.hypot(dx, dz)
    if (dist < stopDist) {
      P.walk = 0
      return true
    }
    let dirX = dx / dist
    let dirZ = dz / dist
    if (colliders().length) {
      const cross = crossing(target)
      if (cross) {
        const { o } = cross
        const p = obj.position
        if (cross.enter) {
          // Bis an den Rand laufen, dann hineinhüpfen
          if (outerD(o, p.x, p.z) < 1.08) {
            startHop(target.x, target.z)
            return false
          }
          ;[dirX, dirZ] = [(o.x - p.x) / Math.hypot(o.x - p.x, o.z - p.z), (o.z - p.z) / Math.hypot(o.x - p.x, o.z - p.z)]
        } else {
          // Aus dem Körbchen springen: Landepunkt knapp hinter dem Rand Richtung Ziel
          let s = 0
          for (let i = 0; i < 40 && outerD(o, p.x + dirX * s, p.z + dirZ * s) < 1.1; i++) s += 0.05
          startHop(p.x + dirX * s, p.z + dirZ * s)
          return false
        }
      } else [dirX, dirZ] = steer(dirX, dirZ, dist)
    }
    desiredYaw = Math.atan2(dirX, dirZ)
    const align = Math.max(0, Math.cos(wrap(desiredYaw - yaw)))
    const speed = (species().speed ?? 0.3) * L() * speedMul * (needs().energy < 20 ? 0.7 : 1)
    const step = Math.min(dist, speed * dt * align)
    obj.position.x += dirX * step
    obj.position.z += dirZ * step
    P.walk = clamp(0.55 * speedMul * align + 0.15, 0, 1.3)
    P.walkSpeed = 7 * Math.sqrt(speedMul)
    return false
  }

  function faceUser(offset = 0) {
    desiredYaw = offset
  }

  function startJump(height) {
    // Anfangsgeschwindigkeit für die gewünschte Höhe (Welt-Einheiten)
    jumpVy = Math.sqrt(2 * 9.8 * height)
  }

  /** Pirouette über `beats` Schläge (Tanzen). */
  function startSpin(s, beat, beats) {
    s.data.spin = { b0: beat, beats, yaw0: yaw, dir: Math.random() < 0.5 ? -1 : 1 }
  }

  /** Seitwärts gleiten (Tanzschritt): Blick bleibt beim Benutzer, am Rand umkehren. */
  function slide(s, dt, speed) {
    const b = world.bounds()
    const x = obj.position.x + s.data.slideDir * speed * L() * dt
    if (x < b.minX + 0.2 * L() || x > b.maxX - 0.2 * L()) s.data.slideDir = -s.data.slideDir
    else obj.position.x = x
    faceUser(s.data.slideDir * 0.35)
  }

  function emit(type, data = {}) {
    onEvent(type, data)
  }

  function love(count = 2) {
    emit('love', { count })
  }

  const STATES = {
    idle: {
      enter(s) {
        s.dur = rand(2.5, 7) * (1 + (personality().laziness ?? 0.5) * 0.5)
        faceUser(rand(-0.6, 0.6))
      },
      update(s, dt) {
        if (s.t > s.dur) decide()
      },
    },

    rest: {
      enter(s) {
        s.dur = rand(8, 20)
        faceUser(rand(-0.7, 0.7))
      },
      update(s) {
        P.lie = 1
        P.eyeOpen = 0.75
        P.wag = 0.1
        if (s.t > s.dur) needs().energy < 40 && Math.random() < 0.6 ? enter('sleep', { phase: 'settle' }) : decide()
      },
    },

    walk: {
      update(s, dt) {
        const arrived = moveTo(s.data.target, dt, s.data.speed ?? 1)
        // Unterwegs gelegentlich kurz stehen bleiben
        if (!arrived && !s.data.then && s.t > 1.2 && Math.random() < dt * 0.08) return enter('idle')
        if (arrived || s.t > 14) {
          if (s.data.then) return enter(s.data.then)
          return Math.random() < 0.45 ? enter('idle') : decide()
        }
      },
    },

    sleep: {
      enter(s) {
        s.phase ??= 'yawn'
        if (s.phase === 'sleep') pet.setSleeping(true)
        s.dur = rand(30, 110) * (1 + (personality().sleepiness ?? 0.5)) * (world.mode === 'hub' ? 0.5 : 1)
        faceUser(rand(-0.5, 0.5))
      },
      update(s, dt) {
        s.pt += dt
        if (s.phase === 'yawn') {
          P.mouth = s.pt < 1.3 ? Math.sin((s.pt / 1.3) * Math.PI) : 0
          P.eyeOpen = 0.4
          P.headPitch = 0.3
          if (s.pt > 1.5) {
            emit('sound', { kind: 'yawn' })
            phase(s, 'settle')
          }
        } else if (s.phase === 'settle') {
          P.lie = 1
          P.eyeOpen = Math.max(0, 0.6 - s.pt * 0.4)
          if (s.pt > 1.8) {
            phase(s, 'sleep')
            pet.setSleeping(true)
          }
        } else if (s.phase === 'sleep') {
          P.lie = 1
          P.sleep = 1
          P.eyes = stroke.active > 0 ? 'happy' : 'closed'
          fxT -= dt
          if (fxT <= 0) {
            fxT = rand(1.6, 2.6)
            emit('sleepfx')
          }
          const n = needs()
          if ((s.t > s.dur && n.energy > 70) || n.energy >= 99.5 || s.t > s.dur * 2.5) phase(s, 'wake')
        } else if (s.phase === 'wake') {
          // Aufwachen: blinzeln, strecken, gähnen
          P.lie = s.pt < 1.4 ? 1 : 0
          P.eyeOpen = Math.min(1, s.pt * 0.6)
          P.mouth = s.pt > 0.6 && s.pt < 1.6 ? Math.sin(((s.pt - 0.6) / 1) * Math.PI) * 0.8 : 0
          P.headPitch = s.pt < 1.6 ? 0.35 : 0
          if (s.pt > 2.2) enter('idle')
        }
      },
    },

    curious: {
      enter(s) {
        s.dur = rand(3, 7)
        s.data.tilt = rand(0.18, 0.35) * (Math.random() < 0.5 ? -1 : 1)
        s.data.approach = Math.random() < 0.3 + needs().bond / 200
        if (Math.random() < 0.4) emit('icon', { type: 'question' })
      },
      update(s, dt) {
        const c = world.cursor()
        if (!c?.present || !near(c, 2.4)) {
          if (s.t > 1) return enter('idle')
        }
        P.headTilt = s.t > 0.6 ? s.data.tilt : 0
        P.gillsUp = 0.5
        P.wag = 0.25
        if (c) {
          lookTarget = { x: c.x, y: c.y, z: c.z }
          const dx = c.x - obj.position.x
          if (s.data.approach && Math.abs(dx) > 0.7 * L()) moveTo({ x: c.x - Math.sign(dx) * 0.55 * L(), z: world.mode === 'hub' ? c.z : 0 }, dt, 0.7)
          else turnToward(c, 0.9)
          // Schnelle Bewegung → spielen
          if (c.speed > 2.4 * L() && cd.play <= 0 && Math.random() < dt * 3 * (personality().playfulness ?? 0.5)) return startPlay()
        }
        if (s.t > s.dur) {
          cd.curious = rand(8, 18)
          enter('idle')
        }
      },
    },

    pounce: {
      enter(s) {
        s.phase = 'crouch'
        s.data.crouch = rand(0.45, 0.9)
        cd.play = rand(6, 13)
      },
      update(s, dt) {
        s.pt += dt
        const c = world.cursor()
        if (c) lookTarget = { x: c.x, y: c.y, z: c.z }
        if (s.phase === 'crouch') {
          P.crouch = 1
          P.wag = 1
          P.wagSpeed = 16
          P.gillsUp = 1
          P.eyeOpen = 1
          if (c) turnToward(c, 1)
          if (s.pt > s.data.crouch) {
            phase(s, 'leap')
            const tx = c ? c.x : obj.position.x
            const tz = world.mode === 'hub' && c ? c.z : obj.position.z
            const dist = Math.hypot(tx - obj.position.x, tz - obj.position.z)
            const reach = Math.min(dist, 1.1 * L())
            s.data.from = { x: obj.position.x, z: obj.position.z }
            s.data.to = dist > 0.01 ? { x: obj.position.x + ((tx - obj.position.x) / dist) * reach, z: obj.position.z + ((tz - obj.position.z) / dist) * reach } : s.data.from
            startJump(clamp((c?.y ?? 0.3) * 0.7, 0.18, 0.5) * (L() / 1))
            pet.spendEnergy(0.4)
            emit('sound', { kind: 'pounce' })
          }
        } else if (s.phase === 'leap') {
          P.crouch = 0
          P.mouth = s.pt > 0.15 && s.pt < 0.4 ? 1 : 0.2
          const k = Math.min(1, s.pt / 0.5)
          const b = world.bounds()
          obj.position.x = clamp(THREE.MathUtils.lerp(s.data.from.x, s.data.to.x, k), b.minX, b.maxX)
          obj.position.z = clamp(THREE.MathUtils.lerp(s.data.from.z, s.data.to.z, k), b.minZ, b.maxZ)
          // Fangversuch auf dem Höhepunkt
          if (!s.data.checked && s.pt > 0.25) {
            s.data.checked = true
            const head = avatar.point('mouth')
            const miss = world.mode === 'hub' ? Math.hypot(c?.x - head.x, c?.z - head.z) : Math.hypot(c?.x - head.x, c?.y - head.y)
            if (c?.present && miss < 0.45 * L()) s.data.caught = true
          }
          if (s.pt > 0.3 && jumpY <= 0.001) {
            phase(s, 'land')
            P.squash = 1
          }
        } else if (s.phase === 'land') {
          P.squash = 0
          if (s.pt > 0.3) {
            if (s.data.caught) {
              emit('caught')
              pet.interact('cursor')
              return enter('happy', { big: true })
            }
            return Math.random() < 0.45 && needs().energy > 30 ? enter('chase') : enter('idle')
          }
        }
      },
    },

    chase: {
      enter(s) {
        s.dur = rand(1.5, 3.5)
      },
      update(s, dt) {
        const c = world.cursor()
        if (!c?.present) return enter('idle')
        lookTarget = { x: c.x, y: c.y, z: c.z }
        P.wag = 0.8
        P.gillsUp = 0.8
        pet.spendEnergy(dt * 0.25)
        const target = { x: c.x, z: world.mode === 'hub' ? c.z : 0 }
        const arrived = moveTo(target, dt, 2.2, 0.3 * L())
        if (arrived && c.y < 0.7 * L() && cd.play <= 0.0) return enter('pounce')
        if (arrived && Math.random() < dt * 2) return enter('pounce')
        if (s.t > s.dur) enter('idle')
      },
    },

    happy: {
      enter(s) {
        s.dur = s.data.big ? 2.2 : 1.5
        s.data.hops = 0
        love(s.data.big ? 4 : 2)
        emit('sound', { kind: 'happy' })
      },
      update(s) {
        P.eyes = 'happy'
        P.wag = 1
        P.wagSpeed = 13
        P.gillsUp = 1
        P.excite = 1
        P.mouth = 0.3
        faceUser(0)
        if (jumpY <= 0.001 && s.data.hops < (s.data.big ? 2 : 1) && s.t > s.data.hops * 0.55) {
          s.data.hops++
          startJump(0.12 * L() + 0.05)
        }
        if (s.t > s.dur) enter(s.data.next ?? 'idle')
      },
    },

    petted: {
      enter(s) {
        s.data.wasSleeping = s.data.wasSleeping ?? false
        emit('sound', { kind: 'purr' })
      },
      update(s) {
        const c = world.cursor()
        P.eyes = 'happy'
        P.wag = 0.6
        P.wagSpeed = 7
        P.gillsUp = 0.6
        P.lie = s.data.wasSleeping ? 1 : 0.35
        if (c) {
          // Leicht in die streichelnde Hand lehnen
          const side = clamp((c.x - obj.position.x) / (0.5 * L()), -1, 1)
          P.lean = side * 0.8
          P.headTilt = side * 0.25
        }
        if (stroke.active <= 0) {
          if (s.data.wasSleeping && stroke.sessions < 3) return enter('sleep', { phase: 'sleep' })
          return enter('happy')
        }
      },
    },

    beg: {
      enter(s) {
        s.dur = rand(5, 9)
        cd.beg = rand(25, 45)
        emit('sound', { kind: 'beg' })
      },
      update(s, dt) {
        P.gillsUp = -0.7
        P.headPitch = 0.25
        P.eyeOpen = 1
        P.wag = 0.15
        faceUser(0)
        const c = world.cursor()
        lookTarget = c?.present ? { x: c.x, y: c.y, z: c.z } : { x: obj.position.x, y: 1.2, z: 3 }
        if (Math.floor(s.t / 2.2) !== Math.floor((s.t - dt) / 2.2)) startJump(0.04 + 0.02 * L())
        if (s.t > s.dur) enter('idle')
      },
    },

    eat: {
      enter(s) {
        s.phase = 'approach'
      },
      update(s, dt) {
        s.pt += dt
        const food = s.data.food // { x, z, y }
        lookTarget = { x: food.x, y: food.y ?? 0.02, z: food.z }
        P.gillsUp = 0.8
        P.wag = 0.6
        if (s.phase === 'approach') {
          // So weit herangehen, dass das Mäulchen am Futter ist
          const dx = food.x - obj.position.x
          const dz = (food.z ?? 0) - obj.position.z
          const d = Math.hypot(dx, dz)
          const reach = 0.42 * L()
          // (steht das Futter im Napf, endet moveTo am Napfrand – dann von dort aus fressen)
          const k = (d - reach) / Math.max(d, 1e-4)
          if (d > reach + 0.02 && !moveTo({ x: obj.position.x + dx * k, z: obj.position.z + dz * k }, dt, 1.4, 0.02)) {
            // unterwegs
          } else {
            desiredYaw = Math.atan2(dx, dz)
            phase(s, 'sniff')
          }
          if (s.t > 8) phase(s, 'sniff')
        } else if (s.phase === 'sniff') {
          P.headPitch = -0.35
          if (s.pt > 0.5) phase(s, 'eat')
        } else if (s.phase === 'eat') {
          P.eat = 1
          P.headPitch = -0.3
          P.eyes = 'happy'
          fxT -= dt
          if (fxT <= 0) {
            fxT = 0.35
            emit('crumbs')
            emit('sound', { kind: 'munch' })
          }
          s.data.onProgress?.(s.pt / 2.2)
          if (s.pt > 2.2) {
            s.data.onEaten?.()
            emit('ate', s.data)
            enter('happy', { big: !!s.data.special })
          }
        }
      },
    },

    trick: {
      enter(s) {
        s.dur = { spin: 1.3, jump: 1.2, wave: 2.4, roll: 3, wag: 2 }[s.data.name] ?? 1.5
        s.data.yaw0 = yaw
        faceUser(0)
        if (s.data.name === 'jump') {
          P.crouch = 1
          s.data.jumped = false
        }
        if (s.data.name === 'spin') startJump(0.06 * L() + 0.04)
      },
      update(s) {
        const name = s.data.name
        P.wag = 0.5
        if (name === 'spin') {
          const k = Math.min(1, s.t / 1.1)
          const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
          yaw = s.data.yaw0 + e * Math.PI * 2
          desiredYaw = yaw
          P.eyes = 'happy'
        } else if (name === 'jump') {
          if (!s.data.jumped && s.t > 0.35) {
            s.data.jumped = true
            P.crouch = 0
            startJump(0.38 * L() + 0.1)
            emit('sound', { kind: 'jump' })
          }
          P.gillsUp = 1
          P.excite = 1
        } else if (name === 'wave') {
          P.wave = 1
          P.eyes = 'happy'
          P.headTilt = 0.2
        } else if (name === 'roll') {
          P.back = s.t < s.dur - 0.7 ? 1 : 0
          P.eyes = 'happy'
          P.wag = 1
        } else if (name === 'wag') {
          P.wag = 1
          P.wagSpeed = 15
          P.eyes = 'happy'
          P.gillsUp = 1
          P.excite = 1
        }
        if (s.t > s.dur) {
          if (!s.data.self) emit('trickDone', { name })
          enter(s.data.self ? 'idle' : 'happy')
        }
      },
    },

    fetch: {
      // Ball holen (Pet Hub): hinlaufen, aufnehmen, zurückbringen
      enter(s) {
        s.phase = 'run'
      },
      update(s, dt) {
        s.pt += dt
        const ball = s.data.ball
        P.wag = 1
        P.gillsUp = 1
        if (s.phase === 'run') {
          lookTarget = { x: ball.pos.x, y: ball.pos.y, z: ball.pos.z }
          const arrived = moveTo({ x: ball.pos.x, z: ball.pos.z }, dt, 2.3, 0.32 * L())
          if (arrived && ball.pos.y < 0.25 * L()) {
            ball.held = true
            emit('sound', { kind: 'pounce' })
            phase(s, 'return')
          }
          if (s.t > 12) return enter('idle')
        } else if (s.phase === 'return') {
          const home = s.data.home
          lookTarget = null
          if (moveTo(home, dt, 1.6, 0.06)) {
            ball.held = false
            ball.drop = true
            emit('fetched')
            pet.spendEnergy(0.8)
            enter('happy', { big: true })
          }
        }
      },
    },

    follow: {
      // Dem Mauszeiger folgen (Minispiele im Hub); endet nur von außen
      update(s, dt) {
        const c = world.cursor()
        P.gillsUp = 0.8
        if (!c?.present) {
          P.walk = 0
          return
        }
        lookTarget = { x: c.x, y: 0.1, z: c.z }
        const b = world.bounds()
        moveTo({ x: clamp(c.x, b.minX, b.maxX), z: clamp(c.z, b.minZ, b.maxZ) }, dt, s.data.speed ?? 2.4, 0.05)
        P.wag = 0.7
      },
    },

    dance: {
      // Tanzen zur Musik (world.music). Der Stil kommt aus der Analyse: ruhig wiegen, nicken, grooven, raven,
      // headbangen oder wild hüpfen. Alle Bewegungen hängen an einer eigenen Beat-Uhr, die auf die Phase der Musik
      // einrastet – so bleibt der Tanz flüssig, auch wenn die Analyse kurz schwankt.
      enter(s) {
        s.dur = rand(50, 100) // danach kurz verschnaufen
        s.data.beat = 0
        s.data.lastBeat = 0
        s.data.move = 'basic'
        s.data.moveBar = -1
        s.data.slideDir = Math.random() < 0.5 ? -1 : 1
        s.data.jumpedFor = -1
        s.data.drops = world.music?.()?.drops ?? 0
        s.data.seed = rand(0, 9)
        s.data.spin = null
        s.data.cheerT = rand(15, 30)
        faceUser(rand(-0.25, 0.25))
      },
      update(s, dt) {
        const m = world.music?.()
        if (!m?.playing) return enter('idle')
        const o = world.options()
        const red = o.reduced ? 0.5 : 1
        const measured = m.measured && m.conf > 0.04
        const style = measured ? m.style : 'sway'
        const bpm = measured ? clamp(m.bpm, 50, 210) : 84
        const E = measured ? m.energy : 0.25
        const I = measured ? m.intensity : 0.35
        const tired = needs().energy < 20

        // Beat-Uhr: läuft im Tempo und rastet weich auf die gemessene Phase ein
        s.data.beat += (dt * bpm) / 60
        if (measured) s.data.beat += wrapHalf(m.beat + (DANCE_LEAD * bpm) / 60 - s.data.beat) * Math.min(1, dt * 8)
        const b = s.data.beat
        const bi = Math.floor(b)
        const ph = b - bi
        const newBeat = bi !== s.data.lastBeat
        s.data.lastBeat = bi
        const theta = TAU * b
        const down = (1 + Math.cos(theta)) / 2 // 1 auf dem Schlag, 0 dazwischen
        const hit = Math.exp(-ph * 7) // scharfer Akzent direkt nach dem Schlag
        const side = Math.sin(Math.PI * b) // links/rechts über zwei Schläge
        const bar = Math.floor(b / 4)

        // Neue Bewegung zu Beginn jedes zweiten Takts
        if (newBeat && bi % 8 === 0 && bar !== s.data.moveBar) {
          s.data.moveBar = bar
          let move = weighted(DANCE_MOVES[style] ?? DANCE_MOVES.sway).m
          if ((move === 'spin' || move === 'slide') && (o.reduced || E < 0.55)) move = 'basic'
          s.data.move = move
          s.data.slideDir = -s.data.slideDir
          if (move === 'spin') startSpin(s, b, 2)
        }
        const move = s.data.move

        // Drop: nach einer ruhigen Passage geht die Musik voll los → Pirouette, Sprung, Noten
        if (m.drops > s.data.drops) {
          s.data.drops = m.drops
          if (!o.reduced) {
            startSpin(s, b, 2)
            if (jumpY <= 0.001) startJump(0.16 * L() + 0.04)
          }
          emit('dancefx', { big: true })
          love(2)
        }

        P.dance = 1
        P.lie = 0
        P.crouch = 0
        P.mouth = 0
        P.excite = 0
        P.gillsUp = 0.4
        P.eyes = 'auto'
        P.eyeOpen = 1
        P.lean = 0
        let bob = 0
        let sway = 0
        let nod = 0
        let tilt = 0
        let twist = 0
        let step = 0
        let paw = 0
        let amp = (0.35 + 0.65 * I) * red
        const beatSpeed = (TAU * bpm) / 60 // ein Schwanzwedeln pro Schlag

        switch (style) {
          case 'bob': {
            // Hip-Hop / Lo-Fi / R&B: Kopfnicken und lockeres In-die-Knie-Gehen
            nod = Math.pow(down, 1.6) * (0.55 + 0.45 * I)
            bob = down * down * (0.3 + 0.4 * I)
            sway = side * 0.35
            tilt = side * 0.3
            twist = move === 'shoulders' ? Math.sin(theta) * 0.6 : side * 0.15
            if (move === 'lean') P.lean = side * 0.8
            // Schnelle, dichte Musik im Half-Time (z. B. Drum & Bass): Füße mit, kleine Hopser auf 2 und 4
            if (E > 0.8) {
              step = side * 0.7
              if (newBeat && bi % 2 === 1 && !o.reduced && jumpY <= 0.001) startJump(0.05 * L() + 0.02)
            }
            P.wag = 0.6
            P.wagSpeed = beatSpeed
            break
          }
          case 'groove': {
            // Pop / Funk / Disco: federn auf jedem Schlag, Schritte, Hüfte, mal winken, mal seitwärts gleiten
            bob = Math.pow(Math.max(0, Math.cos(theta)), 2) * (0.35 + 0.45 * I)
            step = side * (0.5 + 0.5 * I)
            sway = side * 0.5
            twist = side * 0.45
            nod = down * 0.35
            tilt = -side * 0.3
            if (move === 'wave') {
              paw = 0.6 + 0.4 * down
              P.eyes = 'happy'
            }
            if (move === 'slide') slide(s, dt, 0.5)
            if (bar % 2 === 1) P.eyes = 'happy'
            P.wag = 0.85
            P.wagSpeed = beatSpeed
            break
          }
          case 'rave': {
            // EDM / House / Techno: springen, sodass die Landung auf dem Schlag liegt, Kopf im Takt, Pfote pumpt
            nod = hit * (0.6 + 0.4 * I)
            sway = side * 0.25
            twist = Math.sin((Math.PI * b) / 2) * 0.2
            P.excite = 1
            P.gillsUp = 1
            if (bar % 2 === 0) P.eyes = 'happy'
            if (move === 'pump') paw = down * down * 0.9
            const h = (0.07 * L() + 0.03) * (0.6 + 0.4 * I)
            const airBeats = 2 * Math.sqrt((2 * h) / 9.8) * (bpm / 60)
            const every = I > 0.7 ? 1 : 2
            if (!o.reduced && airBeats < 0.9 && (bi + 1) % every === 0 && ph >= 1 - airBeats && s.data.jumpedFor !== bi && jumpY <= 0.001) {
              s.data.jumpedFor = bi
              startJump(h)
            }
            bob = hit * (o.reduced ? 0.6 : 0.35)
            P.wag = 1
            P.wagSpeed = beatSpeed * 2
            break
          }
          case 'headbang': {
            // Rock / Metal: Kopf hart runter auf dem Schlag (mit Ausholen davor), breiter Stand, Luftgitarre
            const windup = ph > 0.6 ? (ph - 0.6) / 0.4 : 0
            nod = Math.pow(hit, 0.6) * (0.8 + 0.3 * I) - windup * 0.3
            bob = hit * 0.45
            P.crouch = 0.35
            sway = side * 0.15
            P.mouth = hit * 0.7
            if (bar % 4 === 3) P.eyes = 'closed'
            if (move === 'guitar') paw = 0.45 + 0.25 * Math.sin(theta * 2)
            P.wag = 1
            P.wagSpeed = beatSpeed * 2
            amp = (0.55 + 0.45 * I) * red
            break
          }
          case 'hyper': {
            // Sehr schnell (Drum & Bass, Punk, Hardcore): flinke Füße, Hüfte im halben Tempo, kleine Hopser
            step = side * (0.8 + 0.2 * I)
            bob = Math.pow(Math.max(0, Math.cos(theta)), 2) * 0.45
            nod = hit * 0.6
            twist = Math.sin((Math.PI * b) / 2) * 0.6
            sway = Math.sin((Math.PI * b) / 2) * 0.3
            P.excite = 1
            P.gillsUp = 1
            P.mouth = 0.25
            if (move === 'slide') slide(s, dt, 0.7)
            if (newBeat && bi % 2 === 0 && I > 0.6 && !o.reduced && jumpY <= 0.001) startJump(0.04 * L() + 0.015)
            P.wag = 1
            P.wagSpeed = beatSpeed * 2
            break
          }
          default: {
            // Ruhig (Ballade, Ambient, Klassik – oder die Musik ist nicht messbar): sanft hin und her wiegen
            const cyc = bpm > 100 ? 4 : 2 // ein Hin und Her über 2 bzw. 4 Schläge
            const a = Math.sin((TAU * b) / cyc)
            sway = a * (0.7 + 0.3 * E)
            tilt = a * 0.8
            twist = a * 0.25
            bob = ((1 - Math.cos((2 * TAU * b) / cyc)) / 2) * 0.2
            nod = Math.sin(theta) * 0.12
            P.eyeOpen = 0.8
            if ((s.t + s.data.seed) % 9 < 4) P.eyes = 'happy' // genießt die Musik
            P.wag = 0.35
            P.wagSpeed = (beatSpeed * 2) / cyc
            amp = (0.6 + 0.4 * I) * red
          }
        }

        // Müde: im Liegen nur noch mit dem Kopf mitwippen
        if (tired) {
          P.lie = 1
          bob = step = paw = 0
          twist *= 0.3
          sway *= 0.4
        }

        P.dBob = bob * amp
        P.dSway = sway * amp
        P.dNod = nod * amp
        P.dTilt = tilt * amp
        P.dTwist = twist * amp
        P.dStep = step * amp
        P.dPaw = paw * Math.min(1, amp + 0.3)

        // Pirouette
        if (s.data.spin) {
          const sp = s.data.spin
          const k = Math.min(1, (b - sp.b0) / sp.beats)
          const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
          yaw = sp.yaw0 + e * TAU * sp.dir
          desiredYaw = yaw
          spinLock = true
          if (k >= 1) {
            s.data.spin = null
            spinLock = false
          }
        } else if (move !== 'slide') faceUser(Math.sin((Math.PI * b) / 8) * 0.3) // dreht sich über die Takte leicht hin und her

        // Musiknoten über dem Kopf – je wilder die Musik, desto öfter
        if (newBeat && bi % 4 === 0 && Math.random() < (measured ? 0.25 + 0.6 * E : 0.3)) emit('dancefx', {})
        // Tanzen macht gute Laune
        s.data.cheerT -= dt
        if (s.data.cheerT <= 0) {
          s.data.cheerT = rand(25, 40)
          pet.interact('dance')
        }

        // Kurze Verschnaufpause, dann geht's weiter (bei ruhiger Musik einfach weiter wiegen)
        if (s.t > s.dur && style !== 'sway') {
          cd.dance = rand(3, 7)
          enter('idle')
        }
      },
    },

    greet: {
      enter(s) {
        s.dur = 3.2
        emit('icon', { type: 'exclaim' })
        emit('sound', { kind: 'greet' })
      },
      update(s, dt) {
        const c = world.cursor()
        const b = world.bounds()
        const target = c?.present ? { x: clamp(c.x, b.minX, b.maxX), z: world.mode === 'hub' ? clamp(c.z, b.minZ, b.maxZ) : 0 } : { x: obj.position.x, z: b.maxZ }
        P.eyes = 'happy'
        P.wag = 1
        P.excite = 1
        P.gillsUp = 1
        if (s.t < 1.4) moveTo(target, dt, 2, 0.5 * L())
        else {
          faceUser(0)
          if (jumpY <= 0.001 && Math.random() < 0.08) startJump(0.1 * L() + 0.04)
        }
        if (Math.floor(s.t / 0.7) !== Math.floor((s.t - dt) / 0.7)) love(2)
        if (s.t > s.dur) {
          pet.interact('greet')
          enter('idle')
        }
      },
    },
  }

  function near(c, radiusLengths) {
    const dx = c.x - obj.position.x
    const dz = world.mode === 'hub' ? c.z - obj.position.z : 0
    const dy = world.mode === 'desktop' ? Math.max(0, c.y - avatar.height) : 0
    return Math.hypot(dx, dz, dy) < radiusLengths * L()
  }

  function turnToward(c, amount = 1) {
    const ang = Math.atan2(c.x - obj.position.x, (world.mode === 'hub' ? c.z : 2) - obj.position.z)
    desiredYaw = ang * amount
  }

  function startPlay() {
    if (needs().energy < 15) return enter('idle')
    enter('pounce')
  }

  // ---------- Streicheln ----------
  function updateStroke(c, dt) {
    stroke.window -= dt
    stroke.active -= dt
    if (!c?.present || !c.over || !world.options().interactions) {
      if (stroke.window <= 0) {
        stroke.strokes = 0
        stroke.dist = 0
      }
      return
    }
    const slow = c.speed > 0.08 * L() && c.speed < 3.2 * L()
    if (!slow || !lastCursor) return
    const dx = c.x - lastCursor.x
    const dir = Math.sign(dx)
    stroke.dist += Math.abs(dx)
    if (dir && dir !== stroke.lastDir && stroke.dist > 0.08 * L()) {
      stroke.strokes++
      stroke.lastDir = dir
      stroke.window = 1.6
      // Ab dem zweiten Strich zählt es als Streicheln (ein Klick oder ein einmaliges Drüberfahren nicht)
      if (stroke.strokes >= 2) {
        if (stroke.active <= 0) stroke.sessions++
        stroke.active = 1.1
        onStroke()
      }
    }
  }

  function onStroke() {
    const busy = ['eat', 'trick', 'fetch', 'follow', 'greet', 'pounce'].includes(state.name)
    if (busy) return
    if (state.name !== 'petted') {
      const wasSleeping = state.name === 'sleep' && state.phase === 'sleep'
      if (wasSleeping && stroke.sessions >= 3) {
        stroke.sessions = 0
        enter('sleep', { phase: 'wake' })
        return
      }
      enter('petted', { wasSleeping })
    }
    stroke.rewardT -= 1
    if (stroke.rewardT <= 0) {
      stroke.rewardT = 3
      love(1)
    }
    if (cd.pet <= 0) {
      cd.pet = 2.5
      pet.interact('pet')
    }
  }

  // ---------- Hauptschleife ----------

  function update(dt) {
    for (const k of Object.keys(cd)) cd[k] -= dt
    if (!state) enter('idle')
    state.t += dt
    lookTarget = null

    const c = world.cursor()
    const opts = world.options()
    updateStroke(c, dt)
    if (c) lastCursor = { x: c.x, y: c.y, z: c.z }

    // Reaktionen auf den Mauszeiger – nur in ruhigen Zuständen und mit Cooldowns
    const calm = ['idle', 'walk', 'rest'].includes(state.name)
    if (opts.interactions && c?.present && calm && near(c, 2)) {
      const p = personality()
      if (c.speed > 2.6 * L() && cd.play <= 0 && needs().energy > 25 && Math.random() < dt * 1.5 * (p.playfulness ?? 0.5)) startPlay()
      else if (cd.curious <= 0 && Math.random() < dt * 0.9 * (p.curiosity ?? 0.5)) enter('curious')
    }

    // Musik läuft: aus ruhigen Zuständen heraus mittanzen
    const music = world.music?.()
    const groove = !!music?.playing && opts.dance !== false
    if (groove && ['idle', 'walk', 'rest'].includes(state.name) && cd.dance <= 0 && needs().energy > 8) enter('dance')
    // Laute, wilde Musik weckt ein schlafendes Tier auf (außer es ist völlig erschöpft)
    if (groove && state.name === 'sleep' && state.phase === 'sleep' && music.measured && music.intensity > 0.75 && needs().energy > 30) {
      musicWake += dt
      if (musicWake > 4) {
        musicWake = 0
        enter('sleep', { phase: 'wake' })
      }
    } else musicWake = 0

    STATES[state.name]?.update(state, dt)

    // Kopf: Blickziel oder entspanntes Umsehen
    idleLook.t -= dt
    if (idleLook.t <= 0) {
      idleLook = {
        yaw: rand(-0.7, 0.7),
        pitch: rand(-0.1, 0.25),
        tilt: Math.random() < 0.25 ? rand(-0.3, 0.3) : 0,
        t: rand(1.5, 4.5),
      }
    }
    const calmLook = ['idle', 'rest', 'walk'].includes(state.name)
    // Hysterese: ab 2,2 Körperlängen hinschauen, erst ab 2,8 wieder wegschauen (kein Flackern an der Grenze)
    const watchable = calmLook && opts.interactions && c?.present
    watching = watchable && near(c, watching ? 2.8 : 2.2)
    if (!lookTarget && watching) lookTarget = { x: c.x, y: c.y, z: c.z }
    applyLook(calmLook, dt)

    // Drehung
    if (!spinLock && (state.name !== 'trick' || state.data.name !== 'spin')) {
      const diff = wrap(desiredYaw - yaw)
      yaw += clamp(diff, -dt * 5, dt * 5)
    }
    obj.rotation.y = yaw

    // Sprungphysik
    if (jumpVy !== 0 || jumpY > 0) {
      jumpVy -= 9.8 * dt
      jumpY += jumpVy * dt
      if (jumpY <= 0) {
        if (jumpVy < -0.8) P.squash = 0.8
        jumpY = 0
        jumpVy = 0
      }
    } else if (P.squash > 0) P.squash = Math.max(0, P.squash - dt * 6)
    P.jump = jumpY

    // Im sichtbaren Bereich bleiben, nicht durch Möbel laufen
    const b = world.bounds()
    if (hop) updateHop(dt)
    obj.position.x = clamp(obj.position.x, b.minX, b.maxX)
    obj.position.z = clamp(obj.position.z, b.minZ, b.maxZ)
    if (!hop && colliders().length) {
      // Möbel haben Vorrang vor dem begehbaren Rechteck (etwas Spielraum bis zur Wand), sonst würde das Tier
      // zwischen Wand und Körbchen hin- und hergeschoben
      resolveCollisions()
      obj.position.x = clamp(obj.position.x, b.minX - 0.2, b.maxX + 0.2)
      obj.position.z = clamp(obj.position.z, b.minZ - 0.2, b.maxZ + 0.2)
      obj.position.y = groundAt(obj.position.x, obj.position.z)
    }

    // Idle-Effekte (Cosmetics) und Hunger-Symbol
    const aura = avatar.effects.aura
    if (aura && state.name !== 'sleep') {
      auraT -= dt * (aura.rate ?? 1)
      if (auraT <= 0) {
        auraT = rand(0.6, 1.4)
        emit('aura')
      }
    }
    const n = needs()
    hungerIconT -= dt
    let icon = null
    if (n.hunger < 25 && state.name !== 'sleep' && state.name !== 'eat') {
      if (world.mode === 'hub' || state.name === 'beg') icon = 'hungry'
      else if (hungerIconT > 0) icon = 'hungry'
      else if (hungerIconT < -24) hungerIconT = 6 // auf dem Desktop nur ab und zu
    }
    emit('status', { icon })
  }

  function applyLook(calm, dt) {
    if (lookTarget) {
      // Blickziel weich nachführen (filtert Mauszittern und Sprünge der Projektion heraus)
      const k = Math.min(1, dt * 7)
      if (!smoothLook) smoothLook = { ...lookTarget }
      else for (const a of ['x', 'y', 'z']) smoothLook[a] += (lookTarget[a] - smoothLook[a]) * k
      // Stabiler Bezugspunkt: Kopfhöhe über dem Tier statt des animierten Gesichts (keine Rückkopplung)
      const ox = obj.position.x
      const oy = obj.position.y + avatar.height * 0.75
      const oz = obj.position.z
      const dx = smoothLook.x - ox
      const dy = smoothLook.y - oy
      // Auf dem Desktop sitzt der Mauszeiger "vor" dem Tier (Richtung Benutzer) – nie dahinter
      const dz = world.mode === 'desktop' ? 1.2 * L() : smoothLook.z - oz
      // Mindestabstand: ganz nah am Kopf ändern sich Winkel sonst sprunghaft
      const horiz = Math.max(Math.hypot(dx, dz), 0.7 * L())
      const local = wrap(Math.atan2(dx, dz) - yaw)
      const pitch = Math.atan2(dy, horiz)
      P.headYaw = clamp(local, -1.0, 1.0)
      P.headPitch = clamp(pitch, -0.45, 0.55)
      P.eyeX = clamp(local * 0.8, -1, 1)
      P.eyeY = clamp(pitch * 1.1, -1, 1)
      // Weit seitlich → Körper mitdrehen, aber erst nach kurzer Zeit und nicht ständig
      turnHold = calm && Math.abs(local) > 1.0 && state.name !== 'walk' ? turnHold + dt : 0
      if (turnHold > 0.6 && cd.look <= 0) {
        desiredYaw = yaw + local * 0.7
        cd.look = 1.5
        turnHold = 0
      }
    } else {
      smoothLook = null
      turnHold = 0
    }
    if (lookTarget) return
    if (state.name === 'eat' || state.name === 'sleep' || state.name === 'beg') {
      P.headYaw = 0
      P.eyeX = 0
      P.eyeY = 0
    } else {
      P.headYaw = calm ? idleLook.yaw * (state.name === 'walk' ? 0.3 : 1) : 0
      if (!['pounce', 'trick', 'eat'].includes(state.name)) P.headPitch = calm ? idleLook.pitch : 0
      if (state.name === 'idle' || state.name === 'rest') P.headTilt = idleLook.tilt
      P.eyeX = P.headYaw * 0.5
      P.eyeY = 0
    }
  }

  // ---------- Kommandos von außen ----------

  /** Anklicken: aufwecken bzw. kurz zum Benutzer schauen. */
  function poke() {
    if (state.name === 'sleep') {
      if (state.phase === 'sleep' || state.phase === 'settle') enter('sleep', { phase: 'wake' })
      return
    }
    if (['eat', 'fetch', 'follow'].includes(state.name)) return
    enter('happy')
  }

  function feed(food) {
    if (state.name === 'sleep') pet.setSleeping(false)
    enter('eat', { ...food })
  }

  function trick(name) {
    if (state.name === 'eat') return false
    enter('trick', { name })
    return true
  }

  function fetch(ball, home) {
    enter('fetch', { ball, home })
  }

  function follow(on, speed) {
    if (on) enter('follow', { speed })
    else if (state.name === 'follow') enter('happy')
  }

  function greet() {
    enter('greet')
  }

  /** Streicheln über das Menü (ohne Mausbewegung): kurze Kuschel-Animation. */
  function cuddle() {
    if (['eat', 'fetch', 'follow'].includes(state.name)) return
    stroke.active = 2.4
    enter('petted', { wasSleeping: false })
    love(3)
    pet.interact('pet')
  }

  function sleepNow() {
    enter('sleep', { phase: 'yawn' })
  }

  function wake() {
    if (state.name === 'sleep') enter('sleep', { phase: 'wake' })
  }

  function setPosition(x, z = 0) {
    obj.position.set(x, 0, z)
  }

  // Startzustand: schlief das Tier zuletzt, schläft es weiter
  if (pet.needs().sleeping) enter('sleep', { phase: 'sleep' })
  else enter('idle')

  return {
    update,
    poke,
    feed,
    trick,
    fetch,
    follow,
    greet,
    cuddle,
    sleepNow,
    wake,
    setPosition,
    get state() {
      return state?.name
    },
    get phase() {
      return state?.phase
    },
    get busy() {
      return ['eat', 'trick', 'fetch', 'greet'].includes(state?.name)
    },
    get petting() {
      return stroke.active > 0
    },
    get sleeping() {
      return state?.name === 'sleep' && state.phase === 'sleep'
    },
  }
}
