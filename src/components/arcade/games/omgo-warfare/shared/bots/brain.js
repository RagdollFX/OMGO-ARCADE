// Bot-KI. Bots spielen nach denselben Regeln wie Menschen: Sie erzeugen pro Tick eine ganz normale
// Eingabe (laufen, Blickrichtung, springen, sliden, schießen, nachladen, Waffe wechseln), die durch
// dieselbe Movement- und Waffenlogik läuft. Kein Wallhack: gesehen wird nur, was im Sichtfeld liegt
// und freie Sichtlinie hat; gehört werden Schüsse in der Nähe.
//
// Zustandsautomat:
//   roam        Map erkunden (zufällige Ziele im Navigationsgraphen)
//   investigate zu gehörten Schüssen gehen
//   engage      Ziel sichtbar: zielen, schießen, ausweichen (Strafe/Sprünge), Abstand halten, flankieren
//   chase       Ziel verloren: zur letzten bekannten Position
//   cover       Deckung suchen (Nachladen unter Beschuss)
//   retreat     Rückzug bei wenig Leben, bis die Regeneration greift
//
// Schwierigkeitsgrade (config.js → BOT_DIFFICULTY) steuern Reaktionszeit, Zielfehler, Drehgeschwindigkeit,
// Sichtfeld, Waffenwahl, Movement-Fähigkeiten (Bhop, Slide) und Taktik (Deckung, Flanken).
import { BOT_DIFFICULTY, WEAPONS, WEAPON_ORDER, COMBAT, MOVEMENT } from '../config.js'
import { BTN } from '../movement.js'
import { headTop } from '../combat.js'
import { DEG, angleDiff, lookAngles, wrapAngle, clamp } from '../math.js'

const PERCEIVE_EVERY = 0.1
const MEMORY = 6 // Sekunden, die ein verlorenes Ziel verfolgt wird

/** Wunschabstand und bevorzugte Waffe je Entfernung. */
function preferredWeapon(dist, allowed) {
  const has = (w) => allowed.includes(w)
  if (dist < 7 && has('shotgun')) return 'shotgun'
  if (dist < 14 && has('smg')) return 'smg'
  if (dist > 32 && has('sniper')) return 'sniper'
  if (has('ar')) return 'ar'
  return allowed[0]
}

const PREF_DIST = { shotgun: 4, smg: 9, ar: 16, sniper: 30, pistol: 12 }

