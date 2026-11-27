// KI bewaffneter Gang-Einheiten (reine Logik): eigene Leute (crew), KI-Gangs (rival), Auftragsgegner (thug).
//
// Feindschaft (isHostile):
//   thug   greift Spieler und eigene Leute an, sobald er sie bemerkt
//   rival  nur wenn feindlich markiert (Krieg, Angriff, Einsatz) oder selbst angegriffen (aggro)
//   crew   kämpft gegen thugs, feindliche rivals und – ab drei Sternen – gegen schießende Polizei
// Zustände:
//   guard   steht am Posten (home), schaut sich um
//   follow  Begleitschutz: hält sich hinter dem Spieler, kämpft in seiner Nähe
//   move    läuft zu dest (Einsatz, Angriff), danach guard dort
//   dealer  unbewaffnet an seiner Ecke; flieht vor Gefahr und kehrt zurück
//   fight   Ziel bekämpfen (annähern bis in Reichweite, schießen); danach zurück zum Grundzustand (base)
import { WEAPONS } from './weapons.js'

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export function isHostile(u, o, ctx) {
  if (o === 'player') {
    if (u.faction === 'thug') return true
    if (u.faction === 'rival') return !!(u.hostile || u.aggro)
    return false
  }
  if (o === u || o.mode === 'dead') return false
  if (u.faction === 'crew') {
    if (o.faction === 'thug') return true
    if (o.faction === 'rival') return !!(o.hostile || o.aggro)
    if (o.faction === 'police') return (ctx.wanted?.level ?? 0) >= 3 && o.mode === 'shoot'
    return false
  }
  if (u.faction === 'thug') return o.faction === 'crew'
  if (u.faction === 'rival') return o.faction === 'crew' && !!(u.hostile || u.aggro)
  return false
}

/** Nächstes feindliches Ziel in Sichtweite (mit Sichtlinie), 'player' oder Einheit, sonst null */
export function findTarget(u, T, ctx, units, sight) {
  const P = ctx.player
  let best = null
  let bd = T.sight
  if (!P.hidden && isHostile(u, 'player', ctx)) {
    const d = Math.hypot(P.x - u.x, P.z - u.z)
    if (d < bd) {
      bd = d
      best = 'player'
    }
  }
  for (const o of units) {
    if (o === u || o.mode === 'dead' || !isHostile(u, o, ctx)) continue
    const d = Math.hypot(o.x - u.x, o.z - u.z)
    if (d < bd) {
      bd = d
      best = o
    }
  }
  if (!best) return null
  const tx = best === 'player' ? P.x : best.x
  const tz = best === 'player' ? P.z : best.z
  return sight(u.x, u.z, tx, tz) >= bd - 0.6 ? best : null
}

/**
 * Ein Schritt einer Gang-Einheit. api: { walk(u, x, z, speed), turnTo(u, yaw), fireAt(u, T, target, d), units,
 * sight(x0, z0, x1, z1), rng }
 */
export function stepGangUnit(u, T, dt, ctx, api) {
  const P = ctx.player
  u.aim = false
  u.base ??= u.mode === 'fight' ? 'guard' : u.mode
  // Ziel suchen (gedrosselt)
  u.scanT = (u.scanT ?? 0) - dt
  if (u.scanT <= 0) {
    u.scanT = 0.4
    const t = WEAPONS[T.weapon] ? findTarget(u, T, ctx, api.units, api.sight) : null
    if (t) {
      u.target = t
      u.lostT = 0
      if (u.mode !== 'dealer' && u.mode !== 'flee') u.mode = 'fight'
      else if (u.mode === 'dealer') {
        u.mode = 'flee'
        u.timer = 6
      }
    } else if (u.mode === 'fight') {
      u.lostT = (u.lostT ?? 0) + 0.4
      if (u.lostT > 3) {
        u.mode = u.base
        u.target = null
      }
    }
  }
  if (u.mode === 'dealer' || (u.mode === 'guard' && !u.target)) {
    u.v = 0
    u.timer = (u.timer ?? 0) - dt
    if (u.timer <= 0) {
      u.timer = 2 + api.rng() * 3
      u.look = u.yaw + (api.rng() - 0.5) * 2
    }
    // zurück zum Posten, falls verdrängt
    if (Math.hypot(u.x - u.home.x, u.z - u.home.z) > 1.5)
      api.walk(u, u.home.x, u.home.z, T.speed * 0.5)
    else api.turnTo(u, u.look ?? u.yaw, dt * 0.3)
    return
  }
  if (u.mode === 'flee') {
    const t = u.target === 'player' ? P : u.target
    const away = t ? Math.atan2(u.x - t.x, u.z - t.z) : u.yaw
    api.walk(u, u.x + Math.sin(away) * 4, u.z + Math.cos(away) * 4, T.speed * 1.1)
    if ((u.timer -= dt) <= 0) {
      u.mode = u.base
      u.target = null
    }
    return
  }
  if (u.mode === 'follow') {
    const slot = u.slot ?? 0
    const back = P.yaw + Math.PI + (slot - 1) * 0.7
    const fx = P.x + Math.sin(back) * 2.4
    const fz = P.z + Math.cos(back) * 2.4
    const d = Math.hypot(fx - u.x, fz - u.z)
    if (d > 0.6) api.walk(u, fx, fz, d > 6 ? T.speed * 1.25 : Math.min(T.speed, d * 1.5))
    else {
      u.v = 0
      api.turnTo(u, P.yaw, dt * 0.5)
    }
    return
  }
  if (u.mode === 'move') {
    if (api.walk(u, u.dest.x, u.dest.z, T.speed) < 1.2) {
      u.home = { ...u.dest }
      u.mode = u.base = 'guard'
    }
    return
  }
  if (u.mode === 'fight') {
    const t = u.target
    if (!t || (t !== 'player' && t.mode === 'dead') || (t === 'player' && P.hidden)) {
      u.mode = u.base
      u.target = null
      return
    }
    const tx = t === 'player' ? P.x : t.x
    const tz = t === 'player' ? P.z : t.z
    const d = Math.hypot(tx - u.x, tz - u.z)
    const range = WEAPONS[T.weapon].range * 0.7
    // an der Leine: Wachen bleiben beim Posten, Begleiter beim Spieler
    const anchor = u.base === 'follow' ? P : u.home
    const leash = u.base === 'follow' ? 25 : 32
    if (Math.hypot(u.x - anchor.x, u.z - anchor.z) > leash) {
      api.walk(u, anchor.x, anchor.z, T.speed)
      return
    }
    if (d > range) api.walk(u, tx, tz, T.speed)
    else {
      u.v = 0
      // seitlich ausweichen, nicht wie angewurzelt stehen
      if (api.rng() < dt * 0.4) u.side = -u.side
      if (d < 4) api.walk(u, u.x - (tx - u.x) / d, u.z - (tz - u.z) / d, 2)
    }
    u.yaw += wrap(Math.atan2(tx - u.x, tz - u.z) - u.yaw) * Math.min(1, dt * 10)
    u.aim = true
    api.fireAt(u, T, t, d)
  }
}
