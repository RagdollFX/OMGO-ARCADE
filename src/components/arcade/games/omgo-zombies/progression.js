// OMGO ZOMBIES: Build eines Runs. Eine Waffe, gewählte Upgrades aus den Bäumen, Synergien, Relikte
// und eine Evolution. Daraus berechnet computeStats() alle Werte mit der Stat-Formel:
//
//   Wert = Grundwert × Faktoren × (1 + Summe positiver Boni) × Produkt(1 − negative Boni) + flache Boni
//
// Positive Boni addieren sich, negative multiplizieren sich, dadurch wirken Nachteile stärker.
// Level-up-Karten werden hier gewürfelt und angewendet. Kein three.js, damit es testbar bleibt.
import { PLAYER, WEAPONS, STATUS, EVOLUTION_LEVEL, CARD_COUNT } from './config.js'
import {
  TREES, UPGRADES, TREE_BY_ID, GROUPS, SYNERGIES, SYNERGY_BY_ID, RELICS, RELIC_BY_ID, EVOLUTIONS, EVOLUTION_BY_ID,
} from './upgrades.js'

export const REPEAT_MAX = 3 // ab Level 20 darf man Upgrades ohne `once` bis zu 3× nehmen
const ROMAN = ['', 'I', 'II', 'III']

export function createBuild(weapon = 'pistol') {
  if (!WEAPONS[weapon]) throw new Error(`Unbekannte Waffe: ${weapon}`)
  return { weapon, owned: {}, synergies: [], relics: [], evolution: null }
}

const count = (build, id) => build.owned[id] ?? 0

// Alle Quellen von Werten und Effekten im Build, in fester Reihenfolge
function sources(build) {
  const list = []
  for (const [id, n] of Object.entries(build.owned)) for (let i = 0; i < n; i++) list.push(UPGRADES[id])
  for (const id of build.synergies) list.push(SYNERGY_BY_ID[id])
  for (const id of build.relics) list.push(RELIC_BY_ID[id])
  if (build.evolution) list.push(EVOLUTION_BY_ID[build.evolution])
  return list
}

// Stat-Formel für einen einzelnen Wert. mods = [{ p }, { f }, { x }]
export function applyFormula(base, mods) {
  let pos = 0
  let neg = 1
  let flat = 0
  let factor = 1
  for (const m of mods) {
    if (m.p > 0) pos += m.p
    else if (m.p < 0) neg *= Math.max(0, 1 + m.p)
    if (m.f) flat += m.f
    if (m.x) factor *= m.x
  }
  return base * factor * (1 + pos) * neg + flat
}

function baseStats(w) {
  return {
    damage: w.damage, flatDamage: 0, allDamage: 1, rate: w.rate, reload: 1, mag: w.mag, projectiles: w.projectiles,
    spread: w.spread, pierce: w.pierce, bounce: w.bounce, bulletSpeed: w.speed, size: 1, knockback: w.knockback,
    range: w.range, moveSpeed: PLAYER.speed, walk: PLAYER.walk, hearts: PLAYER.hearts, dodge: 0,
    dodgeCap: PLAYER.dodgeCap, pickup: PLAYER.magnet, vision: PLAYER.vision, charSize: 1, summonDamage: 1,
    summonRate: 1, burnDamage: 1, lightningDamage: STATUS.lightning.damage, lightningArea: 1, freezeDuration: 1,
    curseDamage: STATUS.curse.damage, xpGain: 1,
  }
}

/**
 * Alle Werte des Builds. extra = zusätzliche Modifikatoren aus dem laufenden Spiel
 * (z. B. Tailwind-Stapel, Fresh Mag, Seelenherzen), im selben Format wie mods.
 */
