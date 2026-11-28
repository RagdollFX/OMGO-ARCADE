// OMGO CRAWLER: abgetrennte Körperteile als Softbodies (Lattice Shape Matching aus src/shared/softbody).
// Jedes Stück bekommt ein grobes Würfelgitter über seine Voxel; das Voxel-Mesh ist trilinear eingebettet und folgt
// der Verformung – Fleisch wabbelt beim Aufprall, staucht sich am Boden, schwingt nach. Kollision mit Boden und
// Wänden (Reibung) in jedem Teilschritt. Ruhende Stücke schlafen ein (keine Rechenzeit mehr).
// Aus der Schnittfläche läuft noch eine Weile Blut (Rückruf onBleed).
import * as THREE from 'three'
import { Softbody, buildLattice, embed, interpolate } from '../../../../shared/softbody/softbody.js'
import { TILE, WALL_H } from './config.js'
import { isWall } from './dungeon.js'
import { meshVoxels } from './voxels.js'

const MAX_ACTIVE = 18
const MAX_PIECES = 70
const GRAVITY = 9.81

export function createSoftPieces(scene, materials, { getDungeon, onBleed, onImpact }) {
  const pieces = []
  const tv = new THREE.Vector3()
  const tq = new THREE.Quaternion()
  const ts = new THREE.Vector3()
  const out = [0, 0, 0]

  /**
   * Stück hinzufügen.
   * model: VoxelModel (eigene Kopie), scale: Voxelkante (m), matrix: Weltmatrix des Modellursprungs,
   * velocity/angular: THREE.Vector3, set: Materialname, bleedAt: Voxel-Koordinate der Schnittfläche (oder null)
   */
  function add({ model, scale, matrix, velocity, angular, set = 'organic', bleedAt = null, stiffness = 3.2 }) {
    const geos = meshVoxels(model, scale)
    if (!geos.solid) return null
    const group = new THREE.Group()
    scene.add(group)
    const meshes = []
    for (const [kind, geo] of Object.entries(geos)) {
      if (!geo) continue
      const mesh = new THREE.Mesh(geo, kind === 'solid' ? materials[set] : materials[kind])
      mesh.castShadow = kind === 'solid'
      mesh.receiveShadow = kind === 'solid'
      mesh.frustumCulled = false
      group.add(mesh)
      meshes.push({ mesh, rest: geo.attributes.position.array.slice(), restN: geo.attributes.normal.array.slice() })
    }
    // Gitter über die Voxel (lokale Koordinaten in Metern, wie das Mesh)
    const solidRest = meshes[0].rest
    const inside = (x, y, z) => model.get(Math.floor(x / scale + model.origin[0]), Math.floor(y / scale + model.origin[1]), Math.floor(z / scale + model.origin[2])) !== 0
    const lattice = buildLattice(solidRest, inside, 4.2)
    const body = new Softbody(lattice, { frequency: stiffness, globalFrequency: 1.4, damping: 1.6, strainLimit: 0.28 })
    for (const m of meshes) m.emb = embed(m.rest, lattice)
    matrix.decompose(tv, tq, ts)
    const c0 = body.restCenter
    const wc = new THREE.Vector3(c0[0], c0[1], c0[2]).applyQuaternion(tq).add(tv)
    body.place([wc.x, wc.y, wc.z], [tq.x, tq.y, tq.z, tq.w], [velocity.x, velocity.y, velocity.z], [angular.x, angular.y, angular.z])
    const bleed = bleedAt ? [(bleedAt[0] - model.origin[0]) * scale, (bleedAt[1] - model.origin[1]) * scale, (bleedAt[2] - model.origin[2]) * scale] : null
    const piece = { group, meshes, body, model, scale, asleep: false, still: 0, bleed, bleedT: bleed ? 5 : 0, age: 0, lastImpact: 0 }
    pieces.push(piece)
    updateMesh(piece)
    // Obergrenzen: älteste aktive einschlafen lassen, älteste überhaupt entfernen
    const active = pieces.filter((p) => !p.asleep)
    if (active.length > MAX_ACTIVE) active[0].asleep = true
    while (pieces.length > MAX_PIECES) removePiece(pieces[0])
    return piece
  }

  function removePiece(p) {
    p.group.removeFromParent()
    for (const m of p.meshes) m.mesh.geometry.dispose()
    const i = pieces.indexOf(p)
    if (i >= 0) pieces.splice(i, 1)
  }

  // Kollision eines Partikels mit Boden, Decke und Wandzellen (Reibung über die alte Lage)
  function collide(body, h) {
    const d = getDungeon()
    const { x, prev } = body
    let impact = 0
    for (let i = 0; i < body.count; i++) {
      const o = i * 3
      if (x[o + 1] < 0) {
        impact = Math.max(impact, (prev[o + 1] - x[o + 1]) / h)
        x[o + 1] = 0
        // Haftreibung: waagrechte Bewegung stark bremsen
        x[o] = prev[o] + (x[o] - prev[o]) * 0.35
        x[o + 2] = prev[o + 2] + (x[o + 2] - prev[o + 2]) * 0.35
      } else if (x[o + 1] > WALL_H) x[o + 1] = WALL_H
      if (!d) continue
      const tx = Math.floor(x[o] / TILE)
      const tz = Math.floor(x[o + 2] / TILE)
      if (!isWall(d, tx, tz)) continue
      // zur nächsten freien Zellseite schieben
      const px = Math.floor(prev[o] / TILE)
      const pz = Math.floor(prev[o + 2] / TILE)
      if (px !== tx) {
        x[o] = (px > tx ? tx + 1 : tx) * TILE + (px > tx ? 1e-3 : -1e-3)
        x[o + 2] = prev[o + 2] + (x[o + 2] - prev[o + 2]) * 0.5
      }
      if (pz !== tz) {
        x[o + 2] = (pz > tz ? tz + 1 : tz) * TILE + (pz > tz ? 1e-3 : -1e-3)
        x[o] = prev[o] + (x[o] - prev[o]) * 0.5
      }
    }
    return impact
  }

  function updateMesh(p) {
    const { body } = p
    const R = body.rot
    for (const m of p.meshes) {
      const pos = m.mesh.geometry.attributes.position
      const nor = m.mesh.geometry.attributes.normal
      const n = pos.count
      for (let v = 0; v < n; v++) {
        interpolate(body.x, m.emb, v, out)
        pos.array[v * 3] = out[0]
        pos.array[v * 3 + 1] = out[1]
        pos.array[v * 3 + 2] = out[2]
        const nx = m.restN[v * 3]
        const ny = m.restN[v * 3 + 1]
        const nz = m.restN[v * 3 + 2]
        nor.array[v * 3] = R[0] * nx + R[3] * ny + R[6] * nz
        nor.array[v * 3 + 1] = R[1] * nx + R[4] * ny + R[7] * nz
        nor.array[v * 3 + 2] = R[2] * nx + R[5] * ny + R[8] * nz
      }
      pos.needsUpdate = true
      nor.needsUpdate = true
      m.mesh.geometry.computeBoundingSphere()
    }
  }

  function update(dt) {
    if (dt <= 0) return
    const sub = 3
    const h = dt / sub
    for (const p of pieces) {
      p.age += dt
      if (p.bleed && p.bleedT > 0) {
        p.bleedT -= dt
        const w = p.body.toWorld([p.bleed[0], p.bleed[1], p.bleed[2]], [0, 0, 0])
        onBleed?.(w, p.bleedT / 5, p)
      }
      if (p.asleep) continue
      const b = p.body
      b.beginFrame()
      let impact = 0
      for (let s = 0; s < sub; s++) {
        b.predict(h, GRAVITY)
        b.solveShape(h)
        impact = Math.max(impact, collide(b, h))
        b.finish(h)
      }
      b.limitImpulse(dt, GRAVITY, 1.5)
      b.endFrame(dt)
      if (impact > 2.5 && p.age - p.lastImpact > 0.15) {
        p.lastImpact = p.age
        onImpact?.(b.center, impact, p)
      }
      updateMesh(p)
      // Ruhe erkennen
      let maxV = 0
      for (let i = 0; i < b.count * 3; i++) maxV = Math.max(maxV, Math.abs(b.v[i]))
      p.still = maxV < 0.08 ? p.still + dt : 0
      if (p.still > 0.8) p.asleep = true
    }
  }

  /** Stoß auf ein Stück (Schuss/Axt auf am Boden liegende Teile) */
  function kick(p, dir, strength) {
    p.asleep = false
    p.still = 0
    for (let i = 0; i < p.body.count; i++) {
      p.body.v[i * 3] += dir.x * strength
      p.body.v[i * 3 + 1] += dir.y * strength + strength * 0.3
      p.body.v[i * 3 + 2] += dir.z * strength
    }
  }

  function clear() {
    for (const p of [...pieces]) removePiece(p)
  }

  return { add, update, kick, clear, pieces, get activeCount() { return pieces.filter((p) => !p.asleep).length } }
}
