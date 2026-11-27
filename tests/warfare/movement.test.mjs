// Tests für Map, Kollision und Movement von OMGO WARFARE.  Ausführen: npm run test:warfare
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap } from '../../src/components/arcade/games/omgo-warfare/shared/maps/index.js'
import {
  createBody, stepMovement, BTN, horizontalSpeed,
} from '../../src/components/arcade/games/omgo-warfare/shared/movement.js'
import { TICK, MOVEMENT } from '../../src/components/arcade/games/omgo-warfare/shared/config.js'
import { createWorld } from '../../src/components/arcade/games/omgo-warfare/shared/world.js'

// Flache, leere Testwelt (200 × 200 m) für reine Physiktests
const flat = createWorld(400, 8, 400)
for (let z = 0; z < 400; z++) for (let x = 0; x < 400; x++) flat.set(x, 0, z, 1)

function onFlat(yaw = 0) {
  const b = createBody(100, 0.5, 100, yaw)
  b.grounded = 1
  return b
}

function runOn(world, b, ticks, cmd) {
  const events = []
  for (let i = 0; i < ticks; i++) events.push(stepMovement(world, b, { fwd: 0, right: 0, yaw: b.yaw, pitch: 0, buttons: 0, ...cmd }, 1, TICK))
  return events
}

const map = loadMap('foundry')
const w = map.world
const R = MOVEMENT.radius

function grounded(x, z, yaw = 0, maxY = 20) {
  const f = w.floorHeight(x - R, z - R, x + R, z + R, maxY, -5)
  const b = createBody(x, f.y, z, yaw)
  b.grounded = 1
  return b
}

function run(b, ticks, cmd) {
  const events = []
  for (let i = 0; i < ticks; i++) events.push(stepMovement(w, b, { fwd: 0, right: 0, yaw: b.yaw, pitch: 0, buttons: 0, ...cmd }, 1, TICK))
  return events
}

test('alle Spawnpunkte sind frei und haben Boden unter den Füßen', () => {
  assert.ok(map.spawns.length >= 10)
  for (const s of map.spawns) {
    assert.equal(w.boxBlocked(s.x - R, s.y + 0.01, s.z - R, s.x + R, s.y + MOVEMENT.standHeight, s.z + R), false, `Spawn ${s.x},${s.z} blockiert`)
    const f = w.floorHeight(s.x - R, s.z - R, s.x + R, s.z + R, s.y + 0.01, s.y - 1)
    assert.ok(Math.abs(f.y - s.y) < 0.01, `Spawn ${s.x},${s.z} schwebt (${f.y} statt ${s.y})`)
  }
})

test('Gehen, Sprinten (nur vorwärts) und Ducken haben eigene Geschwindigkeiten', () => {
  const walk = onFlat()
  runOn(flat, walk, 90, { fwd: 1 })
  assert.ok(Math.abs(horizontalSpeed(walk) - MOVEMENT.walkSpeed) < 0.2, `Gehen ${horizontalSpeed(walk)}`)
  const sprint = onFlat()
  runOn(flat, sprint, 90, { fwd: 1, buttons: BTN.SPRINT })
  assert.ok(Math.abs(horizontalSpeed(sprint) - MOVEMENT.maxGroundSpeed) < 0.2, `Sprint ${horizontalSpeed(sprint)}`)
  const side = onFlat()
  runOn(flat, side, 90, { right: 1, buttons: BTN.SPRINT })
  assert.ok(horizontalSpeed(side) < MOVEMENT.walkSpeed + 0.2, 'seitwärts kein Sprint')
  const crouch = onFlat()
  runOn(flat, crouch, 90, { fwd: 1, buttons: BTN.SLIDE })
  assert.equal(crouch.sliding, 0, 'aus dem Gehen kein Slide, nur Ducken')
  assert.ok(Math.abs(horizontalSpeed(crouch) - MOVEMENT.crouchSpeed) < 0.2, `Ducken ${horizontalSpeed(crouch)}`)
})

