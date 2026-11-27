// Waffen und Treffer (reine Logik). Schüsse sind Hitscan in der Ebene (isometrische Sicht): Streuung, Reichweite,
// Sichtlinie gegen Gebäude/Autos/Props (collision.raycast) und Treffer auf Kreis-Ziele (Figuren).
export const WEAPONS = {
  fists: {
    name: 'Fäuste',
    kind: 'melee',
    damage: 12,
    range: 1.3,
    rate: 2.4,
    icon: 'mdi-hand-back-right',
  },
  bat: {
    name: 'Baseballschläger',
    kind: 'melee',
    damage: 32,
    range: 1.8,
    rate: 1.4,
    icon: 'mdi-baseball-bat',
  },
  pistol: {
    name: 'Pistole',
    kind: 'gun',
    damage: 26,
    rate: 3.5,
    range: 40,
    spread: 0.03,
    mag: 12,
    reload: 1.3,
    ammo: '9mm',
    pellets: 1,
    auto: false,
    icon: 'mdi-pistol',
    sound: 'pistol',
  },
  smg: {
    name: 'Maschinenpistole',
    kind: 'gun',
    damage: 15,
    rate: 11,
    range: 32,
    spread: 0.07,
    mag: 30,
    reload: 1.8,
    ammo: '9mm',
    pellets: 1,
    auto: true,
    icon: 'mdi-pistol',
    sound: 'smg',
  },
  shotgun: {
    name: 'Schrotflinte',
    kind: 'gun',
    damage: 13,
    rate: 1.15,
    range: 18,
    spread: 0.17,
    mag: 6,
    reload: 2.5,
    ammo: 'shell',
    pellets: 8,
    auto: false,
    icon: 'mdi-pistol',
    sound: 'shotgun',
  },
}
export const WEAPON_ORDER = ['fists', 'bat', 'pistol', 'smg', 'shotgun']
export const AMMO_ITEM = { '9mm': 'ammo-9mm', shell: 'ammo-shell' }

export function createArsenal() {
  return { owned: ['fists'], current: 'fists', ammo: { '9mm': 0, shell: 0 }, mag: {} }
}

/** Nachladen: aus dem Vorrat ins Magazin. Rückgabe: geladene Patronen */
export function reload(ars, id = ars.current) {
  const w = WEAPONS[id]
  if (w?.kind !== 'gun') return 0
  const have = ars.mag[id] ?? 0
  const need = Math.min(w.mag - have, ars.ammo[w.ammo] ?? 0)
  if (need <= 0) return 0
  ars.mag[id] = have + need
  ars.ammo[w.ammo] -= need
  return need
}

/**
 * Ein Schuss/Hieb in Richtung (dx, dz) ab (x, z). targets: [{ x, z, r, ref }]. world.raycast(x0, z0, x1, z1) →
 * Abstand bis zum ersten festen Hindernis (oder Infinity). rng: Zufall für die Streuung.
 * Rückgabe: [{ hit: target | null, x, z (Endpunkt), damage }] je Projektil
 */
export function fireShot(weapon, x, z, dx, dz, targets, world, rng, accuracy = 1) {
  const w = WEAPONS[weapon]
  const len = Math.hypot(dx, dz) || 1
  const bx = dx / len
  const bz = dz / len
  const out = []
  const pellets = w.kind === 'gun' ? w.pellets : 1
  for (let p = 0; p < pellets; p++) {
    const spread = w.kind === 'gun' ? ((rng() - 0.5) * 2 * w.spread) / Math.max(0.3, accuracy) : 0
    const c = Math.cos(spread)
    const s = Math.sin(spread)
    const ux = bx * c - bz * s
    const uz = bx * s + bz * c
    const range = w.range
    const wall = world.raycast ? world.raycast(x, z, x + ux * range, z + uz * range) : Infinity
    let best = null
    let bd = Math.min(range, wall)
    for (const t of targets) {
      const ox = t.x - x
      const oz = t.z - z
      const along = ox * ux + oz * uz
      if (along <= 0 || along > bd) continue
      const lat = Math.abs(ox * uz - oz * ux)
      if (lat > t.r) continue
      bd = along
      best = t
    }
    // Schrot verliert mit der Entfernung Schaden
    const falloff = w.pellets > 1 ? Math.max(0.3, 1 - bd / range) : 1
    out.push({ hit: best, x: x + ux * bd, z: z + uz * bd, damage: best ? w.damage * falloff : 0 })
  }
  return out
}
