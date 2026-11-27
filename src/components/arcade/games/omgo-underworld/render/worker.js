// Web Worker: baut Voxel-Assets und Stadt-Chunks abseits des Haupt-Threads (flüssiges Streaming).
import { buildAssetData, assetTransferables, buildChunkData, chunkTransferables } from './build.js'

self.onmessage = (e) => {
  const { id, kind } = e.data
  try {
    if (kind === 'chunk') {
      const { i, j, seed, lod } = e.data
      const data = buildChunkData(i, j, seed, lod)
      self.postMessage({ id, data }, chunkTransferables(data))
    } else {
      const data = buildAssetData(e.data.key)
      self.postMessage({ id, data }, assetTransferables(data))
    }
  } catch (err) {
    self.postMessage({ id, error: String(err?.stack ?? err) })
  }
}
