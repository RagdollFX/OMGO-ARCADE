// Tests für den unsichtbaren Körper (Kopfbewegung der Kamera) von OMGO CRAWLER
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createBodyRig, RIG } from '../../src/components/arcade/games/omgo-crawler/bodyrig.js'

function run(speed, seconds, dt = 1 / 60, extra = {}) {
  const rig = createBodyRig()
  let minY = Infinity
  let maxY = -Infinity
  let maxX = 0
  let maxRoll = 0
  let steps = 0
  let out
  for (let t = 0; t < seconds; t += dt) {
    out = rig.update(dt, { speed, ...extra })
    if (t > 1) {
      minY = Math.min(minY, out.y)
      maxY = Math.max(maxY, out.y)
      maxX = Math.max(maxX, Math.abs(out.x))
      maxRoll = Math.max(maxRoll, Math.abs(out.roll))
      if (out.step) steps++
    }
  }
  return { bob: maxY - minY, sway: maxX, roll: maxRoll, steps: steps / (seconds - 1), out }
}

test('im Stand ruhig, beim Gehen sanft, beim Rennen kräftiger', () => {
  const idle = run(0, 3)
  const walk = run(1.6, 5)
  const jog = run(4.6, 5)
  const sprint = run(6.4, 5, 1 / 60, { sprint: 1 })
  assert.ok(idle.bob < 0.001 && idle.sway < 0.001)
  assert.ok(walk.bob > 0.01 && walk.bob < 0.06, `Gehen ${walk.bob}`)
  assert.ok(jog.bob > walk.bob, 'Rennen wippt mehr als Gehen')
  assert.ok(sprint.bob > jog.bob * 0.9)
  assert.ok(sprint.bob < 0.16, `nicht übertrieben: ${sprint.bob}`)
  assert.ok(walk.sway > jog.sway * 0.8, 'Gehen schwankt seitlich mindestens so stark wie Rennen')
  assert.ok(jog.roll < 0.06)
})

test('Schrittkadenz passt zum Tempo', () => {
  const walk = run(1.6, 6)
  const jog = run(4.6, 6)
  assert.ok(Math.abs(walk.steps - RIG.cadence(1.6)) < 0.4, `Gehen ${walk.steps}`)
  assert.ok(Math.abs(jog.steps - RIG.cadence(4.6)) < 0.4, `Rennen ${jog.steps}`)
})

test('stabil bei niedriger Bildrate und ohne Bodenkontakt keine Schritte', () => {
  const slow = run(4.6, 6, 0.05)
  assert.ok(Number.isFinite(slow.bob) && slow.bob < 0.2)
  const air = run(5, 3, 1 / 60, { grounded: false })
  assert.equal(air.steps, 0)
})

test('Beschleunigen lehnt nach vorn (Blick senkt sich), Bremsen zurück', () => {
  const rig = createBodyRig()
  let o
  for (let i = 0; i < 30; i++) o = rig.update(1 / 60, { speed: 2, accel: 8 })
  assert.ok(o.pitch < 0, 'nach vorn')
  for (let i = 0; i < 60; i++) o = rig.update(1 / 60, { speed: 2, accel: -8 })
  assert.ok(o.pitch > 0, 'zurück')
})
