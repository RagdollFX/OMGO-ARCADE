// Tests für OMGO ZOMBIES: Upgrade-System – Stat-Formel, Bäume mit Stufen, Synergien, Relikte,
// Evolutionen und Kartenwahl.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PLAYER, WEAPONS, WEAPON_IDS, CARD_COUNT, EVOLUTION_LEVEL } from '../../src/components/arcade/games/omgo-zombies/config.js'
import {
  TREES, UPGRADES, SYNERGIES, RELICS, EVOLUTIONS,
} from '../../src/components/arcade/games/omgo-zombies/upgrades.js'
import {
  createBuild, computeStats, applyFormula, cardPool, rollCards, rollRelics, evolutionCards, applyCard, upgradeLimit,
  buildOverview, buildSummary, REPEAT_MAX,
} from '../../src/components/arcade/games/omgo-zombies/progression.js'

function seeded(seed = 1) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

const take = (build, id) => applyCard(build, { kind: 'upgrade', id })
const STAT_KEYS = Object.keys(computeStats(createBuild('pistol')))

test('Stat-Formel: positive Boni addieren, negative multiplizieren, flach zuletzt', () => {
  // 10 × (1 + 0,15 + 0,4) × (1 − 0,2) × (1 − 0,3) + 2 = 10,68
  const v = applyFormula(10, [{ p: 0.15 }, { p: 0.4 }, { p: -0.2 }, { p: -0.3 }, { f: 2 }])
  assert.ok(Math.abs(v - 10.68) < 1e-9)
  assert.equal(applyFormula(6, [{ x: 3 }, { f: 1 }]), 19)
  assert.equal(applyFormula(5, [{ p: -1 }]), 0)
})

test('Katalog: 25 Bäume à 4 Upgrades, 12 Synergien, 12 Relikte, 3 Evolutionen pro Waffe', () => {
  assert.equal(TREES.length, 25)
  for (const tree of TREES) {
    assert.deepEqual(tree.nodes.map((n) => n.tier), [1, 2, 2, 3], tree.id)
  }
  assert.equal(Object.keys(UPGRADES).length, 100)
  assert.equal(SYNERGIES.length, 12)
  assert.equal(RELICS.length, 12)
  for (const id of WEAPON_IDS) assert.equal(EVOLUTIONS[id].length, 3, id)
  // Alle Voraussetzungen existieren, alle Mods nutzen bekannte Werte
  for (const syn of SYNERGIES) for (const id of syn.needs) assert.ok(UPGRADES[id], `${syn.id} braucht ${id}`)
  const known = new Set(STAT_KEYS)
  const all = [...Object.values(UPGRADES), ...SYNERGIES, ...RELICS, ...Object.values(EVOLUTIONS).flat()]
  for (const src of all) for (const m of src.mods ?? []) assert.ok(known.has(m.s), `${src.id}: ${m.s}`)
})

test('Startwerte entsprechen der gewählten Waffe', () => {
  for (const id of WEAPON_IDS) {
    const s = computeStats(createBuild(id))
    const w = WEAPONS[id]
    assert.equal(s.bulletDamage, w.damage)
    assert.equal(s.rate, w.rate)
    assert.equal(s.mag, w.mag)
    assert.equal(s.projectiles, w.projectiles)
    assert.equal(s.reloadTime, w.reload)
    assert.equal(s.maxHp, PLAYER.hearts * PLAYER.heart)
    assert.equal(s.dodge, 0)
  }
  assert.throws(() => createBuild('laser'))
})

test('Baum: Stufe 2 nach Stufe 1, Stufe 3 nach einer der Stufe-2-Karten', () => {
  const build = createBuild('pistol')
  const ids = () => cardPool(build, { level: 1 }).map((c) => c.id)
  assert.ok(ids().includes('steadyAim'))
  assert.ok(!ids().includes('piercer') && !ids().includes('executioner'))
  take(build, 'steadyAim')
  assert.ok(ids().includes('piercer') && ids().includes('marksman'))
  assert.ok(!ids().includes('steadyAim'), 'jedes Upgrade nur einmal')
  assert.ok(!ids().includes('executioner'))
  take(build, 'marksman')
  assert.ok(ids().includes('executioner'))
  assert.ok(ids().includes('piercer'), 'das andere Stufe-2-Upgrade bleibt wählbar')
})

test('Ab Level 20 bis zu 3×, außer einmalige Upgrades', () => {
  assert.equal(upgradeLimit(UPGRADES.hairTrigger, EVOLUTION_LEVEL - 1), 1)
  assert.equal(upgradeLimit(UPGRADES.hairTrigger, EVOLUTION_LEVEL), REPEAT_MAX)
  assert.equal(upgradeLimit(UPGRADES.executioner, 99), 1)
  const build = createBuild('pistol')
  take(build, 'hairTrigger')
  const repeat = cardPool(build, { level: 25 }).find((c) => c.id === 'hairTrigger')
  assert.ok(repeat && repeat.weight < 1)
  take(build, 'hairTrigger')
  take(build, 'hairTrigger')
  assert.ok(!cardPool(build, { level: 25 }).some((c) => c.id === 'hairTrigger'))
  assert.ok(Math.abs(computeStats(build).rate - 4 * 1.75) < 1e-9)
})

