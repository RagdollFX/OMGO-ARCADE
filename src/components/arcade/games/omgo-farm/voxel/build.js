// Baut ein Asset und erzeugt daraus Geometrie-Daten (läuft im Worker oder als Rückfall im Haupt-Thread).
// Ergebnis: { key, parts: [{ name, pos, mesh }], meta } – pos in Welteinheiten (Drehpunkt relativ zur Figur).
import { buildAsset } from '../assets/index.js'
import { meshModel, transferables } from './mesher.js'
import { VOXEL } from '../shared/config.js'

export function buildMeshData(key) {
  const { result, cull, custom } = buildAsset(key)
  if (custom) return { key, parts: [{ name: 'main', pos: [0, 0, 0], mesh: result }], meta: null }
  if (result.parts) {
    const parts = Object.entries(result.parts).map(([name, { model, pos }]) => ({
      name,
      pos: pos.map((v) => v * VOXEL),
      mesh: meshModel(model, VOXEL * (model.voxelScale ?? 1), { cull }),
    }))
    return { key, parts, meta: result.meta ?? null }
  }
  const mesh = meshModel(result, VOXEL * (result.voxelScale ?? 1), { cull })
  return { key, parts: [{ name: 'main', pos: [0, 0, 0], mesh }], meta: result.meta ?? null }
}

export function meshTransferables(data) {
  return data.parts.flatMap((p) => transferables(p.mesh))
}
