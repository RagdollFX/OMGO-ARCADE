// Was schaltet welches Farm-Level frei? Gesammelt aus den minLevel-Angaben von Pflanzen, Gebäuden,
// Geräten, Hofhelfern und Grundstücken – für das Level-Up-Banner und die Vorschau "Nächstes Level".
import { CROP_LIST } from './crops.js'
import { BUILDINGS } from './economy.js'
import { MACHINES } from './processing.js'
import { HELPERS, QUARRY_LIMITS } from './helperInfo.js'
import { OBJECTS } from './objects.js'
import { REGIONS } from './world.js'
import { orderSlots } from './orders.js'
import { LEVEL_MAX, bedLimit } from './levels.js'

/** Freischaltungen genau dieses Levels: [{ kind, name, icon }] (icon = Schlüssel für store.iconOf) */
export function unlocksAt(level) {
  const out = []
  for (const c of CROP_LIST)
    if ((c.minLevel ?? 1) === level) out.push({ kind: 'crop', name: c.name, icon: `item:${c.id}` })
  for (const [type, b] of Object.entries(BUILDINGS))
    if ((b.minLevel ?? 1) === level)
      out.push({ kind: 'building', name: OBJECTS[type].name, icon: `building:${type}` })
  for (const [type, m] of Object.entries(MACHINES))
    if ((m.minLevel ?? 1) === level)
      out.push({ kind: 'machine', name: OBJECTS[type].name, icon: `machine:${type}` })
  for (const [type, h] of Object.entries(HELPERS))
    if ((h.minLevel ?? 1) === level)
      out.push({ kind: 'helper', name: OBJECTS[type].name, icon: `helper:${type}` })
  for (const [l, k] of QUARRY_LIMITS)
    if (l === level && k > 1)
      out.push({ kind: 'helper', name: `${k}. Steinbruch`, icon: 'helper:quarry' })
  for (const r of REGIONS)
    if (r.cost && (r.minLevel ?? 1) === level)
      out.push({ kind: 'land', name: r.name, icon: null, mdi: 'mdi-map-plus' })
  if (level > 1 && bedLimit(level) > bedLimit(level - 1))
    out.push({ kind: 'beds', name: `${bedLimit(level)} Beete`, icon: null, mdi: 'mdi-sprout' })
  if (level > 1 && orderSlots(level) > orderSlots(level - 1))
    out.push({
      kind: 'orders',
      name: `${orderSlots(level)}. Auftragsplatz`,
      icon: null,
      mdi: 'mdi-clipboard-text-outline',
    })
  return out
}

/** Nächstes Level (über `level`) mit Freischaltungen – oder null. */
export function nextUnlock(level) {
  for (let l = level + 1; l <= LEVEL_MAX; l++) {
    const items = unlocksAt(l)
    if (items.length) return { level: l, items }
  }
  return null
}