export function computeStats(build, extra = []) {
  const w = WEAPONS[build.weapon]
  const base = baseStats(w)
  const byStat = Object.fromEntries(Object.keys(base).map((k) => [k, []]))
  const fx = {}
  for (const src of sources(build)) {
    for (const m of src.mods ?? []) byStat[m.s].push(m)
    for (const [k, v] of Object.entries(src.fx ?? {})) fx[k] = (fx[k] ?? 0) + v
  }
  for (const m of extra) byStat[m.s].push(m)

  const s = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, applyFormula(v, byStat[k])]))
  s.fx = fx
  s.weapon = build.weapon
  s.evolution = build.evolution
  s.flame = !!w.flame
  s.splash = w.splash ?? 0
  s.proc = w.proc ?? 1

  // Ganzzahlige und begrenzte Werte
  s.hearts = Math.max(1, Math.min(PLAYER.maxHearts, Math.round(s.hearts)))
  s.maxHp = s.hearts * PLAYER.heart
  s.projectiles = Math.max(1, Math.round(s.projectiles))
  s.pierce = Math.max(0, Math.round(s.pierce))
  s.bounce = Math.max(0, Math.round(s.bounce))
  s.mag = Math.max(1, Math.round(s.mag))
  s.spread = Math.max(0, s.spread)
  s.walk = Math.max(0, Math.min(1, s.walk))
  s.reload = Math.max(0.1, s.reload)
  s.reloadTime = w.reload / s.reload
  s.size = Math.max(0.2, s.size)
  s.charSize = Math.max(0.5, s.charSize)
  s.moveFactor = s.moveSpeed / PLAYER.speed

  // Besondere Regeln aus Upgrades, Relikten und Evolutionen
  if (fx.slug) {
    s.damage *= 1 + 0.5 * (s.projectiles - 1) // jedes weitere Projektil wird zu +50 % Schaden
    s.projectiles = 1
  }
  if (fx.might) s.flatDamage += 2 * s.hearts
  if (fx.windScale) s.allDamage *= Math.max(0.2, s.moveFactor)
  if (fx.reflex) s.dodge += Math.max(0, s.moveFactor - 1) * 0.5
  s.dodgeCap = Math.max(0, s.dodgeCap)
  s.dodge = Math.max(0, Math.min(s.dodgeCap, s.dodge))

  s.bulletDamage = (s.damage + s.flatDamage) * s.allDamage // endgültiger Schaden pro Projektil
  s.damageFactor = s.bulletDamage / w.damage // für Effekte, die mit dem Waffenschaden skalieren
  s.spreadRad = (s.spread * Math.PI) / 180
  return s
}

// ---------- Karten ----------
function nodeAvailable(build, node) {
  if (node.tier === 1) return true
  const tree = TREE_BY_ID[node.tree]
  const tier = (t) => tree.nodes.filter((n) => n.tier === t).some((n) => count(build, n.id) > 0)
  return node.tier === 2 ? tier(1) : tier(2)
}

export function upgradeLimit(node, level) {
  return node.once || level < EVOLUTION_LEVEL ? 1 : REPEAT_MAX
}

// Alle möglichen Level-up-Karten mit Gewicht. ctx = { level }
export function cardPool(build, ctx = { level: 1 }) {
  const pool = []
  for (const node of Object.values(UPGRADES)) {
    const n = count(build, node.id)
    if (n >= upgradeLimit(node, ctx.level) || !nodeAvailable(build, node)) continue
    // Tiefer im Baum etwas wahrscheinlicher, Wiederholungen seltener
    const weight = n > 0 ? 0.35 : [0, 1, 1.25, 1.5][node.tier]
    pool.push({ kind: 'upgrade', id: node.id, weight })
  }
  for (const syn of SYNERGIES) {
    if (build.synergies.includes(syn.id) || !syn.needs.every((id) => count(build, id) > 0)) continue
    pool.push({ kind: 'synergy', id: syn.id, weight: 2.5 })
  }
  return pool
}

function weightedPick(pool, n, rng) {
  const picked = []
  const list = [...pool]
  while (picked.length < n && list.length) {
    const total = list.reduce((sum, c) => sum + c.weight, 0)
    let r = rng() * total
    let index = list.findIndex((c) => (r -= c.weight) <= 0)
    if (index < 0) index = list.length - 1
    picked.push(list.splice(index, 1)[0])
  }
  return picked
}

const HEAL_CARD = { kind: 'heal', id: 'heal' }

// Level-up: bis zu 5 verschiedene Karten. Ist nichts mehr übrig, bleibt eine Heilkarte.
export function rollCards(build, ctx, rng = Math.random, n = CARD_COUNT) {
  const picked = weightedPick(cardPool(build, ctx), n, rng)
  return (picked.length ? picked : [HEAL_CARD]).map(({ weight, ...card }) => describeCard(build, card))
}

