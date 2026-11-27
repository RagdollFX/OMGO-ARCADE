// Web Worker: baut Voxel-Modelle und Meshes abseits des Haupt-Threads (flüssiger Ladebildschirm).
import { buildMeshData, meshTransferables } from '../voxel/build.js'

self.onmessage = (e) => {
  const { id, key } = e.data
  try {
    const data = buildMeshData(key)
    self.postMessage({ id, data }, meshTransferables(data))
  } catch (err) {
    self.postMessage({ id, error: String(err?.stack ?? err) })
  }
}