test('Slide aus dem Sprint ist kurz (unter 4 m)', () => {
  const b = onFlat()
  runOn(flat, b, 90, { fwd: 1, buttons: BTN.SPRINT })
  const z0 = b.z
  let ticks = 0
  while (ticks < 200) {
    runOn(flat, b, 1, { fwd: 1, buttons: BTN.SLIDE })
    ticks++
    if (!b.sliding) break
  }
  const dist = Math.abs(b.z - z0)
  assert.ok(dist > 1.5 && dist < 4, `Slide-Strecke ${dist.toFixed(2)} m in ${ticks} Ticks`)
})

test('Reibung bremst nach dem Loslassen weich ab', () => {
  const b = onFlat()
  runOn(flat, b, 90, { fwd: 1, buttons: BTN.SPRINT })
  const top = horizontalSpeed(b)
  runOn(flat, b, 3, {})
  const after = horizontalSpeed(b)
  assert.ok(after > 2 && after < top, 'Momentum verschwindet nicht abrupt')
  runOn(flat, b, 60, {})
  assert.ok(horizontalSpeed(b) < 0.01, 'steht nach einer Sekunde')
})

test('Bunny Hopping mit perfektem Timing verliert kein Tempo, Air Strafing baut Tempo auf', () => {
  const b = onFlat()
  runOn(flat, b, 60, { fwd: 1, buttons: BTN.SPRINT })
  const start = horizontalSpeed(b)
  // Neuer Sprungdruck kurz vor jeder Landung + Strafe nach rechts, Maus dreht mit (klassisches Air Strafing)
  let yaw = b.yaw
  let hops = 0
  for (let i = 0; i < 150; i++) {
    yaw -= 0.012
    const press = b.grounded || (b.vy < 0 && b.y < 0.6)
    const ev = stepMovement(flat, b, { fwd: 0, right: 1, yaw, pitch: 0, buttons: press ? BTN.JUMP : 0 }, 1, TICK)
    if (ev.jumped) hops++
  }
  assert.ok(hops >= 3, `Sprünge: ${hops}`)
  assert.ok(horizontalSpeed(b) > start + 0.5, `Tempo ${horizontalSpeed(b)} nach Strafing, vorher ${start}`)
})

test('Ohne Sprung-Timing (Landen und stehen bleiben) bremst die Bodenreibung', () => {
  const b = onFlat()
  runOn(flat, b, 60, { fwd: 1 })
  runOn(flat, b, 1, { fwd: 1, buttons: BTN.JUMP })
  runOn(flat, b, 80, {}) // keine Eingabe: landet und rutscht aus
  assert.ok(horizontalSpeed(b) < 1)
})

test('Slide gibt einen Schub, senkt die Hitbox und hat einen Cooldown', () => {
  const b = onFlat()
  runOn(flat, b, 60, { fwd: 1, buttons: BTN.SPRINT })
  const before = horizontalSpeed(b)
  const ev = runOn(flat, b, 1, { fwd: 1, buttons: BTN.SLIDE })
  assert.ok(ev[0].slideStart)
  assert.equal(b.low, 1)
  assert.equal(b.sliding, 1)
  assert.ok(horizontalSpeed(b) > before + 0.8, 'Slide-Boost')
  // erneut sliden innerhalb des Cooldowns: kein zweiter Boost
  runOn(flat, b, 2, { fwd: 1 })
  const mid = horizontalSpeed(b)
  runOn(flat, b, 1, { fwd: 1, buttons: BTN.SLIDE })
  assert.ok(horizontalSpeed(b) <= mid + 0.01, 'kein Boost im Cooldown')
})

test('Gehaltene Leertaste springt nach der Landung nicht automatisch erneut (kein Auto-Bhop)', () => {
  const b = onFlat()
  runOn(flat, b, 60, { fwd: 1 })
  const ev = runOn(flat, b, 120, { fwd: 1, buttons: BTN.JUMP })
  assert.equal(ev.filter((e) => e.jumped).length, 1)
})

