// Chunk-Mesh: aus der Zellbeschreibung (shared/cityGen.js) entsteht die komplette statische Geometrie eines
// 64-m-Blocks – Boden, Markierungen, Sonderbauten und alle Gebäude – als wenige große Puffer je Materialgruppe.
//
// LOD 0 (nah): alle Fassadendetails. LOD 1 (fern): Baukörper mit Fensterbändern, Böden ohne Platten/Flecken.
// Läuft im Web Worker (render/worker.js); die Beschreibung wird dort aus dem Seed neu erzeugt, übertragen werden nur
// die fertigen Typed Arrays.
import { Brush } from './brush.js'
import { drawGround, drawFeatures } from './ground.js'
import { apartment, house, villa, shed, mass } from './buildings.js'
import { shops, office, tower } from './buildingsCommercial.js'
import { warehouse, factory } from './buildingsIndustrial.js'
import { generateCell } from '../shared/cityGen.js'

const ARCHETYPES = { apartment, house, villa, shed, shops, office, tower, warehouse, factory }

export function meshCell(d, lod = 0) {
  const brush = new Brush([d.ox, 0, d.oz])
  drawGround(brush, d, lod)
  drawFeatures(brush, d, lod)
  for (const b of d.buildings) {
    const fn = lod === 0 ? ARCHETYPES[b.type] : mass
    try {
      fn(brush, b)
    } catch (err) {
      // Ein fehlerhaftes Gebäude darf nicht den ganzen Block kosten: Ersatz als Baukörper
      console.error(`OMGO UNDERWORLD: Gebäude ${b.id} (${b.type})`, err)
      if (fn !== mass) mass(brush, b)
    }
  }
  return brush.finish()
}

/** Für den Worker: Zelle aus Koordinate + Seed erzeugen und vernetzen */
export function meshChunk(i, j, seed, lod) {
  return meshCell(generateCell(i, j, seed), lod)
}
