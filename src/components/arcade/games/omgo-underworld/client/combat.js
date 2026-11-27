// Kampf des Spielers: Waffen wechseln, zielen, schießen, nachladen, Nahkampf (shared/weapons.js).
//
//   Maus      rechte Taste zielen (Figur dreht zum Mauszeiger), linke Taste schießen/schlagen
//   Tasten    1–5 Waffe, R nachladen, F Nahkampf
//   Controller LT zielen (rechter Stick richtet aus, sonst weiche Zielerfassung), RT schießen, X Nahkampf,
//             RB nachladen, Steuerkreuz links/rechts Waffe wechseln
// Treffer gehen über onHit an die Spielwelt (client/crime.js: Schaden, Zeugen, Fahndung).
import { WEAPONS, WEAPON_ORDER, fireShot, reload as reloadArsenal } from '../shared/weapons.js'
import { arsenalOf } from '../shared/economy.js'

const LOCK_RANGE = 24
const LOCK_CONE = 0.62 // rad

export function createCombat({
  store,
  library,
  life,
  forces,
  fx,
  audio,
  raycast,
  onHit,
  onShot,
  onEvent,
}) {
  let shown = null
  let fireT = 0
  let reloadT = 0
  let swingT = 0
  let swingDur = 0.4
  let swingDone = true
  let emptyWarned = false
  const pose = {
    aim: false,
    aimYaw: 0,
    swing: 0,
    swingKind: 'fists',
    twoHand: false,
    lock: null,
    reload: 0,
  }
  let reloadDur = 1

  const ars = () => arsenalOf(store.state)
  const weapon = () => WEAPONS[ars().current] ?? WEAPONS.fists

  function select(id) {
    const a = ars()
    if (!a.owned.includes(id) || a.current === id) return false
    a.current = id
    reloadT = 0
    swingT = 0
    audio.play('equip')
    return true
  }
  function cycle(d) {
    const a = ars()
    const list = WEAPON_ORDER.filter((id) => a.owned.includes(id))
    const n = list.indexOf(a.current)
    select(list[(n + d + list.length) % list.length])
  }

  /** Waffenmodell in der Hand an die aktuelle Waffe anpassen */
  function syncView(view) {
    const id = ars().current
    if (shown === id) return
    shown = id
    view.setWeapon(id === 'fists' ? null : library.get(`item:${id}`))
  }

  function targets(px, pz, range) {
    const out = []
    const r2 = (range + 2) ** 2
    for (const p of life.crowd.peds)
      if (p.mode !== 'dead' && (p.x - px) ** 2 + (p.z - pz) ** 2 < r2)
        out.push({ x: p.x, z: p.z, r: 0.42, kind: 'ped', ref: p })
    for (const u of forces.units)
      if (u.mode !== 'dead' && u.faction !== 'crew' && (u.x - px) ** 2 + (u.z - pz) ** 2 < r2)
        out.push({ x: u.x, z: u.z, r: 0.45, kind: 'unit', ref: u })
    // Fahrzeuge der KI-Gangs (Konvoi) nehmen Schaden
    for (const c of forces.cars)
      if (c.faction === 'rival' && c.mode !== 'parked' && (c.x - px) ** 2 + (c.z - pz) ** 2 < r2)
        out.push({ x: c.x, z: c.z, r: 1.4, kind: 'car', ref: c })
    return out
  }

  /** Weiche Zielerfassung (Controller): bevorzugt Bewaffnete, dann das nächste Ziel im Blickkegel */
  function softLock(px, pz, yaw) {
    let best = null
    let bs = Infinity
    for (const t of targets(px, pz, LOCK_RANGE)) {
      const d = Math.hypot(t.x - px, t.z - pz)
      if (d > LOCK_RANGE || d < 0.3) continue
      const a = Math.abs(
        Math.atan2(
          Math.sin(Math.atan2(t.x - px, t.z - pz) - yaw),
          Math.cos(Math.atan2(t.x - px, t.z - pz) - yaw),
        ),
      )
      if (a > LOCK_CONE) continue
      const score = d * (1 + a * 2) * (t.kind === 'unit' ? 0.5 : 1)
      if (score < bs && raycast(px, pz, t.x, t.z) >= d - 0.5) {
        bs = score
        best = t
      }
    }
    return best
  }

  /**
   * Pro Bild. ctl: { aim, aimPoint { x, z } | null (Maus), aimDir { x, z } | null (Stick), fire (gehalten),
   * firePressed, melee, reload, select, cycle }. p: { x, y, z, yaw, speed, crouch, onFoot, view }
   */
  function update(dt, ctl, p) {
    const a = ars()
    fireT = Math.max(0, fireT - dt)
    // im Auto keine Waffe in der Hand
    if (p.seated && shown !== null) {
      shown = null
      p.view.setWeapon(null)
    }
    if (!p.onFoot) {
      pose.aim = false
      pose.swing = 0
      pose.lock = null
      return pose
    }
    if (p.seated) return pose
    if (ctl.select) select(ctl.select)
    if (ctl.cycle) cycle(ctl.cycle)
    syncView(p.view)
    const id = a.current
    const W = weapon()
    pose.swingKind = id === 'bat' ? 'bat' : 'fists'
    pose.twoHand = id === 'smg' || id === 'shotgun'

    // Nachladen
    pose.reload = reloadT > 0 ? 1 - reloadT / reloadDur : 0
    if (reloadT > 0) {
      reloadT -= dt
      if (reloadT <= 0) {
        reloadArsenal(a)
        audio.play('reloadEnd')
      }
    }
    if (
      ctl.reload &&
      W.kind === 'gun' &&
      reloadT <= 0 &&
      (a.mag[id] ?? 0) < W.mag &&
      (a.ammo[W.ammo] ?? 0) > 0
    ) {
      reloadT = reloadDur = W.reload
      audio.play('reload')
    }

    // Zielen
    const gun = W.kind === 'gun'
    pose.aim = gun && (ctl.aim || ctl.fire || ctl.firePressed)
    pose.lock = null
    if (pose.aim || (!gun && (ctl.melee || ctl.firePressed))) {
      if (ctl.aimPoint) pose.aimYaw = Math.atan2(ctl.aimPoint.x - p.x, ctl.aimPoint.z - p.z)
      else if (ctl.aimDir) pose.aimYaw = Math.atan2(ctl.aimDir.x, ctl.aimDir.z)
      else {
        const t = softLock(p.x, p.z, pose.aim ? pose.aimYaw : p.yaw)
        if (!pose.aim) pose.aimYaw = p.yaw
        if (t) {
          pose.aimYaw = Math.atan2(t.x - p.x, t.z - p.z)
          pose.lock = t
        }
      }
    } else pose.aimYaw = p.yaw

    // Schießen
    const trigger = W.auto ? ctl.fire : ctl.firePressed
    if (gun && trigger && fireT <= 0 && reloadT <= 0) {
      if ((a.mag[id] ?? 0) <= 0) {
        if ((a.ammo[W.ammo] ?? 0) > 0) {
          reloadT = reloadDur = W.reload
          audio.play('reload')
        } else {
          fireT = 0.3
          audio.play('empty')
          if (!emptyWarned)
            onEvent('toast', {
              text: 'Keine Munition – Nachschub gibt es im Pfandhaus.',
              kind: 'warn',
            })
          emptyWarned = true
        }
      } else {
        a.mag[id]--
        emptyWarned = false
        fireT = 1 / W.rate
        shoot(id, W, p)
      }
    }

    // Nahkampf (F / X, oder linke Maustaste mit Fäusten/Schläger)
    if (swingT > 0) {
      swingT -= dt
      pose.swing = 1 - Math.max(0, swingT) / swingDur
      if (!swingDone && pose.swing > 0.42) {
        swingDone = true
        strike(ars().current === 'bat' ? 'bat' : 'fists', p)
      }
      if (swingT <= 0) pose.swing = 0
    } else if (ctl.melee || (!gun && ctl.firePressed)) {
      const M = gun ? WEAPONS.fists : W
      swingDur = 1 / M.rate
      swingT = swingDur
      swingDone = false
      pose.swing = 0.001
      audio.play('swing')
    }
    return pose
  }

  function shoot(id, W, p) {
    const yaw = pose.aimYaw
    const fx0 = Math.sin(yaw)
    const fz0 = Math.cos(yaw)
    const ox = p.x + fx0 * 0.62 + fz0 * -0.12
    const oz = p.z + fz0 * 0.62 - fx0 * -0.12
    const oy = p.y + (p.crouch ? 0.95 : 1.32)
    const accuracy = (p.speed > 2.2 ? 0.55 : 1) * (p.crouch ? 1.35 : 1)
    const list = targets(p.x, p.z, W.range)
    const res = fireShot(id, ox, oz, fx0, fz0, list, { raycast }, Math.random, accuracy)
    for (const r of res) {
      const end = Math.hypot(r.x - ox, r.z - oz)
      fx.shot(ox, oy, oz, r.x, oy - 0.15, r.z, {
        hit: r.hit ? 'body' : end < W.range - 0.2 ? 'wall' : null,
        flash: res.length > 1 ? 0.5 : 1,
      })
      if (r.hit) onHit(r.hit, r.damage, fx0, fz0, false)
    }
    audio.play(W.sound)
    onShot(p.x, p.z, id)
  }

  function strike(kind, p) {
    const M = WEAPONS[kind]
    const yaw = pose.aimYaw
    const fx0 = Math.sin(yaw)
    const fz0 = Math.cos(yaw)
    let best = null
    let bd = M.range + 0.35
    for (const t of targets(p.x, p.z, M.range + 1)) {
      const dx = t.x - p.x
      const dz = t.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > bd || d < 1e-3) continue
      if ((dx * fx0 + dz * fz0) / d < 0.45) continue
      bd = d
      best = t
    }
    if (!best) return
    fx.puff(best.x, p.y + 1.2, best.z, [0.9, 0.85, 0.75])
    audio.play(kind === 'bat' ? 'batHit' : 'punch')
    onHit(best, M.damage, fx0, fz0, true)
  }

  function hud() {
    const a = ars()
    const W = weapon()
    return {
      id: a.current,
      name: W.name,
      icon: W.icon,
      gun: W.kind === 'gun',
      mag: a.mag[a.current] ?? 0,
      reserve: W.ammo ? (a.ammo[W.ammo] ?? 0) : 0,
      reloading: reloadT > 0,
    }
  }

  return {
    update,
    pose,
    hud,
    select,
    cycle,
    reset() {
      shown = null
      reloadT = 0
      swingT = 0
    },
    get armed() {
      return weapon().kind === 'gun'
    },
  }
}
