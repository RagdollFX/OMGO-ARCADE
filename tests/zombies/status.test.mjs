// Tests für OMGO ZOMBIES: Statuseffekte (Brennen stapelt, Einfrieren mit Boss-Regel, Fluch).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STATUS } from '../../src/components/arcade/games/omgo-zombies/config.js'
import {
  createStatus, addBurn, burnStacks, burnDps, applyFreeze, applyCurse, tickStatus, isFrozen, isCursed, clearStatus,
} from '../../src/components/arcade/games/omgo-zombies/status.js'

function run(st, seconds, dt = 1 / 120) {
  const total = { burn: 0, curse: 0 }
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    const out = tickStatus(st, dt)
    total.burn += out.burn
    total.curse += out.curse
  }
  return total
}

test('Brennen: Stapel laufen einzeln ab', () => {
  const st = createStatus()
  addBurn(st, 3)
  run(st, 2)
  addBurn(st, 3, 2)
  assert.equal(burnStacks(st), 3)
  assert.equal(burnDps(st), 9)
  run(st, STATUS.burn.duration - 2 + 0.01) // der erste Stapel ist abgelaufen
  assert.equal(burnStacks(st), 2)
  run(st, 2.1)
  assert.equal(burnStacks(st), 0)
})

test('Brennen: Gesamtschaden = dps × Dauer, Obergrenze der Stapel', () => {
  const st = createStatus()
  addBurn(st, 4)
  const { burn } = run(st, STATUS.burn.duration + 0.5)
  assert.ok(Math.abs(burn - 4 * STATUS.burn.duration) < 0.1, `Schaden ${burn}`)
  addBurn(st, 1, STATUS.burn.max + 10)
  assert.equal(burnStacks(st), STATUS.burn.max)
})

test('Einfrieren: normale Gegner 1,5 s, Bosse kurz und danach immun', () => {
  const st = createStatus()
  assert.equal(applyFreeze(st, STATUS.freeze.duration), true)
  assert.equal(applyFreeze(st, STATUS.freeze.duration), false, 'schon gefroren')
  run(st, 1.4)
  assert.ok(isFrozen(st))
  run(st, 0.2)
  assert.ok(!isFrozen(st))

  const boss = createStatus()
  assert.equal(applyFreeze(boss, STATUS.freeze.duration, true), true)
  assert.ok(Math.abs(boss.frozen - STATUS.freeze.boss) < 1e-9)
  run(boss, STATUS.freeze.boss + 0.05)
  assert.ok(!isFrozen(boss))
  assert.equal(applyFreeze(boss, STATUS.freeze.duration, true), false, 'Boss kurz immun')
  run(boss, STATUS.freeze.bossImmune)
  assert.equal(applyFreeze(boss, STATUS.freeze.duration, true), true)
})

test('Fluch: Schadensstoß nach der Verzögerung, nicht doppelt', () => {
  const st = createStatus()
  assert.equal(applyCurse(st, 50), true)
  assert.equal(applyCurse(st, 999), false)
  assert.ok(isCursed(st))
  let out = run(st, STATUS.curse.delay - 0.05)
  assert.equal(out.curse, 0)
  out = run(st, 0.1)
  assert.equal(out.curse, 50)
  assert.ok(!isCursed(st))
})

test('Tod räumt alle Effekte ab', () => {
  const st = createStatus()
  addBurn(st, 3, 4)
  applyFreeze(st, 1)
  applyCurse(st, 10)
  clearStatus(st)
  assert.equal(burnStacks(st), 0)
  assert.ok(!isFrozen(st) && !isCursed(st))
})
