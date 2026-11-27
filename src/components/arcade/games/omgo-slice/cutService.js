// OMGO SLICE: Schnitt-Service. Läuft im Web Worker (cut.worker.js), notfalls direkt im Hauptthread.
//
// Der Service kennt die Voxelmodelle der Fruchtsorten. Ein Schnitt bekommt die Maske des Stücks, die Ebene
// (Ruhelage) und die Gitterbeschreibung der beiden neuen Softbodies; zurück kommen beide Masken, ihre Netze
// samt Einbettung ins Gitter, Volumen, Schwerpunkt, Radius und die Voxel an der Schnittfläche (für den Saft).
//
// Nachrichten:
//   { type: 'model', fruit, model }                     Voxelmodell einer Sorte ablegen
//   { type: 'cut', reqId, fruit, mask, n, d, front: { lattice }, back: { lattice } }
//     → { type: 'cut', reqId, ok, points, pieces: [{ side, mask, mesh, embed, volume, center, radius }] }
import { splitMask, voxelMesh, maskStats } from './voxels.js'
import { embed } from '../../../../shared/softbody/softbody.js'

export function createCutHandler() {
  const models = new Map()
  return function handle(msg) {
    if (msg.type === 'model') {
      models.set(msg.fruit, msg.model)
      return null
    }
    if (msg.type !== 'cut') return null
    const model = models.get(msg.fruit)
    const split = model ? splitMask(model, msg.mask, msg.n, msg.d) : null
    if (!split) return { type: 'cut', reqId: msg.reqId, ok: false }
    const pieces = ['front', 'back'].map((side) => describeMask(model, split[side], msg[side].lattice, side))
    return { type: 'cut', reqId: msg.reqId, ok: true, points: split.points, pieces }
  }
}

/** Netz, Einbettung und Kennwerte eines Stücks (auch für ganze Früchte beim Start). */
export function describeMask(model, mask, lattice, side = 'whole') {
  const mesh = voxelMesh(model, mask)
  const { volume, center, radius } = maskStats(model, mask)
  return { side, mask, mesh, embed: embed(mesh.position, lattice), volume, center, radius }
}

/** Puffer einer Antwort, die ohne Kopie an den Hauptthread gehen können. */
export function transferables(out) {
  if (!out?.pieces) return []
  const list = []
  for (const p of out.pieces) {
    list.push(p.mask.buffer)
    for (const a of Object.values(p.mesh)) list.push(a.buffer)
    for (const a of Object.values(p.embed)) list.push(a.buffer)
  }
  return list
}
