// Chunk-Streaming: welche Blöcke der Stadt in welcher Detailstufe geladen sind.
//
//   LOD 0   nahe Blöcke (Radius nach Qualität): alle Fassadendetails, Props, Autos, Lichtkegel
//   LOD 1   weitere Blöcke im sichtbaren Bereich: Baukörper mit Fensterbändern
//   –       außerhalb (mit Abstand, damit Blöcke am Rand nicht ständig wechseln): Geometrie freigeben
// Neue Meshes werden im Worker gebaut (Priorität = Nähe); die alte Stufe bleibt sichtbar, bis die neue fertig ist.
// Überholte Aufträge werden verworfen. Je Block und Materialgruppe genau ein Mesh (wenige Draw Calls).
import * as THREE from 'three'
import { CITY } from '../shared/config.js'

const C = CITY.cell
const RANGE = { min: -1, max: CITY.grid } // inklusive Kulissenring

export function createChunkManager({ scene, library, materials, seed, onChange = () => {} }) {
  const chunks = new Map() // key → { i, j, lod, group, want, loading }
  const root = new THREE.Group()
  root.name = 'chunks'
  scene.add(root)
  let shadows = true
  const stats = { lod0: 0, lod1: 0, pending: 0, quads: 0 }

  function meshesOf(data, i, j) {
    const g = new THREE.Group()
    g.position.set(i * C, 0, j * C)
    for (const [group, geo] of Object.entries(data.geometries)) {
      if (!geo) continue
      const m = new THREE.Mesh(geo, materials.forGroup(group))
      // Glas wirft Schatten mit (sonst fällt Sonnenlicht durch die Fensteröffnungen der hohlen Baukörper)
      m.castShadow = shadows && (group === 'solid' || group === 'glass')
      m.receiveShadow = group !== 'emissive'
      m.matrixAutoUpdate = false
      g.add(m)
    }
    g.updateMatrixWorld(true)
    g.userData.quads = data.quads
    return g
  }

  function disposeGroup(g) {
    if (!g) return
    root.remove(g)
    for (const m of g.children) m.geometry.dispose()
  }

  function request(c, lod, focus) {
    c.loading = lod
    const prio = () =>
      Math.hypot((c.i + 0.5) * C - focus.x, (c.j + 0.5) * C - focus.z) + (lod ? 200 : 0)
    library
      .loadChunk(c.i, c.j, seed, lod, prio, () => c.want !== lod || !chunks.has(c.key))
      .then((data) => {
        if (!data) return
        if (!chunks.has(c.key) || c.want !== lod) {
          for (const g of Object.values(data.geometries)) g?.dispose()
          return
        }
        const g = meshesOf(data, c.i, c.j)
        disposeGroup(c.group)
        c.group = g
        c.lod = lod
        root.add(g)
        onChange(c)
      })
      .catch(() => {})
      .finally(() => {
        if (c.loading === lod) c.loading = null
        if (chunks.has(c.key) && c.want !== c.lod && c.loading == null) request(c, c.want, focus)
      })
  }

  /**
   * Auswahl aktualisieren. view: sichtbarer Bodenbereich { x0, z0, x1, z1 } (Weltmeter), focus: Spieler,
   * nearR / farR: Radien in Chunks (LOD 0 / LOD 1).
   */
  function update(view, focus, nearR, farR) {
    const want = new Map()
    const fi = focus.x / C - 0.5
    const fj = focus.z / C - 0.5
    for (let j = RANGE.min; j <= RANGE.max; j++)
      for (let i = RANGE.min; i <= RANGE.max; i++) {
        const d = Math.hypot(i - fi, j - fj)
        const inView =
          (i + 1) * C > view.x0 - C * 0.5 &&
          i * C < view.x1 + C * 0.5 &&
          (j + 1) * C > view.z0 - C * 0.5 &&
          j * C < view.z1 + C * 0.5
        let lod = -1
        if (d <= nearR) lod = 0
        else if (inView || d <= farR) lod = 1
        const key = `${i},${j}`
        const cur = chunks.get(key)
        // Abstand halten: geladene Blöcke erst deutlich außerhalb freigeben bzw. herabstufen
        if (lod < 0 && cur && d <= farR + 1.2) lod = cur.want
        if (lod === 1 && cur?.want === 0 && d <= nearR + 0.6) lod = 0
        if (lod >= 0) want.set(key, { i, j, lod })
      }
    for (const [key, c] of chunks)
      if (!want.has(key)) {
        disposeGroup(c.group)
        chunks.delete(key)
        onChange(c, true)
      }
    for (const [key, w] of want) {
      let c = chunks.get(key)
      if (!c) {
        c = { key, i: w.i, j: w.j, lod: -1, group: null, want: w.lod, loading: null }
        chunks.set(key, c)
      }
      c.want = w.lod
      if (c.lod !== c.want && c.loading == null) request(c, c.want, focus)
    }
    stats.lod0 = 0
    stats.lod1 = 0
    stats.pending = 0
    stats.quads = 0
    for (const c of chunks.values()) {
      if (c.lod === 0) stats.lod0++
      else if (c.lod === 1) stats.lod1++
      if (c.loading != null) stats.pending++
      stats.quads += c.group?.userData.quads ?? 0
    }
  }

  /** Blöcke, die gerade mit allen Details dargestellt werden */
  const detailed = () => [...chunks.values()].filter((c) => c.lod === 0)

  /** Sind alle gewünschten Blöcke geladen? (Ladebildschirm) */
  const settled = () => [...chunks.values()].every((c) => c.lod === c.want)

  function setShadows(on) {
    shadows = on
    for (const c of chunks.values())
      for (const m of c.group?.children ?? [])
        m.castShadow = on && (m.material === materials.world || m.material === materials.glass)
  }

  function dispose() {
    for (const c of chunks.values()) disposeGroup(c.group)
    chunks.clear()
    scene.remove(root)
  }

  return { update, detailed, settled, setShadows, dispose, stats, chunks }
}
