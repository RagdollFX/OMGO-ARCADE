// OMGO ZOMBIES: Roguelike-Fortschritt eines Runs. Der Build hält gewählte Upgrades, Mastery-Stufen
// und die beiden Waffenslots; daraus werden die tatsächlichen Spieler- und Waffenwerte berechnet.
// Level-up-Karten werden hier gewürfelt und angewendet. Kein three.js, damit es testbar bleibt.
import {
  PLAYER, LIMITS, WEAPONS, BASE_WEAPONS, EVOLUTIONS, WEAPON_LEVEL_BONUS, MAX_WEAPON_LEVEL,
  UPGRADES, MASTERY, INSTANT_HEAL, masteryBonus,
} from './config.js'

export function createBuild() {
  return {
    upgrades: Object.fromEntries(Object.keys(UPGRADES).map((id) => [id, 0])),
    mastery: Object.fromEntries(Object.keys(MASTERY).map((id) => [id, 0])),
    slots: [makeSlot('pistol')],
    used: ['pistol'], // alle Waffen, die in diesem Run benutzt wurden
  }
}

function makeSlot(id, level = 1) {
  return { id, level, mag: 0, reload: 0, filled: false }
}

const up = (build, id) => build.upgrades[id] ?? 0
const ms = (build, id) => build.mastery[id] ?? 0

// ---------- Abgeleitete Werte ----------
export function playerStats(build) {
  const U = UPGRADES
  return {
    maxHp: Math.round(
      Math.min(LIMITS.maxHp, PLAYER.hp + U.maxHp.step * up(build, 'maxHp')) + masteryBonus(MASTERY.mHealth.step, ms(build, 'mHealth')),
    ),
    speed: Math.min(LIMITS.speed, PLAYER.speed * (1 + U.speed.step * up(build, 'speed'))),
    crit: Math.min(LIMITS.crit, PLAYER.crit + U.crit.step * up(build, 'crit')),
    critDamage: Math.min(LIMITS.critDamage, PLAYER.critDamage + U.critDamage.step * up(build, 'critDamage')),
    armor: Math.min(LIMITS.armor, PLAYER.armor + U.armor.step * up(build, 'armor')),
    magnet: Math.min(LIMITS.magnet, PLAYER.magnet + U.magnet.step * up(build, 'magnet')),
    pierce: up(build, 'pierce'),
    ricochet: up(build, 'ricochet'),
    regen: up(build, 'regen'), // HP nach je REGEN_KILLS Kills
    masterRegen: masteryBonus(MASTERY.mRegen.step, ms(build, 'mRegen')), // HP nach je MASTERY_REGEN_KILLS Kills
    damage: 1 + U.damage.step * up(build, 'damage') + masteryBonus(MASTERY.mDamage.step, ms(build, 'mDamage')),
    rate: 1 + U.attackSpeed.step * up(build, 'attackSpeed') + masteryBonus(MASTERY.mAttackSpeed.step, ms(build, 'mAttackSpeed')),
    magazine: 1 + U.magazine.step * up(build, 'magazine'),
  }
}

// Endgültige Werte einer Waffe im Slot (Waffenstufe × Schadensboni, Feuerrate, Magazin)
export function weaponStats(build, slot, stats = playerStats(build)) {
  const def = WEAPONS[slot.id]
  const levelBonus = WEAPON_LEVEL_BONUS[Math.min(MAX_WEAPON_LEVEL, slot.level) - 1]
  return {
    ...def,
    id: slot.id,
    damage: def.damage * (1 + levelBonus) * stats.damage,
    rate: def.rate * stats.rate,
    mag: Math.max(1, Math.round(def.mag * stats.magazine)),
    pierce: (def.pierce ?? 1) + stats.pierce,
    ricochet: def.flame ? 0 : stats.ricochet,
    cluster: def.cluster && { ...def.cluster, damage: def.cluster.damage * stats.damage },
    burn: def.burn && { ...def.burn, damage: def.burn.damage * stats.damage },
  }
}

