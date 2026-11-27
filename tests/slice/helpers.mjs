// Hilfen für die Physik-Tests von OMGO SLICE: Stücke bauen, gemeinsam simulieren, Durchdringung messen.
import { Softbody, buildLattice, embed } from '../../src/shared/softbody/softbody.js'
import { fruitModel, insideFruit, FIRMNESS } from '../../src/components/arcade/games/omgo-slice/fruits.js'
import { voxelMesh, maskStats } from '../../src/components/arcade/games/omgo-slice/voxels.js'
import {
  createCollider, findPairs, solveContacts, pieceDistance, collisionMass, MAX_CONTACT_DV,
} from '../../src/components/arcade/games/omgo-slice/collisions.js'

const cache = new Map()

/** Ganze Frucht als Stück (Softbody + Kollisionsform). */
export function makePiece(id, position, { velocity = [0, 0, 0], angular = [0, 0, 0], quaternion = [0, 0, 0, 1], firmness, whole } = {}) {
  if (!cache.has(id)) {
    const model = fruitModel(id)
    const mesh = voxelMesh(model, model.base)
    const lattice = buildLattice(mesh.position, insideFruit(id))
    const collider = createCollider(id, [], mesh.position)
    const { volume, center } = maskStats(model, model.base)
    let radius = 0
    for (let o = 0; o < mesh.position.length; o += 3) {
      radius = Math.max(radius, Math.hypot(mesh.position[o] - center[0], mesh.position[o + 1] - center[1], mesh.position[o + 2] - center[2]))
    }
    cache.set(id, { mesh, lattice, collider, emb: embed(collider.samples, lattice), volume, center, radius })
  }
  const base = cache.get(id)
  const body = new Softbody(base.lattice, firmness ?? FIRMNESS[id])
  body.place(position, quaternion, velocity, angular)
  return { id, body, collider: base.collider, emb: base.emb, mass: base.volume, volume: base.volume, whole, restCenter: base.center, radius: base.radius, center: [0, 0, 0], moving: 0 }
}

function refresh(entries, dt) {
  for (const e of entries) {
    if (e.bomb) continue
    e.body.toWorld(e.restCenter, e.center)
    e.moving = 0.3
    // wie die Engine: Kollisionsmasse nach Flugrichtung, wenn angegeben ob ganz oder Stück
    if (e.whole !== undefined) {
      if (velocityY(e.body) < 0) e.fallen = true
      e.mass = collisionMass(e.volume, e.whole, !e.fallen)
    }
  }
}

/** Mittlere senkrechte Geschwindigkeit eines Körpers. */
export function velocityY(body) {
  let vy = 0
  for (let i = 0; i < body.count; i++) vy += body.v[i * 3 + 1]
  return vy / body.count
}

/** Frames gemeinsam simulieren (wie die Engine). */
export function simulate(entries, frames, { dt = 1 / 60, substeps = 4, gravity = 0, onFrame } = {}) {
  const h = dt / substeps
  const bodies = entries.filter((e) => !e.bomb)
  for (let f = 0; f < frames; f++) {
    refresh(entries, dt)
    const pairs = findPairs(entries)
    for (const e of bodies) e.body.beginFrame()
    for (let s = 0; s < substeps; s++) {
      for (const e of bodies) e.body.predict(h, gravity)
      for (const e of bodies) e.body.solveShape(h)
      solveContacts(pairs)
      for (const e of bodies) e.body.finish(h)
    }
    for (const e of bodies) e.body.limitImpulse(dt, gravity, MAX_CONTACT_DV)
    for (const e of bodies) e.body.endFrame(dt)
    onFrame?.(f)
  }
  refresh(entries, dt)
}

/** Tiefste Durchdringung (positiv = wie tief ein Oberflächenpunkt von A in B steckt). */
export function penetration(a, b) {
  let worst = 0
  const res = { p: [0, 0, 0], cell: -1, u: 0, v: 0, w: 0, ok: false }
  const g = [0, 0, 0]
  const w = [0, 0, 0]
  const count = a.collider.samples.length / 3
  for (let s = 0; s < count; s++) {
    // Lage des Oberflächenpunkts über das Gitter
    const u = a.emb.local[s * 3], v = a.emb.local[s * 3 + 1], t = a.emb.local[s * 3 + 2]
    w[0] = w[1] = w[2] = 0
    for (let k = 0; k < 8; k++) {
      const wt = (k & 1 ? u : 1 - u) * (k & 2 ? v : 1 - v) * (k & 4 ? t : 1 - t)
      const o = (k < 4 ? a.emb.cellA[s * 4 + k] : a.emb.cellB[s * 4 + k - 4]) * 3
      w[0] += a.body.x[o] * wt
      w[1] += a.body.x[o + 1] * wt
      w[2] += a.body.x[o + 2] * wt
    }
    // weit weg von B: kann nicht in B stecken
    const ex = w[0] - b.center[0], ey = w[1] - b.center[1], ez = w[2] - b.center[2]
    if (ex * ex + ey * ey + ez * ez > (b.radius + 0.4) ** 2) continue
    b.body.pointToRest(w, g)
    const loc = b.body.worldToRest(w, g, res)
    const d = pieceDistance(b.collider, ...(loc.ok ? loc.p : g))
    worst = Math.max(worst, -d)
  }
  return worst
}

/** Größte Abweichung eines Partikels von der starr bewegten Ruheform. */
export function deformation(body) {
  body.updateFrame(8)
  let max = 0
  const p = [0, 0, 0]
  for (let i = 0; i < body.count; i++) {
    body.toWorld([body.lattice.rest[i * 3], body.lattice.rest[i * 3 + 1], body.lattice.rest[i * 3 + 2]], p)
    max = Math.max(max, Math.hypot(p[0] - body.x[i * 3], p[1] - body.x[i * 3 + 1], p[2] - body.x[i * 3 + 2]))
  }
  return max
}
