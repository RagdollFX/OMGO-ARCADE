// Map-Verzeichnis. Eine neue Map = neue Datei in diesem Ordner + Eintrag in MAPS.
import { createBuilder, MAT } from './builder.js'
import { foundry } from './foundry.js'
import { outpost } from './outpost.js'
import { maple } from './maple.js'

// Reihenfolge = Anzeige im Menü (die erste Map ist der Standard)
export const MAPS = { maple }
// Retired definitions remain readable for previously recorded match settings.
const mapDefinitions = new Map(Object.entries({ ...MAPS, outpost, foundry }))

export const MAP_LIST = Object.values(MAPS).map(({ id, name, description }) => ({ id, name, description }))

const cache = new Map()

/** Baut die Map (einmal pro Prozess, das Ergebnis wird nicht verändert). */
export function loadMap(id) {
  const def = mapDefinitions.get(id) ?? maple
  if (cache.has(def.id)) return cache.get(def.id)
  const b = createBuilder({ ...def.size, floor: def.floor ? MAT[def.floor] : undefined })
  def.build(b)
  const map = b.finish({
    id: def.id,
    name: def.name,
    sky: def.sky,
    sun: def.sun,
    lights: (def.lights ?? []).map((l) => ({ ...l, y: l.y + b.ground })),
  })
  // Build the display grid lazily: servers only need the collision world.
  if (def === maple) {
    let display
    Object.defineProperty(map, 'renderWorld', { get() {
      if (!display) {
        const builder = createBuilder({ ...def.size, floor: MAT[def.floor], renderOnly: true })
        def.build(builder)
        display = builder.world
      }
      return display
    } })
  }
  cache.set(def.id, map)
  return map
}
