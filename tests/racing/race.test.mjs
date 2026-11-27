// OMGO RACING: Strecken, Physik, Rennregeln, Items und Bots (ohne Browser).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getTrack, TRACK_ORDER } from '../../src/components/arcade/games/omgo-racing/shared/tracks/index.js'
import { createRace } from '../../src/components/arcade/games/omgo-racing/shared/race.js'
import { BTN, createKartPhysics, stepKart, driftTier } from '../../src/components/arcade/games/omgo-racing/shared/physics.js'
import { ITEMS, rollItem, itemWeights } from '../../src/components/arcade/games/omgo-racing/shared/items.js'
import { DRIFT, KART } from '../../src/components/arcade/games/omgo-racing/shared/config.js'
import { createRng } from '../../src/components/arcade/games/omgo-racing/shared/math.js'

function runRace(opts, maxSeconds = 240) {
  const race = createRace(opts)
  const events = []
  while (race.phase !== 'done' && race.tick < 60 * maxSeconds) {
    race.step()
    events.push(...race.drainEvents())
  }
  return { race, events }
}

test('Strecken: geschlossen, Checkpoints, Startplätze auf der Fahrbahn', () => {
  for (const id of TRACK_ORDER) {
    const t = getTrack(id)
    assert.ok(t.L > 600, `${id} zu kurz`)
    assert.ok(t.checkpoints.length >= 6)
    assert.ok(t.boxes.length >= 10)
    for (let i = 0; i < 8; i++) {
      const g = t.gridSlot(i)
      const q = t.query(g.x, g.y + 0.5, g.z)
      assert.equal(q.path.kind, 'main')
      assert.ok(q.onRoad, `${id}: Startplatz ${i} nicht auf der Fahrbahn`)
    }
  }
})

test('Bots fahren auf allen Strecken alle Runden zu Ende (inkl. Items)', () => {
  for (const id of TRACK_ORDER) {
    const racers = Array.from({ length: 8 }, (_, i) => ({ name: `B${i}`, isBot: true, difficulty: ['easy', 'normal', 'hard', 'insane'][i % 4] }))
    const { race } = runRace({ track: id, laps: 2, items: 'normal', seed: 11, racers })
    assert.equal(race.endReason, 'finished', `${id}: ${race.endReason}`)
    for (const k of race.karts) assert.ok(k.finished, `${id}: ${k.name} nicht im Ziel`)
    const best = Math.min(...race.karts.map((k) => k.bestLap))
    assert.ok(best > 25 && best < 70, `${id}: unplausible Bestzeit ${best}`)
  }
})

test('Rückwärts über die Ziellinie bringt keine Runde', () => {
  const race = createRace({ track: 'valley', laps: 3, items: 'off', seed: 1, racers: [{ name: 'P' }], intro: 0 })
  const k = race.karts[0]
  // Countdown abwarten
  while (race.phase !== 'race') race.step()
  // Vorwärts über die Linie → Runde 1
  for (let i = 0; i < 60 * 3; i++) {
    race.setInput(k.id, BTN.throttle, 0)
    race.step()
  }
  assert.equal(k.lap, 1)
  // Kart umdrehen und rückwärts über die Linie, dann wieder vorwärts
  k.p.yaw += Math.PI
  k.p.v = 0
  for (let i = 0; i < 60 * 4; i++) {
    race.setInput(k.id, BTN.throttle, 0)
    race.step()
  }
  assert.equal(k.lap, 0, 'rückwärts über die Linie muss die Runde zurücknehmen')
  k.p.yaw += Math.PI
  k.p.v = 0
  for (let i = 0; i < 60 * 5; i++) {
    race.setInput(k.id, BTN.throttle, 0)
    race.step()
  }
  assert.equal(k.lap, 1, 'erneutes Überqueren zählt nur die eine Runde')
  assert.equal(k.lapTimes.length, 0, 'keine erschlichene Rundenzeit')
})