test('Werte aus Upgrades: Projektile, Streuung, Durchschlag, Herzen', () => {
  const build = createBuild('pistol')
  take(build, 'twinShot')
  take(build, 'volleyFire') // verdoppelt die Grund-Projektile, +1
  let s = computeStats(build)
  assert.equal(s.projectiles, 4)
  assert.equal(s.spread, 25)
  assert.ok(Math.abs(s.bulletDamage - 22 * 0.9 * 0.75) < 1e-9, 'negative Boni multiplizieren sich')
  take(build, 'steadyAim')
  assert.equal(computeStats(build).spread, 10)
  take(build, 'vitality')
  take(build, 'giant')
  s = computeStats(build)
  assert.equal(s.hearts, 7)
  assert.equal(s.maxHp, 7 * PLAYER.heart)
  assert.ok(Math.abs(s.charSize - 1.25) < 1e-9)
})

test('Synergie erscheint erst mit allen Voraussetzungen', () => {
  const build = createBuild('pistol')
  const has = () => cardPool(build, { level: 1 }).some((c) => c.kind === 'synergy' && c.id === 'gunsmith')
  take(build, 'heavyRounds')
  take(build, 'hairTrigger')
  take(build, 'sleight')
  assert.equal(has(), false)
  take(build, 'bandolier')
  assert.equal(has(), true)
  applyCard(build, { kind: 'synergy', id: 'gunsmith' })
  assert.equal(has(), false)
  const s = computeStats(build)
  assert.equal(s.pierce, 1)
  assert.equal(s.mag, 6 + 2 + 1)
})

test('Relikte: Boss-Belohnung mit Nachteil, keine doppelten', () => {
  const build = createBuild('pistol')
  const rng = seeded(5)
  const cards = rollRelics(build, rng)
  assert.equal(cards.length, 3)
  assert.ok(cards.every((c) => c.kind === 'relic'))
  applyCard(build, { kind: 'relic', id: 'rGlass' })
  const s = computeStats(build)
  assert.equal(s.allDamage, 2)
  assert.equal(s.bulletDamage, 44)
  assert.equal(s.dodgeCap, 0)
  assert.equal(s.fx.glass, 1)
  for (let i = 0; i < 30; i++) assert.ok(!rollRelics(build, rng).some((c) => c.id === 'rGlass'))
  applyCard(build, { kind: 'relic', id: 'rVitality' })
  assert.equal(computeStats(build).hearts, 8)
})

test('Evolution: 3 Wege der eigenen Waffe, danach keine mehr', () => {
  const build = createBuild('shotgun')
  const cards = evolutionCards(build)
  assert.deepEqual(cards.map((c) => c.id), ['breacher', 'doubleBarrel', 'slug'])
  applyCard(build, cards[2])
  const s = computeStats(build)
  assert.equal(s.projectiles, 1)
  assert.ok(Math.abs(s.bulletDamage - 11 * 2.5) < 1e-9, 'Slug: 3 weitere Projektile → +150 % Schaden')
  assert.deepEqual(evolutionCards(build), [])
  assert.throws(() => applyCard(createBuild('pistol'), { kind: 'evolution', id: 'slug' }))
})

test('Level-up: 5 verschiedene Karten, am Ende eine Heilkarte', () => {
  const rng = seeded(3)
  const build = createBuild('rifle')
  for (let i = 0; i < 400; i++) {
    const cards = rollCards(build, { level: 30 }, rng)
    assert.ok(cards.length >= 1 && cards.length <= CARD_COUNT)
    assert.equal(new Set(cards.map((c) => `${c.kind}:${c.id}`)).size, cards.length)
    if (i < 40) assert.equal(cards.length, CARD_COUNT)
    applyCard(build, cards[0])
  }
  // Alles genommen: nur noch Heilung
  const last = rollCards(build, { level: 30 }, rng)
  assert.deepEqual(last.map((c) => c.kind), ['heal'])
  for (const node of Object.values(UPGRADES)) assert.equal(build.owned[node.id], node.once ? 1 : REPEAT_MAX, node.id)
  assert.equal(build.synergies.length, SYNERGIES.length)
  // Auch mit allem bleiben die Werte gültig
  const s = computeStats(build)
  for (const [k, v] of Object.entries(s)) if (typeof v === 'number') assert.ok(Number.isFinite(v), k)
  assert.ok(s.hearts <= PLAYER.maxHearts && s.dodge <= s.dodgeCap)
})

test('Übersicht und Kurzfassung für Pause und Bestenliste', () => {
  const build = createBuild('sniper')
  take(build, 'kindle')
  take(build, 'blaze')
  applyCard(build, { kind: 'relic', id: 'rPower' })
  const o = buildOverview(build)
  assert.equal(o.weapon, 'SNIPER')
  assert.equal(o.trees.length, 1)
  assert.deepEqual(o.trees[0].nodes.map((n) => n.count), [1, 0, 1, 0])
  assert.deepEqual(o.relics, ['WUCHT'])
  const sum = buildSummary(build)
  assert.deepEqual(sum.weapons, ['sniper'])
  assert.deepEqual(sum.upgrades, { kindle: 1, blaze: 1 })
})

test('Seelenherz-Upgrades melden ihr Seelenherz', () => {
  const build = createBuild('pistol')
  assert.equal(take(build, 'soulShield').soulHearts, 1)
  assert.equal(take(build, 'soulPower').soulHearts, 0)
  assert.equal(applyCard(build, { kind: 'heal', id: 'heal' }).heal, PLAYER.heart)
})