test('Aus dem Slide kann man nicht springen, auch nicht mit gepuffertem Druck', () => {
  const b = onFlat()
  runOn(flat, b, 60, { fwd: 1, buttons: BTN.SPRINT })
  runOn(flat, b, 6, { fwd: 1, buttons: BTN.SLIDE })
  const ev = runOn(flat, b, 1, { fwd: 1, buttons: BTN.SLIDE | BTN.JUMP })
  assert.equal(ev[0].jumped, false)
  assert.equal(b.sliding, 1)
  assert.equal(b.grounded, 1)
  // Slide loslassen bei weiter gehaltener Leertaste: der Druck aus dem Slide verfällt
  const after = runOn(flat, b, 10, { fwd: 1, buttons: BTN.JUMP })
  assert.ok(after.every((e) => !e.jumped))
})

test('Im Slide lässt sich die Richtung nicht ändern', () => {
  const b = onFlat()
  runOn(flat, b, 60, { fwd: 1, buttons: BTN.SPRINT })
  runOn(flat, b, 1, { fwd: 1, buttons: BTN.SLIDE })
  const dir = Math.atan2(b.vz, b.vx)
  // seitlich lenken und Maus drehen
  for (let i = 0; i < 20; i++) stepMovement(flat, b, { fwd: 0, right: 1, yaw: b.yaw - 0.05, pitch: 0, buttons: BTN.SLIDE }, 1, TICK)
  assert.equal(b.sliding, 1)
  assert.ok(Math.abs(Math.atan2(b.vz, b.vx) - dir) < 1e-6, 'Richtung unverändert')
})

test('Tempo bleibt unter dem absoluten Limit', () => {
  const b = onFlat()
  b.vx = -40
  runOn(flat, b, 1, {})
  assert.ok(horizontalSpeed(b) <= MOVEMENT.maxSpeed + 1e-6)
})

test('Rampe und Treppe führen auf den Core (2 m)', () => {
  const ramp = grounded(24, 10.5, Math.PI) // schaut nach +z, Rampe x22–26 z12–18
  run(ramp, 150, { fwd: 1 })
  assert.ok(Math.abs(ramp.y - (map.ground + 2)) < 0.05, `Rampe: y=${ramp.y}`)
  const stairs = grounded(12.5, 24, -Math.PI / 2) // schaut nach +x, Treppe x14–18
  run(stairs, 120, { fwd: 1 })
  assert.ok(Math.abs(stairs.y - (map.ground + 2)) < 0.05, `Treppe: y=${stairs.y}`)
})

test('Wände stoppen, ohne durchzutunneln, auch bei hohem Tempo', () => {
  const b = grounded(3, 26, -Math.PI / 2, 1) // Korridor West, innere Wand bei x 5.5 (ohne Tür)
  b.vx = 18
  run(b, 30, { fwd: 1 })
  assert.ok(b.x < 5.5 - R + 0.01, `x=${b.x}`)
})

test('Raycast trifft Boden, Wände und Rampenflächen', () => {
  const down = w.raycast(24, 8, 6, 0, -1, 0, 20)
  assert.ok(down && Math.abs(down.y - map.ground) < 1e-6 && down.ny === 1)
  const slope = w.raycast(24, map.ground + 3, 15, 0, -1, 0, 10)
  // Rampe Nord: bei z=15 liegt die Oberfläche auf 1 m
  assert.ok(slope && Math.abs(slope.y - (map.ground + 1)) < 0.1, `Rampe y=${slope?.y}`)
  assert.ok(w.lineOfSight(24, 3, 3, 24, 3, 6))
  assert.equal(w.lineOfSight(3, 1.5, 26, 9, 1.5, 26), false, 'Korridorwand blockiert')
})
