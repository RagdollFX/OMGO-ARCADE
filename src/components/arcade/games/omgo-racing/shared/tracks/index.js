// Alle Strecken. Gebaute Strecken werden zwischengespeichert (Bau dauert einige Millisekunden).
import { buildTrack } from './builder.js'
import { WORLD } from '../config.js'
import valley from './valley.js'
export const TRACK_DEFS = { valley }
export const TRACK_ORDER = ['valley']
/** Grand Prix: drei Läufe (es gibt nur eine Strecke). */
export const GP_TRACKS = ['valley', 'valley', 'valley']

const cache = new Map()

/** Laufzeit-Strecke (siehe builder.js). */
export function getTrack(id) {
  if (!TRACK_DEFS[id]) id = TRACK_ORDER[0]
  if (!cache.has(id)) cache.set(id, buildTrack(scaleTrackDef(TRACK_DEFS[id])))
  return cache.get(id)
}

/**
 * Strecken sind in Kart-Maßen entworfen; hier werden sie auf Auto-Größe gebracht (config.WORLD):
 * Positionen und Radien × scale, Höhen × heightScale, Breiten × widthScale, Pads/Rampen × featureScale.
 */
export function scaleTrackDef(def) {
  const { scale: S, heightScale: SY, widthScale: SW, featureScale: SF, rampPower } = WORLD
  const props = (p) => {
    if (!p) return p
    const o = { ...p }
    if (o.w != null) o.w *= SW
    if (o.m != null) o.m *= SW
    return o
  }
  const point = ([x, z, y = 0, pr]) => [x * S, z * S, y * SY, props(pr) ?? {}]
  const t = def.theme
  return {
    ...def,
    defaults: props(def.defaults),
    points: def.points.map(point),
    branches: (def.branches ?? []).map((b) => ({ ...b, props: props(b.props), points: b.points.map(point) })),
    pads: (def.pads ?? []).map((f) => ({ ...f, len: (f.len ?? 7) * SF, w: (f.w ?? 6) * SF })),
    ramps: (def.ramps ?? []).map((f) => ({ ...f, len: (f.len ?? 5) * SF, w: (f.w ?? 9) * SF, height: (f.height ?? 1.4) * SF, power: (f.power ?? 10) * rampPower })),
    theme: {
      ...t,
      fog: { ...t.fog, near: t.fog.near * S, far: t.fog.far * S },
      water: t.water && { ...t.water, y: t.water.y * SY },
      chasm: t.chasm && { ...t.chasm, y: t.chasm.y * SY },
      terrain: { ...t.terrain, amplitude: t.terrain.amplitude * SY },
      scenery: (t.scenery ?? []).map((sc) => ({
        ...sc,
        ...(sc.dist != null ? { dist: sc.dist * S } : {}),
        ...(sc.width != null ? { width: sc.width * S } : {}),
        ...(sc.length != null ? { length: sc.length * S } : {}),
        ...(sc.height != null ? { height: sc.height * SY } : {}),
        ...(sc.every != null ? { every: sc.every * S } : {}),
      })),
      worldScale: S,
    },
  }
}
