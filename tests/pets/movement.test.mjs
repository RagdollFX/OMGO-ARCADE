// Tests für OMGO PETS: Bewegung im Pet Hub – das Tier läuft nicht durch Möbel, hüpft ins Körbchen und wieder heraus.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createBrain } from '../../src/components/arcade/games/omgo-pets/behavior/brain.js'
import { buildRoom, floorAt, ROOM } from '../../src/components/arcade/games/omgo-pets/client/room.js'

const room = buildRoom()
const bounds = { minX: -ROOM.halfX + 0.5, maxX: ROOM.halfX - 0.5, minZ: -ROOM.halfZ + 0.5, maxZ: ROOM.halfZ - 0.4 }

function makeBrain(x, z, energy = 80) {
  const avatar = {
    pose: {},
    object: new THREE.Object3D(),
    species: { speed: 0.45, personality: {} },
    length: 0.9,
    height: 0.35,
    effects: {},
    point: (_n, out = new THREE.Vector3()) => out.set(0, 0.2, 0),
  }
  const world = {
    mode: 'hub',
    bounds: () => bounds,
    spots: { bed: ROOM.bed, bowl: ROOM.bowl },
    cursor: () => null,
    options: () => ({ reduced: false, interactions: true }),
    colliders: room.colliders,
    groundAt: (px, pz) => floorAt(room.colliders, px, pz),
  }
  const pet = { needs: () => ({ hunger: 80, happiness: 80, energy, bond: 0, sleeping: false }), setSleeping() {}, interact() {}, spendEnergy() {} }
  const brain = createBrain({ avatar, world, pet })
  brain.setPosition(x, z)
  return { brain, obj: avatar.object }
}

const inside = (o, x, z, k = 1) => Math.hypot((x - o.x) / (o.rx * k), (z - o.z) / (o.rz * k)) < 1

test('Tier läuft nie durch feste Möbel (Napf, Klötze, Pflanze, Lampe)', () => {
  const solids = room.colliders.filter((o) => o.kind === 'solid')
  for (let run = 0; run < 30; run++) {
    const { brain, obj } = makeBrain(0, 0.3)
    let worst = Infinity
    for (let i = 0; i < 60 * 40; i++) {
      brain.update(1 / 60)
      for (const o of solids) if (inside(o, obj.position.x, obj.position.z)) worst = Math.min(worst, i)
      // Bett: auf dem Rand selbst (außerhalb eines Sprungs) darf das Tier nicht stehen
    }
    assert.equal(worst, Infinity, `Lauf ${run}: Tier stand in einem Möbelstück`)
  }
})

test('Futter im Napf: Tier frisst vom Rand aus, ohne in den Napf zu laufen', () => {
  const bowl = room.colliders.find((o) => o.id === 'bowl')
  const { brain, obj } = makeBrain(0, 0.75)
  brain.feed({ food: { x: bowl.x, z: bowl.z, y: 0.03 }, onProgress() {}, onEaten() {} })
  let sniffed = false
  for (let i = 0; i < 60 * 10 && !sniffed; i++) {
    brain.update(1 / 60)
    assert.ok(!inside(bowl, obj.position.x, obj.position.z), 'Tier steht im Napf')
    sniffed = brain.state === 'eat' && brain.phase !== 'approach'
  }
  assert.ok(sniffed, 'Tier hat nicht zu fressen begonnen')
  assert.ok(Math.hypot(obj.position.x - bowl.x, obj.position.z - bowl.z) < bowl.rx + 0.5, 'Tier frisst zu weit weg')
})

test('Körbchen: hinein und hinaus nur per Sprung, innen liegt das Tier auf dem Kissen', () => {
  const bed = room.colliders.find((o) => o.id === 'bed')
  const random = Math.random
  Math.random = () => 0.999 // gewichtete Wahl landet auf 'spot' (zum Körbchen gehen)
  const { brain, obj } = makeBrain(-1, 1, 10)
  let inBed = false
  let onRimGround = 0
  for (let i = 0; i < 60 * 60 && !inBed; i++) {
    brain.update(1 / 60)
    const p = obj.position
    const onRim = inside(bed, p.x, p.z) && !inside(bed, p.x, p.z, bed.inner)
    if (onRim && p.y === 0 && brain.state !== 'sleep') onRimGround++
    inBed = inside(bed, p.x, p.z, bed.inner) && brain.state === 'sleep'
  }
  Math.random = random
  assert.ok(inBed, 'Tier ist nicht ins Körbchen gegangen')
  assert.equal(onRimGround, 0, 'Tier ist durch den Rand gelaufen')
  assert.ok(Math.abs(obj.position.y - bed.floor) < 1e-6, 'Tier liegt nicht auf dem Kissen')
})