// Unendliche ebene Asphaltfläche für Fahrverhaltens-Tests (keine Wände)
const FLAT = {
  pads: [],
  ramps: [],
  query: (x, y, z, q = {}) => Object.assign(q, { ground: true, groundY: 0, surface: 'asphalt', outside: false, onRoad: true, path: { kind: 'x' }, s: 0, lateral: 0 }),
  resetPoint: () => ({ x: 0, y: 0, z: 0, yaw: 0, s: 0 }),
}
const drive = (k, n, btn, steer) => {
  let maxSlip = 0
  for (let i = 0; i < n; i++) {
    stepKart(k, btn, steer, FLAT)
    maxSlip = Math.max(maxSlip, Math.abs(k.slip))
  }
  return maxSlip
}
const moving = (v) => Object.assign(createKartPhysics({ x: 0, y: 0, z: 0, yaw: 0, s: 0 }), { v })

test('Drift-Charge nur durch echtes Driften (nicht im Stand)', () => {
  const k = createKartPhysics({ x: 0, y: 0, z: 0, yaw: 0, s: 0 })
  drive(k, 300, BTN.drift, 1)
  assert.equal(k.drift, 0)
  assert.equal(k.charge, 0)
})

// Handbremsen-Drift wie ein Fahrer: einlenken, Handbremse kurz antippen
const startDrift = (k) => {
  drive(k, 15, BTN.throttle, 1)
  drive(k, 12, BTN.throttle | BTN.drift, 1)
}

test('Fahrzeug-Rig: Handbremse beim Einlenken → das Heck bricht aus, Gas + Einlenken hält den Drift', () => {
  for (const v of [25, 40]) {
    const k = moving(v)
    startDrift(k)
    drive(k, 60, BTN.throttle, 1)
    assert.equal(k.drift, 1, 'Drift nach rechts')
    assert.ok(k.slip > 0.35, `Driftwinkel (${k.slip.toFixed(2)})`)
    const maxSlip = drive(k, 90, BTN.throttle, 1)
    assert.equal(k.drift, 1, 'mit Gas und Einlenken bleibt der Drift bestehen')
    assert.ok(maxSlip < 1.0, `kein Dreher (${maxSlip.toFixed(2)})`)
    assert.ok(k.v > v * 0.8, `Tempo bleibt erhalten (${k.v.toFixed(1)})`)
    assert.ok(driftTier(k.charge) >= 1)
  }
})

test('Fahrzeug-Rig: Abfangen ist leicht – Gas lösen und Lenkung loslassen → Reifen greifen, Mini-Turbo', () => {
  const a = moving(25)
  startDrift(a)
  drive(a, 60, BTN.throttle, 1)
  const over = drive(a, 50, 0, 0)
  assert.equal(a.drift, 0)
  assert.ok(Math.abs(a.slip) < 0.1, `gerade (${a.slip.toFixed(2)})`)
  assert.ok(over < 0.95, `kein Weiterdrehen beim Abfangen (${over.toFixed(2)})`)
  assert.ok(a.boostT > 0, 'Mini-Turbo beim Abfangen')
  // nur Lenkung loslassen (Gas bleibt): der Nachlauf stellt die Räder in Fahrtrichtung, das Auto fängt sich
  const b = moving(25)
  startDrift(b)
  drive(b, 60, BTN.throttle, 1)
  drive(b, 70, BTN.throttle, 0)
  assert.equal(b.drift, 0)
  assert.ok(Math.abs(b.slip) < 0.1)
})

test('Fahrzeug-Rig: Grip-Fahrt stabil – Vollgas+Volllenkung, Gas weg in der Kurve, Bremsen, Handbremse geradeaus', () => {
  for (const v of [15, 30, 45, 60]) {
    const k = moving(v)
    assert.ok(drive(k, 240, BTN.throttle, 1) < 0.15, `Volllenkung ab ${v}`)
    assert.equal(k.drift, 0)
  }
  const lift = moving(45)
  drive(lift, 120, BTN.throttle, 1)
  assert.ok(drive(lift, 90, 0, 1) < 0.15, 'Gas weg in der Kurve')
  assert.equal(lift.drift, 0)
  const sl = moving(45)
  assert.ok(Math.max(...Array.from({ length: 8 }, (_, i) => drive(sl, 40, BTN.throttle, i % 2 ? 1 : -1))) < 0.6, 'Slalom ohne Dreher')
  const br = moving(45)
  drive(br, 20, BTN.throttle, 1)
  assert.ok(drive(br, 50, BTN.brake, 1) < 0.2, 'Bremsen in der Kurve')
  const hb = moving(25)
  drive(hb, 40, BTN.drift, 0)
  assert.equal(hb.drift, 0, 'Handbremse geradeaus bremst nur')
  assert.ok(Math.abs(hb.slip) < 0.05)
  assert.ok(hb.v < 20)
})

