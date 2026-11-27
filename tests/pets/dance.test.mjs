// Tests für OMGO PETS: Tanzen zur Arcade-Musik (behavior/brain.js, Zustand "dance").
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createBrain } from '../../src/components/arcade/games/omgo-pets/behavior/brain.js'

const STYLES = ['sway', 'bob', 'groove', 'rave', 'headbang', 'hyper']
const bounds = { minX: 0.75, maxX: 12, minZ: 0, maxZ: 0 }

function makeBrain({ energy = 80, sleeping = false, dance = true } = {}) {
  const music = { playing: false, measured: false, ready: false, bpm: 0, conf: 0, beat: 0, energy: 0, intensity: 0, style: 'sway', drops: 0 }
  const avatar = {
    pose: {},
    object: new THREE.Object3D(),
    species: { speed: 0.45, personality: {} },
    length: 1,
    height: 0.4,
    effects: {},
    point: (_n, out = new THREE.Vector3()) => out.set(0, 0.2, 0),
  }
  const events = []
  const world = {
    mode: 'desktop',
    bounds: () => bounds,
    cursor: () => null,
    music: () => music,
    options: () => ({ reduced: false, interactions: true, dance }),
  }
  const pet = {
    needs: () => ({ hunger: 80, happiness: 80, energy, bond: 0, sleeping }),
    setSleeping(s) {
      sleeping = s
    },
    interact() {},
    spendEnergy() {},
  }
  const brain = createBrain({ avatar, world, pet, onEvent: (type) => events.push(type) })
  brain.setPosition(6, 0)
  return { brain, music, pose: avatar.pose, obj: avatar.object, events }
}

/** Musik mit festem Tempo abspielen (Beat-Uhr läuft wie in der echten Analyse mit). */
function play(ctx, { style, bpm = 120, energy = 0.8, intensity = 0.8, seconds = 10, onFrame } = {}) {
  const m = ctx.music
  Object.assign(m, { playing: true, measured: true, ready: true, bpm, conf: 0.5, energy, intensity, style })
  const dt = 1 / 60
  for (let i = 0; i < seconds * 60; i++) {
    m.beat += (dt * bpm) / 60
    ctx.brain.update(dt)
    onFrame?.(i)
  }
}

test('Läuft Musik, fängt das Tier an zu tanzen – und hört auf, wenn sie stoppt', () => {
  const ctx = makeBrain()
  for (let i = 0; i < 60; i++) ctx.brain.update(1 / 60)
  assert.notEqual(ctx.brain.state, 'dance')
  play(ctx, { style: 'groove', seconds: 2 })
  assert.equal(ctx.brain.state, 'dance')
  assert.equal(ctx.pose.dance, 1)
  ctx.music.playing = false
  ctx.brain.update(1 / 60)
  assert.notEqual(ctx.brain.state, 'dance')
  assert.equal(ctx.pose.dance, 0)
})

test('Tanzen lässt sich in den Einstellungen abschalten', () => {
  const ctx = makeBrain({ dance: false })
  play(ctx, { style: 'rave', seconds: 5 })
  assert.notEqual(ctx.brain.state, 'dance')
})

for (const style of STYLES) {
  test(`Stil "${style}": Bewegungen bleiben endlich, im Bild und folgen dem Takt`, () => {
    const ctx = makeBrain()
    const nods = []
    play(ctx, {
      style,
      seconds: 40,
      onFrame: () => {
        for (const k of ['dBob', 'dSway', 'dNod', 'dTilt', 'dTwist', 'dStep', 'dPaw', 'jump']) {
          if (ctx.pose[k] !== undefined) assert.ok(Number.isFinite(ctx.pose[k]), `${k} ist ${ctx.pose[k]}`)
        }
        assert.ok(Number.isFinite(ctx.obj.rotation.y))
        assert.ok(ctx.obj.position.x >= bounds.minX && ctx.obj.position.x <= bounds.maxX, 'im sichtbaren Bereich')
        if (ctx.brain.state === 'dance') nods.push(ctx.pose.dNod + ctx.pose.dSway + ctx.pose.dBob)
      },
    })
    // Es bewegt sich tatsächlich etwas
    const range = Math.max(...nods) - Math.min(...nods)
    assert.ok(range > 0.2, `Bewegungsumfang ${range.toFixed(2)}`)
  })
}

test('Ruhige Musik: sanftes Wiegen ohne Sprünge, wilde Musik: Sprünge', () => {
  const calm = makeBrain()
  let calmJump = 0
  play(calm, { style: 'sway', energy: 0.2, intensity: 0.2, bpm: 70, seconds: 20, onFrame: () => (calmJump = Math.max(calmJump, calm.pose.jump ?? 0)) })
  assert.equal(calmJump, 0, 'beim Wiegen wird nicht gesprungen')

  const wild = makeBrain()
  let wildJump = 0
  play(wild, { style: 'rave', energy: 0.95, intensity: 0.95, bpm: 128, seconds: 20, onFrame: () => (wildJump = Math.max(wildJump, wild.pose.jump ?? 0)) })
  assert.ok(wildJump > 0.03, `Sprunghöhe ${wildJump.toFixed(3)}`)
})

test('Ein Drop löst Noten und eine Pirouette aus', () => {
  const ctx = makeBrain()
  play(ctx, { style: 'rave', seconds: 3 })
  ctx.music.drops++
  const yaw0 = ctx.obj.rotation.y
  let maxTurn = 0
  play(ctx, { style: 'rave', seconds: 1.2, onFrame: () => (maxTurn = Math.max(maxTurn, Math.abs(ctx.obj.rotation.y - yaw0))) })
  assert.ok(ctx.events.includes('dancefx'))
  assert.ok(maxTurn > Math.PI, 'dreht sich einmal um sich selbst')
})

test('Laute Musik weckt ein schlafendes Tier, leise nicht', () => {
  const quiet = makeBrain({ sleeping: true })
  play(quiet, { style: 'sway', intensity: 0.3, seconds: 8 })
  assert.equal(quiet.brain.state, 'sleep')

  const loud = makeBrain({ sleeping: true })
  play(loud, { style: 'rave', intensity: 0.95, seconds: 12 })
  assert.equal(loud.brain.state, 'dance')
})