export function createBrain(match, me) {
  const rand = () => match.rng()
  const range = (a, b) => a + (b - a) * rand()
  const diffOf = () => BOT_DIFFICULTY[me.difficulty] ?? BOT_DIFFICULTY.normal

  const b = {
    state: 'roam',
    target: null,
    visible: false,
    seenTime: 0,
    lastSeen: null,
    lastSeenAt: -99,
    reaction: 0,
    heard: null,
    heardAt: -99,
    aimYaw: 0,
    aimPitch: 0,
    errYaw: 0,
    errPitch: 0,
    aimHead: false,
    aimSwitch: 0,
    path: null,
    pathIdx: 0,
    goal: null,
    repath: 0,
    stuck: 0,
    lastX: 0,
    lastZ: 0,
    strafe: 1,
    strafeTimer: 0,
    burst: 0,
    pause: 0,
    perceive: rand() * PERCEIVE_EVERY,
    weaponWant: 'ar',
    weaponTimer: 0,
    slideTimer: 0,
    hopping: false,
    hopDecide: 0,
    stateTime: 0,
    flankGoal: null,
    lastFire: false,
    time: 0,
  }

  const eye = (p) => ({ x: p.s.x, y: p.s.y + p.s.eye, z: p.s.z })

  // ---------- Wahrnehmung ----------
  function canSee(p, d) {
    const e = eye(me)
    const dist = Math.hypot(p.s.x - e.x, p.s.z - e.z)
    if (dist > d.viewRange) return false
    const { yaw } = lookAngles(e.x, e.y, e.z, p.s.x, p.s.y + 1, p.s.z)
    const inFov = Math.abs(angleDiff(b.aimYaw, yaw)) < (d.fov * DEG) / 2 || dist < 3
    if (!inFov) return false
    const h = p.s.low ? 0.7 : 1.5
    return (
      match.world.lineOfSight(e.x, e.y, e.z, p.s.x, p.s.y + h, p.s.z) ||
      match.world.lineOfSight(e.x, e.y, e.z, p.s.x, p.s.y + 0.6, p.s.z)
    )
  }

  function perceive(d) {
    let best = null
    let bestScore = Infinity
    let currentVisible = false
    for (const p of match.players.values()) {
      if (p === me || !p.alive || !match.mode.isEnemy(me, p)) continue
      if (!canSee(p, d)) continue
      const dist = Math.hypot(p.s.x - me.s.x, p.s.y - me.s.y, p.s.z - me.s.z)
      let score = dist
      if (p === b.target) {
        score -= 8 // beim aktuellen Ziel bleiben
        currentVisible = true
      }
      if (p.id === me.lastAttacker && me.sinceHurt < 2) score -= 6
      if (score < bestScore) {
        bestScore = score
        best = p
      }
    }
    if (best) {
      if (best !== b.target || !b.visible) {
        // Neues Ziel oder wieder aufgetaucht: Reaktionszeit, Zielfehler zurücksetzen
        if (best !== b.target || b.time - b.lastSeenAt > 0.6) {
          b.reaction = d.reaction * range(0.8, 1.3)
          b.errYaw = (rand() * 2 - 1) * d.aimError * 2.2 * DEG
          b.errPitch = (rand() * 2 - 1) * d.aimError * 1.4 * DEG
        }
      }
      b.target = best
      b.visible = true
      b.lastSeen = { x: best.s.x, y: best.s.y, z: best.s.z }
      b.lastSeenAt = b.time
    } else {
      b.visible = false
      if (b.target && (!b.target.alive || b.time - b.lastSeenAt > MEMORY)) b.target = null
    }
    return currentVisible
  }

  // ---------- Navigation ----------
  const nav = () => match.nav

  function setGoal(node) {
    b.goal = node
    b.path = null
    b.repath = 0
  }

  function goalNear(x, y, z) {
    const n = nav().nearest(x, y, z)
    setGoal(n)
  }

  function randomGoal() {
    const nodes = nav().mainNodes
    let pick = null
    for (let i = 0; i < 8; i++) {
      const n = nodes[Math.floor(rand() * nodes.length)]
      const d = Math.hypot(n.x - me.s.x, n.z - me.s.z)
      if (d > 8 && d < 38) {
        pick = n
        // Erfahrene Bots bevorzugen erhöhte Positionen
        if (diffOf().flank > 0.3 && n.y > match.map.ground + 1.5) break
        if (!pick || rand() < 0.5) break
      }
    }
    setGoal(pick ?? nodes[Math.floor(rand() * nodes.length)])
  }

  /** Deckungspunkt in der Nähe, der von der Gefahr aus nicht einsehbar ist. */
  function findCover(threat, far = false) {
    if (!threat) return null
    const te = eye(threat)
    const cands = nav()
      .coverNodes.map((n) => ({ n, d: Math.hypot(n.x - me.s.x, n.z - me.s.z) }))
      .filter((c) => c.d < (far ? 20 : 12) && Math.abs(c.n.y - me.s.y) < 3.5)
      .sort((a, c) => a.d - c.d)
      .slice(0, 24)
    let best = null
    let bestScore = Infinity
    for (const { n, d } of cands) {
      if (match.world.lineOfSight(te.x, te.y, te.z, n.x, n.y + 1.2, n.z)) continue
      const away = Math.hypot(n.x - threat.s.x, n.z - threat.s.z)
      const score = d - (far ? away * 0.8 : away * 0.2)
      if (score < bestScore) {
        bestScore = score
        best = n
      }
    }
    return best
  }

  /** Flankenposition: seitlich versetzt zum Ziel. */
  function flankGoal(t) {
    const dx = t.s.x - me.s.x
    const dz = t.s.z - me.s.z
    const dist = Math.hypot(dx, dz) || 1
    const side = rand() < 0.5 ? 1 : -1
    const ang = Math.atan2(dz, dx) + side * range(1.0, 1.5)
    const r = Math.min(12, dist * 0.7)
    return nav().nearest(t.s.x - Math.cos(ang) * r, t.s.y, t.s.z - Math.sin(ang) * r)
  }

  /** Richtung zum nächsten Pfadpunkt; liefert { dx, dz, jump } oder null. */
  function followPath() {
    const s = me.s
    if (!b.goal) return null
    b.repath -= 0.0167
    if (!b.path || b.repath <= 0) {
      const from = nav().nearest(s.x, s.y, s.z)
      b.path = nav().findPath(from, b.goal)
      b.pathIdx = 0
      b.repath = 1.5
      if (!b.path) {
        b.goal = null
        return null
      }
    }
    const path = b.path
    // Erreichte Punkte überspringen
    while (b.pathIdx < path.length) {
      const n = path[b.pathIdx]
      const dh = Math.hypot(n.x - s.x, n.z - s.z)
      if (dh < 0.55 && Math.abs(n.y - s.y) < 1.2) b.pathIdx++
      else break
    }
    if (b.pathIdx >= path.length) {
      b.goal = null
      b.path = null
      return null
    }
    // Abkürzen, wenn der übernächste Punkt direkt erreichbar ist
    const next = path[b.pathIdx + 1]
    if (next && Math.abs(next.y - s.y) < 0.3 && Math.hypot(next.x - s.x, next.z - s.z) < 7) {
      const w = match.world
      if (w.lineOfSight(s.x, s.y + 0.4, s.z, next.x, next.y + 0.4, next.z) &&
          w.lineOfSight(s.x, s.y + 1.5, s.z, next.x, next.y + 1.5, next.z)) b.pathIdx++
    }
    const n = path[b.pathIdx]
    const dx = n.x - s.x
    const dz = n.z - s.z
    const dist = Math.hypot(dx, dz) || 1
    // Sprungkante: der nächste Punkt liegt höher als eine Stufe
    const jump = n.y - s.y > MOVEMENT.stepHeight + 0.05 && dist < 1.6
    // Restlänge des geraden Stücks (für Bhop/Slide-Entscheidungen)
    let straight = dist
    for (let i = b.pathIdx + 1; i < Math.min(path.length, b.pathIdx + 6); i++) {
      if (Math.abs(path[i].y - n.y) > 0.3) break
      straight += 1
    }
    return { dx: dx / dist, dz: dz / dist, jump, straight }
  }

  // ---------- Zielen ----------
  function updateAim(dt, d, wantYaw, wantPitch, tracking) {
    // Zielfehler wird beim Verfolgen kleiner, bleibt aber > 0 ("hoch, aber nicht perfekt")
    // Der Fehler wandert langsam (wie eine unruhige Hand) und schrumpft beim Verfolgen bis auf aimFloor
    const floor = d.aimFloor * DEG
    const settle = Math.exp(-d.aimSettle * dt)
    if (tracking) {
      b.wobble = (b.wobble ?? 0) + dt * range(1.5, 3)
      const wy = Math.sin(b.wobble * 2.3) * floor
      const wp = Math.cos(b.wobble * 1.7) * floor * 0.6
      b.errYaw = wy + (b.errYaw - wy) * settle
      b.errPitch = wp + (b.errPitch - wp) * settle
    }
    const ty = wantYaw + (tracking ? b.errYaw : 0)
    const tp = wantPitch + (tracking ? b.errPitch : 0)
    const maxTurn = d.turnSpeed * DEG * dt
    const dy = angleDiff(b.aimYaw, ty)
    const dp = tp - b.aimPitch
    // Weiches Nachführen: schnell bei großen Winkeln, präzise am Ende
    const k = Math.min(1, dt * (tracking ? 16 : 7))
    b.aimYaw = wrapAngle(b.aimYaw + clamp(dy * k, -maxTurn, maxTurn))
    b.aimPitch = clamp(b.aimPitch + clamp(dp * k, -maxTurn, maxTurn), -1.4, 1.4)
  }

  // ---------- Hauptfunktion ----------
  function think(dt) {
    const d = diffOf()
    const s = me.s
    b.time += dt
    b.stateTime += dt
    const cmd = { seq: 0, viewTick: match.tick, fwd: 0, right: 0, yaw: b.aimYaw, pitch: b.aimPitch, buttons: 0, weapon: 0 }
    if (!me.alive || match.phase !== 'playing') return cmd

    b.perceive -= dt
    if (b.perceive <= 0) {
      b.perceive = PERCEIVE_EVERY
      perceive(d)
    }
    const t = b.target
    const tDist = t ? Math.hypot(t.s.x - s.x, t.s.y - s.y, t.s.z - s.z) : Infinity
    const curDef = WEAPONS[WEAPON_ORDER[s.weapon]]
    const ammo = s[`ammo${s.weapon}`]
    const reloading = s.reloadTime > 0

    // ---------- Zustand wählen ----------
    let state = b.state
    if (d.retreatHp && me.hp < d.retreatHp && t && b.visible && d.cover) state = 'retreat'
    else if (state === 'retreat' && me.hp < 75 && b.stateTime < 5) state = 'retreat'
    else if (d.cover && reloading && t && b.visible && tDist > 6) state = 'cover'
    else if (t && b.visible) state = 'engage'
    else if (t && b.lastSeen && b.time - b.lastSeenAt < MEMORY) state = 'chase'
    else if (b.heard && b.time - b.heardAt < 5) state = 'investigate'
    else state = 'roam'
    if (state !== b.state) {
      b.state = state
      b.stateTime = 0
      b.goal = null
      b.flankGoal = null
      if (state === 'chase') goalNear(b.lastSeen.x, b.lastSeen.y, b.lastSeen.z)
      if (state === 'investigate') goalNear(b.heard.x, b.heard.y, b.heard.z)
      if (state === 'cover' || state === 'retreat') {
        const c = findCover(t, state === 'retreat')
        if (c) setGoal(c)
      }
    }

    // ---------- Bewegung ----------
    let mx = 0
    let mz = 0
    let jump = false
    let straight = 0
    if (state === 'engage') {
      const weapon = b.weaponWant
      const pref = PREF_DIST[weapon] ?? 12
      const toX = (t.s.x - s.x) / (Math.hypot(t.s.x - s.x, t.s.z - s.z) || 1)
      const toZ = (t.s.z - s.z) / (Math.hypot(t.s.x - s.x, t.s.z - s.z) || 1)
      // Flankieren statt frontal anrennen
      if (!b.flankGoal && tDist > 14 && rand() < d.flank * dt * 0.6) {
        b.flankGoal = flankGoal(t)
        if (b.flankGoal) setGoal(b.flankGoal)
      }
      if (b.flankGoal && b.goal) {
        const f = followPath()
        if (f) {
          mx = f.dx
          mz = f.dz
          jump = f.jump
          straight = f.straight
        } else b.flankGoal = null
      } else if (tDist > pref + 5) {
        if (!b.goal || b.stateTime % 1 < dt) goalNear(t.s.x, t.s.y, t.s.z)
        const f = followPath()
        if (f) {
          mx = f.dx
          mz = f.dz
          jump = f.jump
          straight = f.straight
        }
      } else if (tDist < pref - 3) {
        mx = -toX
        mz = -toZ
      }
      // Seitliches Ausweichen
      b.strafeTimer -= dt
      if (b.strafeTimer <= 0) {
        b.strafe = rand() < 0.5 ? -1 : 1
        b.strafeTimer = range(0.25, 0.9) / Math.max(0.3, d.strafe)
      }
      // Auf Distanz mit dem Gewehr ruhiger strafen (weniger Laufstreuung), im Nahkampf voll ausweichen
      const calm = (b.weaponWant === 'ar' || b.weaponWant === 'pistol') && tDist > 14 ? 0.4 : 1
      if (rand() < d.strafe || me.sinceHurt < 0.5) {
        mx += -toZ * b.strafe * d.strafe * calm
        mz += toX * b.strafe * d.strafe * calm
      }
      const sniping = WEAPON_ORDER[s.weapon] === 'sniper'
      if (!sniping && rand() < d.jumpChance * dt) jump = true
      // Gezoomt stehen bleiben, damit der Schuss sitzt
      if (sniping && s.aimT > 0.5) {
        mx *= 0.15
        mz *= 0.15
      }
    } else {
      if (state === 'roam' && !b.goal) randomGoal()
      const f = followPath()
      if (f) {
        mx = f.dx
        mz = f.dz
        jump = f.jump
        straight = f.straight
      } else if (state !== 'roam') {
        // Ziel erreicht: weiter umsehen
        if (state === 'chase' || state === 'investigate') {
          b.heard = null
          if (b.time - b.lastSeenAt > 2) b.target = null
        }
      }
    }

    // Festhängen erkennen: springen, dann neues Ziel
    const moved = Math.hypot(s.x - b.lastX, s.z - b.lastZ)
    b.lastX = s.x
    b.lastZ = s.z
    if ((mx || mz) && moved < 0.01) b.stuck += dt
    else b.stuck = Math.max(0, b.stuck - dt * 2)
    if (b.stuck > 0.5) jump = true
    if (b.stuck > 1.6) {
      b.stuck = 0
      randomGoal()
    }

    // ---------- Waffenwahl ----------
    b.weaponTimer -= dt
    if (b.weaponTimer <= 0) {
      const want = t ? preferredWeapon(tDist, d.weapons) : b.weaponWant
      if (want !== b.weaponWant) {
        b.weaponWant = want
        b.weaponTimer = 2.5
      }
    }
    if (!t && state === 'roam' && !d.weapons.includes(b.weaponWant)) b.weaponWant = d.weapons[0]
    // Magazin leer im Nahkampf: Pistole ist schneller als Nachladen (ab Hard)
    if (t && b.visible && ammo === 0 && tDist < 12 && d.flank >= 0.3 && b.weaponWant !== 'pistol') {
      b.weaponWant = 'pistol'
      b.weaponTimer = 3
    }
    const wantIdx = WEAPON_ORDER.indexOf(b.weaponWant)
    if (wantIdx >= 0 && wantIdx !== s.weapon) cmd.weapon = wantIdx + 1

    // ---------- Blick ----------
    let tracking = false
    if (t && (b.visible || state === 'engage')) {
      // Kopf oder Körper anvisieren (wechselt gelegentlich)
      b.aimSwitch -= dt
      if (b.aimSwitch <= 0) {
        b.aimHead = rand() < d.headChance
        b.aimSwitch = range(0.6, 1.5)
      }
      const h = MOVEMENT.lowHeight
      const height = t.s.low ? h : MOVEMENT.standHeight
      const top = headTop(height)
      const aimY = t.s.y + (b.aimHead ? top - COMBAT.headHeight / 2 : (top - COMBAT.headHeight) * 0.6)
      const e = eye(me)
      const a = lookAngles(e.x, e.y, e.z, t.s.x, aimY, t.s.z)
      // Schnelle seitliche Bewegung des Ziels erschwert das Zielen
      const lateral = Math.abs(t.s.vx * Math.cos(a.yaw) - t.s.vz * Math.sin(a.yaw))
      if (lateral > 5) b.errYaw += (rand() * 2 - 1) * (lateral - 5) * 0.0006 * d.aimError
      updateAim(dt, d, a.yaw, a.pitch - s.recoil * 0.85, true)
      tracking = true
    } else if (t && b.lastSeen) {
      const e = eye(me)
      const a = lookAngles(e.x, e.y, e.z, b.lastSeen.x, b.lastSeen.y + 1.4, b.lastSeen.z)
      updateAim(dt, d, a.yaw, a.pitch, false)
    } else if (mx || mz) {
      updateAim(dt, d, Math.atan2(-mx, -mz), 0, false)
    }
    cmd.yaw = b.aimYaw
    cmd.pitch = b.aimPitch

    // ---------- Bewegung in Eingabe umrechnen (relativ zur Blickrichtung) ----------
    const ml = Math.hypot(mx, mz)
    if (ml > 0.01) {
      mx /= ml
      mz /= ml
      const sy = Math.sin(b.aimYaw)
      const cy = Math.cos(b.aimYaw)
      cmd.fwd = mx * -sy + mz * -cy
      cmd.right = mx * cy + mz * -sy
    }

    // ---------- Fortgeschrittenes Movement ----------
    let buttons = 0
    if (jump) buttons |= BTN.JUMP
    const speed = Math.hypot(s.vx, s.vz)
    b.hopDecide -= dt
    if (b.hopDecide <= 0) {
      b.hopDecide = range(1, 2.5)
      b.hopping = d.bhop && rand() < (d.bhopChance ?? 0)
    }
    // Bhop nur aus vollem Lauf (aus dem Stand bringt Springen kein Tempo) und nicht beim Scharfschießen
    const weaponNow = WEAPON_ORDER[s.weapon]
    const steadyAim = state === 'engage' && (weaponNow === 'sniper' || (weaponNow === 'ar' && tDist > 14))
    const hopNow = b.hopping && ml > 0.01 && !steadyAim &&
      (s.grounded ? speed > MOVEMENT.maxGroundSpeed * 0.85 : true) &&
      (straight > 4 || (state === 'engage' && tDist < 12))
    // Sprinten beim Laufen, außer beim ruhigen Zielen (Movement sprintet ohnehin nur vorwärts).
    if (ml > 0.01 && !steadyAim) buttons |= BTN.SPRINT
    // Kein Auto-Bhop: Taste nur am Boden drücken, in der Luft loslassen → jede Landung ist ein neuer Druck
    if (hopNow && !jump && s.grounded) buttons |= BTN.JUMP
    b.slideTimer -= dt
    // Kein Slide im Gefecht: im Slide kann man weder lenken noch springen
    if (d.slide && !hopNow && state !== 'engage' && speed > MOVEMENT.slideMinSpeed + 0.3 && straight > 5 && s.grounded && b.slideTimer <= -0.6 && rand() < (d.slideChance ?? 0) * dt * 3) {
      b.slideTimer = range(0.35, 0.7)
    }
    if (b.slideTimer > 0) buttons |= BTN.SLIDE

    // ---------- Schießen ----------
    if (b.visible && t && state !== 'retreat') {
      b.reaction -= dt
      const def = curDef
      const scope = def.scope && tDist > 12
      if (scope || (WEAPON_ORDER[s.weapon] !== 'shotgun' && tDist > 22 && d.flank >= 0.3)) buttons |= BTN.AIM
      const e = eye(me)
      const want = lookAngles(e.x, e.y, e.z, t.s.x, t.s.y + 1.1, t.s.z)
      const off = Math.hypot(angleDiff(b.aimYaw, want.yaw), b.aimPitch + s.recoil - want.pitch)
      // Schwache Bots drücken auch ab, wenn das Visier nur ungefähr passt (mehr Fehlschüsse)
      const tolerance = Math.atan(0.55 / Math.max(1, tDist)) + d.aimError * 0.6 * DEG
      const inRange = tDist < def.range * 0.9
      const ready = b.reaction <= 0 && off < tolerance && inRange && (!scope || s.aimT > 0.95)
      // Feuerstöße mit kurzen Pausen
      if (b.pause > 0) b.pause -= dt
      else if (ready) {
        if (def.auto) {
          buttons |= BTN.FIRE
          b.burst += dt
          if (b.burst > d.fireBurst * range(0.6, 1.2)) {
            b.burst = 0
            b.pause = range(0.12, 0.35)
          }
        } else if (!b.lastFire) {
          buttons |= BTN.FIRE
        }
      }
    } else {
      b.burst = 0
    }
    b.lastFire = (buttons & BTN.FIRE) !== 0

    // Nachladen in ruhigen Momenten oder in Deckung
    const mag = curDef.magazine
    if (!reloading && ammo < mag && ((!b.visible && ammo < mag * 0.6) || (state === 'cover' && ammo < mag))) {
      buttons |= BTN.RELOAD
    }

    cmd.buttons = buttons
    return cmd
  }

  // ---------- Ereignisse aus dem Match ----------
  return {
    think,
    get state() {
      return b.state
    },
    onSpawn() {
      b.state = 'roam'
      b.target = null
      b.visible = false
      b.goal = null
      b.path = null
      b.heard = null
      b.aimYaw = me.s.yaw
      b.aimPitch = 0
      b.stuck = 0
      b.weaponWant = preferredWeapon(20, diffOf().weapons)
    },
    onHurt(attacker) {
      // Getroffen: Richtung des Angreifers merken (nicht seine exakte Position, nur ungefähr)
      if (!attacker || attacker === me) return
      if (!b.visible || b.target === attacker) {
        b.heard = { x: attacker.s.x + range(-2, 2), y: attacker.s.y, z: attacker.s.z + range(-2, 2) }
        b.heardAt = b.time
      }
      // Kurz zusammenzucken: Zielfehler wächst etwas
      const d = diffOf()
      b.errYaw += (rand() * 2 - 1) * d.aimError * 0.5 * DEG
    },
    onKill(killer, victim) {
      if (victim === b.target) {
        b.target = null
        b.visible = false
      }
    },
    onSound(shooter, origin) {
      if (shooter === me || b.visible) return
      const dist = Math.hypot(origin.x - me.s.x, origin.z - me.s.z)
      if (dist < 32 && (!b.heard || b.time - b.heardAt > 1.5)) {
        b.heard = { x: origin.x, y: origin.y - 1.5, z: origin.z }
        b.heardAt = b.time
      }
    },
  }
}