test('Fahrzeug-Rig (cannon-es RaycastVehicle): Federung, Nicken beim Bremsen, Wanken in der Kurve', () => {
  const k = moving(0)
  drive(k, 60, 0, 0)
  assert.ok(Math.abs(k.pitch) < 0.02 && Math.abs(k.roll) < 0.02, 'steht gerade')
  assert.ok(k.rigY > 0.4 && k.rigY < 1, 'Fahrhöhe')
  assert.ok(Math.abs(k.v) < 0.05, 'steht still')
  const b = moving(40)
  let dive = 0
  for (let i = 0; i < 30; i++) {
    stepKart(b, BTN.brake, 0, FLAT)
    dive = Math.max(dive, b.pitch)
  }
  assert.ok(dive > 0.005, `Nase taucht beim Bremsen ein (${dive.toFixed(3)})`)
  assert.ok(b.v < 35)
  const c = moving(30)
  drive(c, 90, BTN.throttle, 1)
  assert.ok(Math.abs(c.roll) > 0.01, 'Karosserie wankt in der Kurve')
})

test('Fester Physik-Schritt: identische Eingaben → identisches Ergebnis', () => {
  const t = getTrack('valley')
  const a = createKartPhysics(t.gridSlot(2))
  const b = createKartPhysics(t.gridSlot(2))
  const rng = createRng(4)
  for (let i = 0; i < 600; i++) {
    const btn = rng() < 0.9 ? BTN.throttle : BTN.brake
    const steer = Math.sin(i / 40) * 0.15
    stepKart(a, btn, steer, t)
    stepKart(b, btn, steer, t)
  }
  assert.equal(a.x, b.x)
  assert.equal(a.z, b.z)
  assert.ok(Math.hypot(a.x - t.gridSlot(2).x, a.z - t.gridSlot(2).z) > 50)
  assert.ok(a.v <= KART.maxSpeed * 1.8)
})

test('Items: Aufhol-Items nur hinten, Ziehung folgt der Position', () => {
  assert.equal(itemWeights(0).mega, 0)
  assert.equal(itemWeights(0).chaos, 0)
  assert.ok(itemWeights(1).mega > 0)
  const rng = createRng(9)
  const count = (pos) => {
    const c = {}
    for (let i = 0; i < 4000; i++) {
      const id = rollItem(pos, 8, rng)
      c[id] = (c[id] ?? 0) + 1
    }
    return c
  }
  const first = count(1)
  const last = count(8)
  assert.ok(!first.mega && !first.chaos)
  assert.ok((last.turbo ?? 0) > (first.turbo ?? 0))
  assert.ok((first.mine ?? 0) + (first.oil ?? 0) > (last.mine ?? 0) + (last.oil ?? 0))
  for (const it of Object.values(ITEMS)) assert.ok(it.name && it.weights.length === 3)
})

test('Treffer: Schild blockt, Unverwundbarkeit verhindert Stunlock', () => {
  const race = createRace({ track: 'valley', laps: 1, items: 'off', seed: 2, racers: [{ name: 'A' }, { name: 'B' }], intro: 0 })
  const [a, b] = race.karts
  while (race.phase !== 'race') race.step()
  b.p.shieldT = 5
  assert.equal(race.hit(b, 'medium', a.id), false)
  assert.equal(b.p.shieldT, 0)
  assert.equal(race.hit(b, 'medium', a.id), false, 'kurze Schonzeit nach Schildtreffer')
  for (let i = 0; i < 40; i++) race.step()
  assert.ok(race.hit(b, 'medium', a.id))
  assert.equal(race.hit(b, 'heavy', a.id), false, 'kein zweiter Treffer während Unverwundbarkeit')
})