// ---------- Karten ----------
function evolutionFor(build, slot) {
  if (slot.level < MAX_WEAPON_LEVEL) return null
  return (
    EVOLUTIONS.find((id) => {
      const evo = WEAPONS[id]
      return evo.from === slot.id && Object.entries(evo.requires).every(([u, lvl]) => up(build, u) >= lvl)
    }) ?? null
  )
}

export function normalUpgradesMaxed(build) {
  return Object.entries(UPGRADES).every(([id, def]) => up(build, id) >= def.max)
}

// Alle möglichen Karten mit Gewicht. ctx = { level, hp, maxHp }
export function cardPool(build, ctx) {
  const pool = []
  const owned = new Set(build.slots.map((s) => s.id))
  const evolvedFrom = new Set(build.slots.filter((s) => WEAPONS[s.id].evolution).map((s) => WEAPONS[s.id].from))
  const stats = playerStats(build)

  for (const [id, def] of Object.entries(UPGRADES)) {
    const level = up(build, id)
    if (level >= def.max) continue
    // Werte, die schon an ihrer Obergrenze stehen, nicht anbieten
    if (id === 'speed' && stats.speed >= LIMITS.speed) continue
    if (id === 'magnet' && stats.magnet >= LIMITS.magnet) continue
    pool.push({ kind: 'upgrade', id, level: level + 1, weight: 1 })
  }

  build.slots.forEach((slot, index) => {
    const evo = evolutionFor(build, slot)
    if (evo) pool.push({ kind: 'evolution', id: evo, slot: index, weight: 4 })
    else if (slot.level < MAX_WEAPON_LEVEL) pool.push({ kind: 'weaponLevel', id: slot.id, slot: index, level: slot.level + 1, weight: 0.9 })
  })

  const free = build.slots.length < PLAYER.slots
  for (const id of BASE_WEAPONS) {
    if (owned.has(id) || evolvedFrom.has(id) || WEAPONS[id].level > ctx.level) continue
    pool.push({ kind: 'weapon', id, replace: !free, weight: free ? 1.4 : 0.6 })
  }

  if (normalUpgradesMaxed(build)) {
    for (const id of Object.keys(MASTERY)) pool.push({ kind: 'mastery', id, level: ms(build, id) + 1, weight: 1 })
  }
  return pool
}

// Drei zufällige, verschiedene Karten. Reichen die normalen Karten nicht, füllt Mastery auf.
export function rollCards(build, ctx, rng = Math.random, count = 3) {
  const pool = cardPool(build, ctx)
  if (ctx.hp < ctx.maxHp) pool.push({ kind: 'heal', id: 'heal', weight: ctx.hp / ctx.maxHp < 0.5 ? 1.6 : 0.5 })

  const picked = []
  while (picked.length < count && pool.length) {
    const total = pool.reduce((sum, c) => sum + c.weight, 0)
    let r = rng() * total
    let index = pool.findIndex((c) => (r -= c.weight) <= 0)
    if (index < 0) index = pool.length - 1
    picked.push(pool.splice(index, 1)[0])
  }
  const masteryIds = Object.keys(MASTERY).filter((id) => !picked.some((c) => c.kind === 'mastery' && c.id === id))
  while (picked.length < count && masteryIds.length) {
    const id = masteryIds.splice(Math.floor(rng() * masteryIds.length), 1)[0]
    picked.push({ kind: 'mastery', id, level: ms(build, id) + 1, weight: 1 })
  }
  return picked.map(({ weight, ...card }) => describeCard(build, card))
}

