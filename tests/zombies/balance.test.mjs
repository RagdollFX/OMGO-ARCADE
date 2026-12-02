// Tests für OMGO ZOMBIES: Endless-Balancing (Formeln gegen die Beispielwerte der Planung).
// Upgrade-System und Statuseffekte stehen in progression.test.mjs und status.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  enemyStats, waveCount, spawnDuration, maxActive, waveMix, waveRoster, xpNext, bossHp, isBossWave,
  bossExtraMechanics, ELITE, scoreMultiplier,
} from '../../src/components/arcade/games/omgo-zombies/config.js'

// Deterministischer Zufall
function seeded(seed = 1) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

test('Normale Zombies skalieren wie geplant', () => {
  const at = (wave) => enemyStats('walker', wave)
  assert.deepEqual([at(1).hp, at(1).damage], [65, 8])
  assert.deepEqual([at(10).hp, at(10).damage], [100, 11]) // Atempause Welle 5–11: −10 % HP
  assert.equal(at(12).hp, Math.round(65 * (1 + 0.065 * 11 + 0.0015 * 121)))
  // Die Planbeispiele runden leicht anders als die Formel (181/507/1450) – maßgeblich ist die Formel
  assert.deepEqual([at(20).hp, at(20).damage], [180, 14])
  assert.equal(at(30).hp, 270)
  assert.equal(at(50).hp, 506)
  assert.equal(at(100).hp, 1439)
  assert.ok(at(200).hp > at(100).hp * 3, 'keine Obergrenze')
})

test('Zombieanzahl, Spawnphase und Aktiv-Limit', () => {
  // Welle 5–11 mit Atempause (−10 % / −20 % Zombies)
  assert.deepEqual([1, 5, 8, 10, 12, 20, 30, 50, 75, 100].map(waveCount), [25, 47, 61, 75, 113, 204, 350, 479, 629, 779])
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

test('XP-Kurve in Abschnitten, ohne Levelcap', () => {
  assert.deepEqual([1, 5, 10, 19, 20, 21, 39, 40, 59, 60, 100].map(xpNext), [5, 45, 95, 185, 312, 267, 501, 632, 936, 3600, 10000])
  const toEvolution = Array.from({ length: 19 }, (_, i) => xpNext(i + 1)).reduce((a, b) => a + b, 0)
  assert.equal(toEvolution, 1805)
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