test('Zeitfahren: keine Gegner-Items, drei Turbos', () => {
  const race = createRace({ track: 'valley', laps: 1, mode: 'timetrial', seed: 1, racers: [{ name: 'P' }] })
  assert.ok(race.boxes.every((b) => !b.active))
  assert.equal(race.karts[0].item, 'turbo')
  assert.equal(race.karts[0].itemCount, 3)
})

test('Drift-Wertung: Punkte aus Winkel × Tempo, Multiplikator, Übergang, Wandkontakt kostet die Combo', async () => {
  const { createDriftScore, angleFactor } = await import('../../src/components/arcade/games/omgo-racing/client/driftScore.js')
  assert.equal(angleFactor(5), 0)
  assert.ok(angleFactor(45) > angleFactor(20))
  assert.ok(angleFactor(95) < angleFactor(50))
  const p = { slip: 0.7, v: 30, grounded: 1, fallT: 0, spinT: 0, wallT: 0 }
  const s = createDriftScore()
  for (let i = 0; i < 200; i++) s.update(p, 1 / 60) // gut 3 s Drift
  assert.ok(s.state.active && s.state.mult >= 2, 'Multiplikator wächst mit der Driftzeit')
  p.slip = -0.7
  const before = s.state.mult
  s.update(p, 1 / 60)
  assert.ok(s.state.mult > before, 'Richtungswechsel erhöht den Multiplikator')
  p.slip = 0
  for (let i = 0; i < 90; i++) s.update(p, 1 / 60)
  assert.equal(s.state.active, false)
  assert.ok(s.state.total > 1000 && s.state.last.points === s.state.total && !s.state.last.failed)
  // Wand während der Combo: verloren
  const total = s.state.total
  p.slip = 0.7
  for (let i = 0; i < 60; i++) s.update(p, 1 / 60)
  p.wallT = 0.3
  s.update(p, 1 / 60)
  assert.ok(s.state.last.failed)
  assert.equal(s.state.total, total)
})

test('Auto gegen Auto: Kapsel-Hitbox passt zur Autoform (nebeneinander kein Stoß mit Luft dazwischen)', () => {
  // Zwei Autos auf die Startlinie stellen, Rennen läuft (Kollision aktiv), keine Eingaben
  function place(offSide, offFwd) {
    const race = createRace({ track: 'valley', laps: 1, items: 'off', racers: [{ name: 'A' }, { name: 'B' }], seed: 1 })
    while (race.phase !== 'race') race.step()
    const [a, b] = race.karts
    const g = race.track.gridSlot(0)
    const fx = Math.sin(g.yaw)
    const fz = Math.cos(g.yaw)
    for (const [k, side, fwd] of [[a, 0, 0], [b, offSide, offFwd]]) {
      Object.assign(k.p, { x: g.x + fz * side + fx * fwd, y: g.y, z: g.z - fx * side + fz * fwd, yaw: g.yaw, v: 0, ex: 0, ez: 0 })
    }
    race.step()
    const dx = b.p.x - a.p.x
    const dz = b.p.z - a.p.z
    return { side: Math.abs(dx * fz - dz * fx), fwd: Math.abs(dx * fx + dz * fz) }
  }
  const W = KART.width
  const L = KART.length
  // Nebeneinander mit 40 cm Luft: früher (Kreis, 4,4 m) ein Stoß, jetzt nicht
  assert.ok(Math.abs(place(W + 0.4, 0).side - (W + 0.4)) < 0.15, 'kein Stoß mit Luft dazwischen')
  // Nebeneinander überlappend: auseinandergeschoben bis etwa Autobreite
  assert.ok(place(W - 0.6, 0).side > W - 0.6 + 0.3, 'überlappende Autos werden getrennt')
  // Hintereinander: Kontakt erst bei Autolänge
  assert.ok(Math.abs(place(0, L + 0.3).fwd - (L + 0.3)) < 0.15, 'hintereinander mit Abstand kein Stoß')
  assert.ok(place(0, L - 0.8).fwd > L - 0.8 + 0.3, 'Auffahren wird erkannt')
})