// Texte für die Anzeige
export function describeCard(build, card) {
  switch (card.kind) {
    case 'upgrade': {
      const def = UPGRADES[card.id]
      return { ...card, title: def.name, text: def.text(def.step), icon: def.icon, tag: `STUFE ${card.level}/${def.max}` }
    }
    case 'weaponLevel': {
      const bonus = Math.round((WEAPON_LEVEL_BONUS[card.level - 1] - WEAPON_LEVEL_BONUS[card.level - 2]) * 100)
      return { ...card, title: WEAPONS[card.id].name, text: `+${bonus} % Grundschaden`, icon: 'mdi-pistol', tag: `WAFFE ${card.level}/${MAX_WEAPON_LEVEL}` }
    }
    case 'weapon': {
      const w = WEAPONS[card.id]
      const dmg = w.pellets ? `${w.damage}×${w.pellets}` : w.damage
      return {
        ...card,
        title: w.name,
        text: `${dmg} Schaden · ${w.rate}/s · ${w.flame ? 'Tank' : 'Magazin'} ${w.mag}${card.replace ? ' · ersetzt eine Waffe' : ''}`,
        icon: 'mdi-pistol',
        tag: 'NEUE WAFFE',
      }
    }
    case 'evolution': {
      const w = WEAPONS[card.id]
      const extra = w.burn ? 'Brennende Projektile, Feuer springt über' : w.cluster ? '+3 Folgeexplosionen' : `${w.rate}/s · Magazin ${w.mag}`
      return { ...card, title: w.name, text: `Entwickelt ${WEAPONS[w.from].name}: ${extra}`, icon: 'mdi-creation', tag: 'EVOLUTION' }
    }
    case 'mastery': {
      const def = MASTERY[card.id]
      const now = masteryBonus(def.step, card.level - 1)
      const next = masteryBonus(def.step, card.level)
      const fmt = (v) => (def.step < 1 ? `${Math.round(v * 1000) / 10} %` : `${Math.round(v * 10) / 10}`)
      return { ...card, title: def.name, text: `${def.text}: +${fmt(now)} → +${fmt(next)}`, icon: def.icon, tag: `MASTERY ${card.level}` }
    }
    default:
      return { ...card, title: 'INSTANT HEAL', text: `Heilt sofort ${INSTANT_HEAL} HP`, icon: 'mdi-medical-bag', tag: 'HEILUNG' }
  }
}

// Karte anwenden. replaceSlot = Index der Waffe, die eine neue Waffe ersetzt (bei vollen Slots).
// Liefert { heal, maxHpGain, weaponSlot } für das Spiel.
export function applyCard(build, card, replaceSlot = null) {
  const result = { heal: 0, maxHpGain: 0, weaponSlot: null }
  const before = playerStats(build).maxHp
  switch (card.kind) {
    case 'upgrade':
      build.upgrades[card.id] = Math.min(UPGRADES[card.id].max, up(build, card.id) + 1)
      break
    case 'mastery':
      build.mastery[card.id] = ms(build, card.id) + 1
      break
    case 'weaponLevel':
      build.slots[card.slot].level = Math.min(MAX_WEAPON_LEVEL, build.slots[card.slot].level + 1)
      break
    case 'evolution':
      build.slots[card.slot] = makeSlot(card.id, build.slots[card.slot].level)
      result.weaponSlot = card.slot
      break
    case 'weapon': {
      let index = build.slots.length
      if (index >= PLAYER.slots) {
        if (replaceSlot == null) throw new Error('replaceSlot fehlt')
        index = replaceSlot
      }
      build.slots[index] = makeSlot(card.id)
      result.weaponSlot = index
      break
    }
    default:
      result.heal = INSTANT_HEAL
  }
  if (result.weaponSlot != null && !build.used.includes(build.slots[result.weaponSlot].id)) build.used.push(build.slots[result.weaponSlot].id)
  result.maxHpGain = Math.max(0, playerStats(build).maxHp - before)
  return result
}

// Kurzfassung für die Bestenliste
export function buildSummary(build) {
  return {
    weapons: [...build.used],
    upgrades: Object.fromEntries(
      [...Object.entries(build.upgrades), ...Object.entries(build.mastery)].filter(([, level]) => level > 0),
    ),
  }
}
