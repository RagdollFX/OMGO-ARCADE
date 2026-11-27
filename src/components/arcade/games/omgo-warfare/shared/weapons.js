// Waffenlogik: Feuerrate, Magazin, Nachladen, Waffenwechsel, Zielen, Rückstoß und Streuung.
// Wie das Movement deterministisch und rein zahlenbasiert, damit der Client Schüsse vorhersagen kann.
// Die Streuung nutzt einen Zufall aus (Match-Seed, Spieler, Schusszähler): Client und Server berechnen
// dieselben Schussrichtungen. Ob ein Schuss trifft, entscheidet trotzdem nur die Match-Logik (combat.js).
import { WEAPONS, WEAPON_ORDER, MOVEMENT } from './config.js'
import { BTN } from './movement.js'
import { DEG, createRng, hashSeed, spreadDir, viewDir } from './math.js'

export const WEAPON_FIELDS = [
  'weapon', 'switchTime', 'fireCooldown', 'reloadTime', 'triggerHeld', 'recoil', 'recoilYaw', 'bloom',
  'aimT', 'shotCounter', 'ammo0', 'ammo1', 'ammo2', 'ammo3', 'ammo4',
]

export function resetWeapons(s, weaponIndex = 0) {
  s.weapon = weaponIndex
  s.switchTime = 0
  s.fireCooldown = 0
  s.reloadTime = 0
  s.triggerHeld = 0
  s.recoil = 0
  s.recoilYaw = 0
  s.bloom = 0
  s.aimT = 0
  s.shotCounter = s.shotCounter || 0
  WEAPON_ORDER.forEach((id, i) => (s[`ammo${i}`] = WEAPONS[id].magazine))
  return s
}

export const weaponDef = (s) => WEAPONS[WEAPON_ORDER[s.weapon]]
export const weaponId = (s) => WEAPON_ORDER[s.weapon]
export const ammoOf = (s, i = s.weapon) => s[`ammo${i}`]

/** Faktor auf die Laufgeschwindigkeit durch Waffe und Zielen. */
export function weaponSpeedMult(s) {
  const def = weaponDef(s)
  return def.moveMult * (1 + (def.adsMoveMult - 1) * s.aimT)
}

/** Aktuelle Streuung (halber Kegelwinkel, Grad). */
export function currentSpread(s) {
  const def = weaponDef(s)
  const speed = Math.min(1, Math.hypot(s.vx, s.vz) / MOVEMENT.maxGroundSpeed)
  let spread = def.spreadHip + (def.spreadAds - def.spreadHip) * s.aimT
  const moveSpread = def.adsMoveSpread !== undefined && s.aimT > 0.5 ? def.adsMoveSpread : def.moveSpread * (1 - 0.6 * s.aimT)
  spread += moveSpread * speed
  if (!s.grounded) spread += def.airSpread * (1 - 0.5 * s.aimT)
  return spread + s.bloom
}

/**
 * Ein Tick Waffenlogik. Gibt bei einem Schuss { weapon, def, origin, dirs } zurück, sonst null.
 * events sammelt "reload" / "switch" / "empty" für Sound und Animation.
 */
export function stepWeapon(s, cmd, dt, seed, events) {
  let def = weaponDef(s)

  // Waffenwechsel (Slot 1–5)
  const req = (cmd.weapon | 0) - 1
  if (req >= 0 && req < WEAPON_ORDER.length && req !== s.weapon) {
    s.weapon = req
    s.switchTime = WEAPONS[WEAPON_ORDER[req]].switchTime
    s.reloadTime = 0
    s.aimT = 0
    s.bloom = 0
    def = weaponDef(s)
    events?.push('switch')
  }
  s.switchTime = Math.max(0, s.switchTime - dt)
  s.fireCooldown = Math.max(-dt, s.fireCooldown - dt)

  // Zielen
  const wantAim = (cmd.buttons & BTN.AIM) !== 0 && s.reloadTime <= 0 && s.switchTime <= 0
  const aimRate = dt / def.adsTime
  s.aimT = wantAim ? Math.min(1, s.aimT + aimRate) : Math.max(0, s.aimT - aimRate * 1.5)

  // Bloom und Rückstoß klingen ab
  s.bloom = Math.max(0, s.bloom - def.bloomDecay * dt)
  const rec = def.recoilRecover * DEG * dt
  s.recoil = s.recoil > rec ? s.recoil - rec : 0
  s.recoilYaw = Math.abs(s.recoilYaw) > rec * 0.5 ? s.recoilYaw - Math.sign(s.recoilYaw) * rec * 0.5 : 0

  const ammoKey = `ammo${s.weapon}`
  // Nachladen
  if ((cmd.buttons & BTN.RELOAD) && s.reloadTime <= 0 && s[ammoKey] < def.magazine && s.switchTime <= 0) {
    s.reloadTime = def.reloadTime
    events?.push('reload')
  }
  if (s.reloadTime > 0) {
    s.reloadTime -= dt
    if (s.reloadTime <= 0) {
      s.reloadTime = 0
      s[ammoKey] = def.magazine
    }
  }

  const fire = (cmd.buttons & BTN.FIRE) !== 0
  let shot = null
  if (fire && s.switchTime <= 0 && s.reloadTime <= 0 && s.fireCooldown <= 0 && (def.auto || !s.triggerHeld)) {
    if (s[ammoKey] > 0) {
      s[ammoKey]--
      s.fireCooldown += def.fireInterval
      const rng = createRng(hashSeed(seed, s.shotCounter))
      s.shotCounter++
      const spread = currentSpread(s) * DEG
      const base = viewDir(s.yaw + s.recoilYaw, s.pitch + s.recoil)
      const dirs = []
      for (let i = 0; i < def.pellets; i++) dirs.push(spreadDir(base, spread, rng))
      shot = {
        weapon: WEAPON_ORDER[s.weapon],
        def,
        origin: { x: s.x, y: s.y + s.eye, z: s.z },
        dirs,
      }
      // Rückstoß und Bloom nach dem Schuss
      s.recoil += def.recoil * DEG * (1 - 0.35 * s.aimT)
      s.recoilYaw += (rng() * 2 - 1) * def.recoilYaw * DEG
      s.bloom = Math.min(def.bloomMax, s.bloom + def.bloom)
    } else if (!s.triggerHeld) {
      events?.push('empty')
    }
  }
  if (s.fireCooldown < 0 && !fire) s.fireCooldown = 0
  // Leeres Magazin lädt automatisch nach
  if (s[ammoKey] === 0 && s.reloadTime <= 0 && s.fireCooldown <= 0 && s.switchTime <= 0) {
    s.reloadTime = def.reloadTime
    events?.push('reload')
  }
  s.triggerHeld = fire ? 1 : 0
  return shot
}

/** Schadensfaktor nach Entfernung. */
export function falloff(def, dist) {
  const [start, end, min] = def.falloff
  if (dist <= start) return 1
  if (dist >= end) return min
  return 1 + ((dist - start) / (end - start)) * (min - 1)
}
