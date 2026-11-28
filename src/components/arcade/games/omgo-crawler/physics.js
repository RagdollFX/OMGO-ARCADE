// OMGO CRAWLER: Ragdoll-Physik mit cannon-es.
// Tote Gegner werden aus ihrer letzten Animationspose zu Ragdolls: je Körperteil ein Quader (Größe aus den Voxeln),
// verbunden durch ConeTwist-Gelenke mit Winkelgrenzen. Wände des Levels sind statische Quader, der Boden eine Ebene.
// Abgetrennte Teile verlassen die Ragdoll (Gelenk entfernt). Ruhende Ragdolls werden eingefroren (Körper entfernt,
// Pose bleibt) und bei einem neuen Treffer wieder aufgeweckt.
import * as THREE from 'three'
import * as CANNON from 'cannon-es'
import { TILE, WALL_H } from './config.js'
import { FLOOR, isWall } from './dungeon.js'
import { bounds } from './voxels.js'

const MAX_ACTIVE = 10
// Kollisionsgruppen: Level (statisch) und Körperteile. Teile einer Ragdoll stoßen sich nicht gegenseitig ab
// (überlappende Quader an den Gelenken würden die Figur sonst auseinandersprengen).
const G_LEVEL = 1
const G_BODY = 2

// Winkelgrenzen je Gelenk (Kegel, Verdrehung)
const LIMITS = {
  chest: [0.5, 0.35],
  head: [0.7, 0.6],
  armUL: [1.5, 0.8],
  armUR: [1.5, 0.8],
  armLL: [1.4, 0.3],
  armLR: [1.4, 0.3],
  legUL: [1.1, 0.4],
  legUR: [1.1, 0.4],
  legLL: [1.3, 0.2],
  legLR: [1.3, 0.2],
}

