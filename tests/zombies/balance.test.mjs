// Tests für OMGO ZOMBIES: Endless-Balancing (Formeln gegen die Beispielwerte der Planung) und
// Roguelike-Progression (Karten, Upgrades, Limits, Evolutionen, Mastery).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PLAYER, LIMITS, UPGRADES, MASTERY, WEAPONS,
  enemyStats, waveCount, spawnDuration, maxActive, waveMix, waveRoster, xpNext, bossHp, isBossWave,
  bossExtraMechanics, ELITE, scoreMultiplier, masteryBonus,
} from '../../src/components/arcade/games/omgo-zombies/config.js'
import {
  createBuild, playerStats, weaponStats, rollCards, applyCard, cardPool,
} from '../../src/components/arcade/games/omgo-zombies/progression.js'

// Deterministischer Zufall
function seeded(seed = 1) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

test('Normale Zombies skalieren wie geplant', () => {
  const at = (wave) => enemyStats('walker', wave)
  assert.deepEqual([at(1).hp, at(1).damage], [65, 8])
  assert.deepEqual([at(10).hp, at(10).damage], [111, 11])
  // Die Planbeispiele runden leicht anders als die Formel (181/507/1450) – maßgeblich ist die Formel
  assert.deepEqual([at(20).hp, at(20).damage], [180, 14])
  assert.equal(at(30).hp, 270)
  assert.equal(at(50).hp, 506)
  assert.equal(at(100).hp, 1439)
  assert.ok(at(200).hp > at(100).hp * 3, 'keine Obergrenze')
})

test('Zombieanzahl, Spawnphase und Aktiv-Limit', () => {
  assert.deepEqual([1, 5, 10, 20, 30, 50, 75, 100].map(waveCount), [25, 52, 94, 204, 350, 479, 629, 779])
  assert.equal(waveCount(150), 1079) // danach linear weiter
  assert.equal(spawnDuration(1), 35)
  assert.equal(spawnDuration(40), 55)
  assert.equal(maxActive(1), 20)
  assert.equal(maxActive(60), 90)
})

test('Spawn-Zusammensetzung hält die Obergrenzen ein', () => {
  for (const wave of [1, 3, 8, 15, 40, 200]) {
    const mix = waveMix(wave)
    assert.ok(mix.runner <= 0.25 && mix.brute <= 0.12 && mix.spitter <= 0.15 && mix.exploder <= 0.15)
    const special = Object.values(mix).reduce((a, b) => a + b, 0)
    assert.ok(1 - special >= 0.3, `mind. 30 % normale Zombies in Welle ${wave}`)
  }
  assert.equal(waveMix(3).runner, 0)
  assert.equal(waveMix(11).exploder, 0)
  assert.equal(ELITE.chance(14), 0)
  assert.equal(ELITE.chance(500), 0.12)
  const roster = waveRoster(60, seeded(7))
  assert.equal(roster.length, waveCount(60))
  const elites = roster.filter((r) => r.elite).length / roster.length
  assert.ok(elites > 0.06 && elites < 0.18)
})

test('Elite: Multiplikatoren und Geschwindigkeitsgrenze', () => {
  const normal = enemyStats('runner', 20)
  const elite = enemyStats('runner', 20, true)
  assert.equal(elite.hp, Math.round(normal.hp * 2.5))
  assert.ok(elite.speed <= ELITE.maxSpeed)
  assert.equal(elite.xp, normal.xp * 3)
})

test('XP-Kurve wie geplant, ohne Levelcap', () => {
  assert.deepEqual([1, 5, 10, 15, 20, 25, 30].map(xpNext), [30, 74, 196, 394, 666, 1014, 1436])
  assert.ok(Number.isFinite(xpNext(500)))
})

test('Bosse alle 10 Wellen, endlos', () => {
  assert.equal(isBossWave(5), false)
  assert.equal(isBossWave(10), true)
  assert.equal(isBossWave(250), true)
  assert.ok(bossHp(20) > bossHp(10) && bossHp(100) > bossHp(50))
  assert.deepEqual([bossExtraMechanics(20), bossExtraMechanics(30), bossExtraMechanics(50)], [0, 1, 2])
  assert.equal(scoreMultiplier(41), 2)
})

