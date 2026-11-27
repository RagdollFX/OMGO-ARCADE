import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMatch } from '../../src/components/arcade/games/omgo-warfare/shared/match.js'
import { TICK_RATE, WEAPONS } from '../../src/components/arcade/games/omgo-warfare/shared/config.js'
import { BTN } from '../../src/components/arcade/games/omgo-warfare/shared/movement.js'

function simulate(match, seconds) {
  const events = []
  for (let i = 0; i < seconds * TICK_RATE && match.phase !== 'ended'; i++) {
    match.step()
    events.push(...match.drainEvents())
  }
  return events
}

test('Bot-Match: Bots finden sich, kämpfen und erzielen Kills; Match endet am Kill-Limit', () => {
  const match = createMatch({ map: 'foundry', seed: 1234, duration: 240, killLimit: 10, countdown: 0 })
  for (let i = 0; i < 6; i++) match.addPlayer({ name: `Bot${i}`, isBot: true, difficulty: 'hard' })
  const t0 = performance.now()
  const events = simulate(match, 240)
  const ms = performance.now() - t0
  const kills = events.filter((e) => e.t === 'kill')
  const shots = events.filter((e) => e.t === 'shot')
  assert.ok(shots.length > 50, `Schüsse: ${shots.length}`)
  assert.ok(kills.length >= 10, `Kills: ${kills.length}`)
  assert.equal(match.phase, 'ended')
  assert.equal(match.endReason, 'killLimit')
  const r = match.results()
  assert.equal(r[0].score, 10)
  assert.equal(r[0].place, 1)
  // Niemand hat die Map verlassen
  for (const p of match.players.values()) {
    assert.ok(p.s.x > 0.5 && p.s.x < 47.5 && p.s.z > 0.5 && p.s.z < 47.5 && p.s.y > 0, `${p.name} außerhalb: ${p.s.x},${p.s.y},${p.s.z}`)
  }
  const ticks = match.tick
  console.log(`  ${ticks} Ticks in ${ms.toFixed(0)} ms (${((ms / ticks) * 1000).toFixed(0)} µs/Tick), ${kills.length} Kills`)
  assert.ok(ms / ticks < 4, 'Simulation schnell genug für den Server (< 4 ms pro Tick bei 6 Bots)')
})

test('Schwierigkeitsgrade unterscheiden sich: Insane-Bots schlagen Easy-Bots deutlich', () => {
  let insane = 0
  let easy = 0
  for (const seed of [7, 99]) {
    const match = createMatch({ map: 'foundry', seed, duration: 150, killLimit: 999, countdown: 0 })
    for (let i = 0; i < 3; i++) match.addPlayer({ name: `I${i}`, isBot: true, difficulty: 'insane' })
    for (let i = 0; i < 3; i++) match.addPlayer({ name: `E${i}`, isBot: true, difficulty: 'easy' })
    simulate(match, 150)
    for (const p of match.players.values()) {
      if (p.difficulty === 'insane') insane += p.stats.kills
      else easy += p.stats.kills
    }
  }
  console.log(`  Kills insane ${insane} : easy ${easy}`)
  assert.ok(insane > easy * 1.5, `insane ${insane} vs easy ${easy}`)
})

test('Menschliche Eingaben: Schaden, Headshot-Multiplikator, Kill, Respawn und Statistik', () => {
  const match = createMatch({ map: 'foundry', seed: 5, countdown: 0, killLimit: 50 })
  const a = match.addPlayer({ name: 'A' })
  const b = match.addPlayer({ name: 'B' })
  // B steht 10 m vor A auf freier Fläche, A schaut genau auf Bs Kopf
  Object.assign(a.s, { x: 24, y: 0.5, z: 4, yaw: Math.PI, pitch: 0, grounded: 1 })
  Object.assign(b.s, { x: 24, y: 0.5, z: 14 - 2, grounded: 1 })
  a.protect = b.protect = 0
  const eyeY = a.s.y + a.s.eye
  const headY = b.s.y + 1.75 - 0.2
  const pitch = Math.atan2(headY - eyeY, b.s.z - a.s.z)
  let seq = 1
  const cmd = (buttons, weapon = 0) => ({ seq: seq++, viewTick: match.tick, fwd: 0, right: 0, yaw: Math.PI, pitch, buttons, weapon })
  // Sniper wählen (Slot 3), Wechselzeit abwarten, zielen, schießen
  match.queueInput(a.id, cmd(0, 3))
  match.step()
  for (let i = 0; i < 40; i++) {
    match.queueInput(a.id, cmd(BTN.AIM))
    match.queueInput(b.id, { seq: i + 1, yaw: 0, pitch: 0, buttons: 0 })
    match.step()
  }
  match.drainEvents()
  match.queueInput(a.id, cmd(BTN.AIM | BTN.FIRE))
  match.step()
  const ev = match.drainEvents()
  const hit = ev.find((e) => e.t === 'hit')
  assert.ok(hit, 'Treffer erwartet')
  assert.equal(hit.h, 1, 'Headshot')
  assert.equal(hit.d, WEAPONS.sniper.damage * WEAPONS.sniper.headMult)
  assert.ok(ev.find((e) => e.t === 'kill' && e.k === a.id && e.v === b.id))
  assert.equal(b.alive, false)
  assert.equal(a.stats.kills, 1)
  assert.equal(a.stats.headshotKills, 1)
  assert.equal(a.stats.hits, 1)
  // Respawn nach der Verzögerung
  for (let i = 0; i < TICK_RATE * 3.2; i++) match.step()
  assert.equal(b.alive, true)
  assert.equal(b.hp, 100)
})

test('Eingaben werden validiert: kaputte Werte und Eingabe-Fluten haben keine Wirkung', () => {
  const match = createMatch({ seed: 3, countdown: 0 })
  const a = match.addPlayer({ name: 'A' })
  const start = { x: a.s.x, z: a.s.z }
  for (let i = 1; i <= 100; i++) match.queueInput(a.id, { seq: i, fwd: 1e9, right: NaN, yaw: Infinity, pitch: 99, buttons: 0xffff, weapon: 42 })
  assert.ok(a.queue.length <= 8, 'Warteschlange begrenzt')
  for (let i = 0; i < 10; i++) match.step()
  const moved = Math.hypot(a.s.x - start.x, a.s.z - start.z)
  // max. 2 Eingaben pro Tick → höchstens 20 Ticks Bewegung
  assert.ok(moved < 20 * (1 / 60) * 8, `Strecke ${moved}`)
  assert.ok(Math.abs(a.s.pitch) <= Math.PI / 2)
  assert.ok(a.s.weapon >= 0 && a.s.weapon < 5)
})

test('Bot-Match auf Outpost: Bots navigieren die große Map und kämpfen', () => {
  const match = createMatch({ map: 'outpost', seed: 42, duration: 180, killLimit: 999, countdown: 0 })
  for (let i = 0; i < 8; i++) match.addPlayer({ name: `Bot${i}`, isBot: true, difficulty: 'hard' })
  const events = simulate(match, 180)
  const kills = events.filter((e) => e.t === 'kill').length
  assert.ok(kills >= 10, `Kills: ${kills}`)
  for (const p of match.players.values()) {
    assert.ok(p.s.x > 0.5 && p.s.x < 71.5 && p.s.z > 0.5 && p.s.z < 71.5 && p.s.y > 0, `${p.name} außerhalb`)
  }
})
