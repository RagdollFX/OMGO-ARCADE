// Baut Assets und Chunks zu Geometrie-Daten (im Worker, als Rückfall im Haupt-Thread).
//   Asset:  { key, parts: [{ name, pos (m), parent, mesh }], meta }  – Mesh vom Greedy Mesher (OMGO FARM)
//   Chunk:  { key, mesh }                                            – Mesh vom Brush (voxel/chunkMesh.js)
import { buildAsset } from '../assets/index.js'
import { meshModel, transferables } from '../../omgo-farm/voxel/mesher.js'
import { meshChunk } from '../voxel/chunkMesh.js'
import { brushTransferables } from '../voxel/brush.js'

export function buildAssetData(key) {
  const { rig, model, scale, meta } = buildAsset(key)
  if (model)
    return {
      key,
      parts: [{ name: 'main', pos: [0, 0, 0], parent: null, mesh: meshModel(model, scale) }],
      meta: meta ?? null,
    }
  const parts = Object.entries(rig.parts).map(([name, p]) => ({
    name,
    pos: p.pos.map((v) => v * scale),
    parent: p.parent ?? null,
    mesh: meshModel(p.model, scale),
  }))
  return { key, parts, meta: { ...(rig.meta ?? {}), ...(meta ?? {}) } }
}

export function assetTransferables(data) {
  return data.parts.flatMap((p) => transferables(p.mesh))
}

export function buildChunkData(i, j, seed, lod) {
  return { key: `${i},${j}:${lod}`, mesh: meshChunk(i, j, seed, lod) }
}

export const chunkTransferables = (data) => brushTransferables(data.mesh)