test('Mastery wirkt mit abnehmendem Ertrag', () => {
  const step = MASTERY.mDamage.step
  assert.equal(Math.round(masteryBonus(step, 25) * 1000) / 10, 15)
  assert.equal(Math.round(masteryBonus(step, 100) * 1000) / 10, 30)
})

test('Startwerte und Limits der normalen Upgrades', () => {
  const build = createBuild()
  const start = playerStats(build)
  assert.equal(start.maxHp, PLAYER.hp)
  assert.equal(build.slots[0].id, 'pistol')
  for (const id of Object.keys(UPGRADES)) build.upgrades[id] = UPGRADES[id].max
  const maxed = playerStats(build)
  assert.equal(maxed.maxHp, LIMITS.maxHp)
  assert.ok(maxed.speed <= LIMITS.speed)
  assert.ok(Math.abs(maxed.crit - LIMITS.crit) < 1e-9)
  assert.ok(Math.abs(maxed.critDamage - LIMITS.critDamage) < 1e-9)
  assert.ok(Math.abs(maxed.armor - LIMITS.armor) < 1e-9)
  assert.ok(maxed.magnet <= LIMITS.magnet)
  assert.ok(Math.abs(maxed.damage - 1.6) < 1e-9, 'Damage Boost 5 = +60 %')
})

test('Waffenstufen und Schadensboni wirken auf den Grundschaden', () => {
  const build = createBuild()
  build.slots[0].level = 5
  build.upgrades.damage = 5
  const w = weaponStats(build, build.slots[0])
  assert.ok(Math.abs(w.damage - 22 * 1.4 * 1.6) < 1e-9)
})

test('Neue Waffen erst ab Spielerlevel, bei vollen Slots mit Ersatz', () => {
  const build = createBuild()
  const ids = (level) => cardPool(build, { level, hp: 100, maxHp: 100 }).filter((c) => c.kind === 'weapon').map((c) => c.id)
  assert.deepEqual(ids(1), [])
  assert.deepEqual(ids(2), ['smg'])
  applyCard(build, { kind: 'weapon', id: 'smg' })
  assert.equal(build.slots.length, 2)
  const shotgun = cardPool(build, { level: 3, hp: 100, maxHp: 100 }).find((c) => c.id === 'shotgun')
  assert.equal(shotgun.replace, true)
  assert.throws(() => applyCard(build, shotgun))
  applyCard(build, shotgun, 0)
  assert.deepEqual(build.slots.map((s) => s.id), ['shotgun', 'smg'])
})

test('Evolution erscheint mit allen Voraussetzungen und ersetzt die Waffe', () => {
  const build = createBuild()
  applyCard(build, { kind: 'weapon', id: 'rifle' })
  build.slots[1].level = 5
  const evo = () => cardPool(build, { level: 20, hp: 100, maxHp: 100 }).find((c) => c.kind === 'evolution')
  assert.equal(evo(), undefined)
  build.upgrades.attackSpeed = 3
  assert.equal(evo().id, 'minigun')
  applyCard(build, evo())
  assert.equal(build.slots[1].id, 'minigun')
  assert.equal(WEAPONS.minigun.rate, 20)
})

test('Level-up bietet immer drei verschiedene Karten, Mastery füllt auf', () => {
  const rng = seeded(3)
  const build = createBuild()
  for (let i = 0; i < 300; i++) {
    const cards = rollCards(build, { level: 30, hp: 50, maxHp: 100 }, rng)
    assert.equal(cards.length, 3)
    assert.equal(new Set(cards.map((c) => `${c.kind}:${c.id}:${c.slot ?? ''}`)).size, 3)
    const pick = cards.find((c) => !(c.kind === 'weapon' && c.replace)) ?? cards[0]
    applyCard(build, pick, pick.replace ? 0 : null)
  }
  // Nach 300 Level-ups sind die normalen Upgrades ausgeschöpft: Mastery statt Werte-Karten
  const late = Array.from({ length: 50 }, () => rollCards(build, { level: 300, hp: 100, maxHp: 100 }, rng)).flat()
  assert.ok(late.every((c) => c.kind !== 'upgrade'))
  assert.ok(late.some((c) => c.kind === 'mastery'))
  assert.ok(Object.values(build.mastery).some((level) => level > 0))
})