// Boss-Belohnung: 3 Relikte, die man noch nicht hat
export function rollRelics(build, rng = Math.random, n = 3) {
  const pool = RELICS.filter((r) => !build.relics.includes(r.id)).map((r) => ({ kind: 'relic', id: r.id, weight: 1 }))
  const picked = weightedPick(pool, n, rng)
  return (picked.length ? picked : [HEAL_CARD]).map(({ weight, ...card }) => describeCard(build, card))
}

// Level 20: die drei Evolutionen der eigenen Waffe
export function evolutionCards(build) {
  if (build.evolution) return []
  return EVOLUTIONS[build.weapon].map((e) => describeCard(build, { kind: 'evolution', id: e.id }))
}

// Texte für die Anzeige
export function describeCard(build, card) {
  switch (card.kind) {
    case 'upgrade': {
      const node = UPGRADES[card.id]
      const tree = TREE_BY_ID[node.tree]
      const n = count(build, card.id)
      return {
        ...card, title: node.name, text: node.text, icon: tree.icon, group: tree.group, color: GROUPS[tree.group].color,
        tag: `${tree.name} ${ROMAN[node.tier]}${n ? ` · ×${n + 1}` : ''}`, tier: node.tier,
      }
    }
    case 'synergy': {
      const syn = SYNERGY_BY_ID[card.id]
      const needs = syn.needs.map((id) => UPGRADES[id].name).join(' + ')
      return { ...card, title: syn.name, text: `${syn.text} (${needs})`, icon: 'mdi-link-variant', color: '#ff4d5a', tag: 'SYNERGIE' }
    }
    case 'relic': {
      const relic = RELIC_BY_ID[card.id]
      return { ...card, title: relic.name, text: relic.text, icon: 'mdi-book-open-variant', color: '#ff3dd8', tag: 'RELIKT' }
    }
    case 'evolution': {
      const evo = EVOLUTION_BY_ID[card.id]
      return { ...card, title: evo.name, text: evo.text, icon: 'mdi-creation', color: '#ff3dd8', tag: `EVOLUTION · ${WEAPONS[evo.weapon].name}` }
    }
    default:
      return { ...card, title: 'ERHOLUNG', text: `Heilt ${PLAYER.heart} HP (1 Herz)`, icon: 'mdi-medical-bag', color: '#b6ff3a', tag: 'HEILUNG' }
  }
}

// Karte anwenden. Liefert { heal, soulHearts } für das Spiel.
export function applyCard(build, card) {
  const result = { heal: 0, soulHearts: 0 }
  switch (card.kind) {
    case 'upgrade': {
      const node = UPGRADES[card.id]
      if (!node) throw new Error(`Unbekanntes Upgrade: ${card.id}`)
      build.owned[card.id] = count(build, card.id) + 1
      result.soulHearts = node.fx?.soulGrant ?? 0
      break
    }
    case 'synergy':
      if (!build.synergies.includes(card.id)) build.synergies.push(card.id)
      break
    case 'relic':
      if (!build.relics.includes(card.id)) build.relics.push(card.id)
      break
    case 'evolution':
      if (EVOLUTION_BY_ID[card.id]?.weapon !== build.weapon) throw new Error('Evolution passt nicht zur Waffe')
      build.evolution = card.id
      break
    default:
      result.heal = PLAYER.heart
  }
  return result
}

// Übersicht für das Pausenmenü
export function buildOverview(build) {
  return {
    weapon: WEAPONS[build.weapon].name,
    evolution: build.evolution ? EVOLUTION_BY_ID[build.evolution].name : null,
    trees: TREES.filter((t) => t.nodes.some((n) => count(build, n.id))).map((t) => ({
      id: t.id,
      name: t.name,
      icon: t.icon,
      color: GROUPS[t.group].color,
      nodes: t.nodes.map((n) => ({ name: n.name, tier: n.tier, count: count(build, n.id) })),
    })),
    synergies: build.synergies.map((id) => SYNERGY_BY_ID[id].name),
    relics: build.relics.map((id) => RELIC_BY_ID[id].name.replace(/^RELIKT: /, '')),
  }
}

// Kurzfassung für die Bestenliste
export function buildSummary(build) {
  return {
    weapons: [build.weapon],
    evolution: build.evolution,
    upgrades: { ...build.owned },
    synergies: [...build.synergies],
    relics: [...build.relics],
  }
}