export function createPhysics() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) })
  world.broadphase = new CANNON.SAPBroadphase(world)
  world.allowSleep = true
  world.solver.iterations = 12
  const flesh = new CANNON.Material('flesh')
  const stone = new CANNON.Material('stone')
  world.addContactMaterial(new CANNON.ContactMaterial(flesh, stone, { friction: 0.7, restitution: 0.04 }))
  world.addContactMaterial(new CANNON.ContactMaterial(flesh, flesh, { friction: 0.6, restitution: 0.02 }))
  let statics = []
  const ragdolls = []

  function setLevel(d) {
    for (const b of statics) world.removeBody(b)
    statics = []
    const ground = new CANNON.Body({ mass: 0, material: stone, shape: new CANNON.Plane(), collisionFilterGroup: G_LEVEL, collisionFilterMask: G_BODY })
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0)
    world.addBody(ground)
    statics.push(ground)
    const half = new CANNON.Vec3(TILE / 2, WALL_H / 2, TILE / 2)
    const shape = new CANNON.Box(half)
    for (let y = 0; y < d.h; y++)
      for (let x = 0; x < d.w; x++) {
        if (!isWall(d, x, y)) continue
        const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => d.grid[(y + dy) * d.w + x + dx] === FLOOR)
        if (!touches) continue
        const b = new CANNON.Body({ mass: 0, material: stone, shape, collisionFilterGroup: G_LEVEL, collisionFilterMask: G_BODY })
        b.position.set((x + 0.5) * TILE, WALL_H / 2, (y + 0.5) * TILE)
        world.addBody(b)
        statics.push(b)
      }
  }

  const tv = new THREE.Vector3()
  const tq = new THREE.Quaternion()
  const ts = new THREE.Vector3()

  /**
   * Ragdoll aus den Teilen einer Figur bauen. parts: { name: { pivot, model, scale, parentName, severed } }
   * velocity: Startgeschwindigkeit (THREE.Vector3), Rückgabe: Ragdoll-Objekt
   */
  function createRagdoll(owner, parts, velocity) {
    const rd = { owner, bodies: new Map(), constraints: [], offsets: new Map(), sleepT: 0, frozen: false }
    for (const [name, p] of Object.entries(parts)) {
      if (p.severed || !p.model) continue
      const b = bounds(p.model)
      if (!b) continue
      p.pivot.updateWorldMatrix(true, false)
      const s = p.scale
      // Mitte und halbe Kanten im Teilraum (Meter)
      const c = new THREE.Vector3(
        ((b.min[0] + b.max[0] + 1) / 2 - p.model.origin[0]) * s,
        ((b.min[1] + b.max[1] + 1) / 2 - p.model.origin[1]) * s,
        ((b.min[2] + b.max[2] + 1) / 2 - p.model.origin[2]) * s,
      )
      const he = new CANNON.Vec3(
        Math.max(0.03, ((b.max[0] - b.min[0] + 1) / 2) * s * 0.85),
        Math.max(0.03, ((b.max[1] - b.min[1] + 1) / 2) * s * 0.9),
        Math.max(0.03, ((b.max[2] - b.min[2] + 1) / 2) * s * 0.85),
      )
      const mass = Math.max(0.4, he.x * he.y * he.z * 8 * 1050)
      const body = new CANNON.Body({ mass, material: flesh, shape: new CANNON.Box(he), linearDamping: 0.22, angularDamping: 0.55, collisionFilterGroup: G_BODY, collisionFilterMask: G_LEVEL })
      body.sleepSpeedLimit = 0.18
      body.sleepTimeLimit = 0.5
      p.pivot.matrixWorld.decompose(tv, tq, ts)
      const center = c.clone().applyQuaternion(tq).add(tv)
      body.position.set(center.x, center.y, center.z)
      body.quaternion.set(tq.x, tq.y, tq.z, tq.w)
      if (velocity) body.velocity.set(velocity.x, velocity.y, velocity.z)
      world.addBody(body)
      rd.bodies.set(name, body)
      rd.offsets.set(name, c)
    }
    // Gelenke
    for (const [name, p] of Object.entries(parts)) {
      const body = rd.bodies.get(name)
      const parent = p.parentName && rd.bodies.get(p.parentName)
      if (!body || !parent) continue
      p.pivot.getWorldPosition(tv)
      const joint = new CANNON.Vec3(tv.x, tv.y, tv.z)
      const pivotA = parent.pointToLocalFrame(joint)
      const pivotB = body.pointToLocalFrame(joint)
      // Achse: von der Gelenkstelle zum Teilmittelpunkt (Längsachse der Gliedmaße)
      const axisW = new CANNON.Vec3(body.position.x - joint.x, body.position.y - joint.y, body.position.z - joint.z)
      if (axisW.length() < 1e-4) axisW.set(0, 1, 0)
      axisW.normalize()
      const axisA = parent.vectorToLocalFrame(axisW)
      const axisB = body.vectorToLocalFrame(axisW)
      const [angle, twist] = LIMITS[name] ?? [0.8, 0.4]
      const ct = new CANNON.ConeTwistConstraint(parent, body, { pivotA, pivotB, axisA, axisB, angle, twistAngle: twist, maxForce: 1e6 })
      ct.collideConnected = false
      world.addConstraint(ct)
      rd.constraints.push({ name, parentName: p.parentName, c: ct })
    }
    rd.parts = parts
    ragdolls.push(rd)
    // zu viele aktive: älteste einfrieren
    const active = ragdolls.filter((r) => !r.frozen)
    if (active.length > MAX_ACTIVE) freeze(active[0])
    return rd
  }

  function removeBodies(rd) {
    for (const { c } of rd.constraints) world.removeConstraint(c)
    for (const b of rd.bodies.values()) world.removeBody(b)
    rd.constraints = []
    rd.bodies.clear()
  }

  function freeze(rd) {
    if (rd.frozen) return
    sync(rd)
    removeBodies(rd)
    rd.frozen = true
  }

  /** Eingefrorene Ragdoll wieder beweglich machen (Treffer) */
  function wake(rd) {
    if (!rd.frozen) {
      for (const b of rd.bodies.values()) b.wakeUp()
      rd.sleepT = 0
      return rd
    }
    const i = ragdolls.indexOf(rd)
    if (i >= 0) ragdolls.splice(i, 1)
    const fresh = createRagdoll(rd.owner, rd.parts, null)
    rd.owner.ragdoll = fresh
    return fresh
  }

  /** Teil aus der Ragdoll lösen (abgetrennt): Körper und alle Gelenke daran entfernen */
  function detach(rd, name) {
    if (!rd || rd.frozen) return
    for (let i = rd.constraints.length - 1; i >= 0; i--) {
      const k = rd.constraints[i]
      if (k.name === name || k.parentName === name) {
        world.removeConstraint(k.c)
        rd.constraints.splice(i, 1)
      }
    }
    const b = rd.bodies.get(name)
    if (b) world.removeBody(b)
    rd.bodies.delete(name)
  }

  function impulse(rd, name, dir, strength, point) {
    if (!rd || rd.frozen) return
    const b = rd.bodies.get(name) ?? [...rd.bodies.values()][0]
    if (!b) return
    b.wakeUp()
    const p = point ? new CANNON.Vec3(point.x, point.y, point.z) : b.position
    b.applyImpulse(new CANNON.Vec3(dir.x * strength, dir.y * strength, dir.z * strength), p)
  }

  function sync(rd) {
    for (const [name, body] of rd.bodies) {
      const p = rd.parts[name]
      if (!p || p.severed) continue
      const c = rd.offsets.get(name)
      tq.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
      tv.copy(c).applyQuaternion(tq)
      p.pivot.position.set(body.position.x - tv.x, body.position.y - tv.y, body.position.z - tv.z)
      p.pivot.quaternion.copy(tq)
    }
  }

  function step(dt) {
    world.step(1 / 60, dt, 3)
    for (const rd of ragdolls) {
      if (rd.frozen) continue
      sync(rd)
      let moving = false
      for (const b of rd.bodies.values()) if (b.sleepState !== CANNON.Body.SLEEPING) moving = true
      rd.sleepT = moving ? 0 : rd.sleepT + dt
      if (rd.sleepT > 1.5) freeze(rd)
    }
  }

  function removeRagdoll(rd) {
    if (!rd) return
    removeBodies(rd)
    const i = ragdolls.indexOf(rd)
    if (i >= 0) ragdolls.splice(i, 1)
  }

  function clear() {
    for (const rd of [...ragdolls]) removeRagdoll(rd)
  }

  return { world, setLevel, createRagdoll, wake, freeze, detach, impulse, step, removeRagdoll, clear, ragdolls }
}
