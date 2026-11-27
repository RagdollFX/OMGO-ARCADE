// Asset-Register von OMGO UNDERWORLD: Schlüssel → Voxelmodell bzw. Rig, Detailstufe und Darstellungshinweise.
//
// Schlüssel:
//   char:<outfit>                Spielfigur (Rig aus 11 Teilen)
//   char:gang:<farbe>:<stil>:<0|1>  Gang-Mitglied (Farbe der Gang, Stil, bewaffnet) – bei Bedarf nachgeladen
//   car:<typ>:<lack>             fahrbares Auto (Karosserie + 4 Räder als Teile)
//   car:<typ>:<lack>:static      geparktes Auto (ein Modell, für Instancing)
//   prop:<art>:<variante>        Straßenmöbel, Vegetation
//   item:<waffe>                 Waffe in der Hand (Spielfigur)
// Läuft im Web Worker (render/worker.js) und in Node-Tests – kein three.js.
import { buildCharacter, OUTFITS, gangOutfit } from './character.js'
import { buildVehicle, buildStaticVehicle } from './vehicles.js'
import { PROPS, PROP_SCALE, ALWAYS_ON, PROP_VARIANTS, downsample } from './props.js'
import { VEHICLE_IDS, TYPE_PAINTS, vehicleKey } from '../shared/vehicles.js'
import { weaponModel, WEAPON_MODELS } from './weapons.js'
import { VOXEL, FINE } from '../shared/config.js'

/** Modell(e) eines Schlüssels. scale = Kantenlänge eines Modellvoxels (m). */
export function buildAsset(key) {
  const [kind, a, b, c] = key.split(':')
  if (kind === 'char' && a === 'gang') {
    const [, , hex, style, armed] = key.split(':')
    return { rig: buildCharacter(gangOutfit(hex, style, armed === '1')), scale: FINE }
  }
  if (kind === 'char') return { rig: buildCharacter(OUTFITS[a] ?? OUTFITS.player), scale: FINE }
  if (kind === 'car') {
    const paint = Number(b)
    if (c === 'static') return { model: buildStaticVehicle(a, paint), scale: FINE }
    return { rig: buildVehicle(a, paint), scale: FINE }
  }
  if (kind === 'item') return { model: weaponModel(a), scale: FINE }
  if (kind === 'prop') {
    const fn = PROPS[a]
    if (!fn) throw new Error(`Unbekanntes Prop ${a}`)
    const level = PROP_SCALE[a] ?? 'fine'
    const model = fn(Number(b) || 0)
    if (level === 'coarse')
      return {
        model: downsample(model),
        scale: VOXEL * 2,
        meta: { alwaysOn: false, foliage: true },
      }
    return { model, scale: level === 'base' ? VOXEL : FINE, meta: { alwaysOn: ALWAYS_ON.has(a) } }
  }
  throw new Error(`Unbekannter Asset-Schlüssel ${key}`)
}

/** Alle Props, die die Stadt verwendet (Varianten) */
export function propKeys() {
  const keys = []
  for (const name of Object.keys(PROPS))
    for (let v = 0; v < (PROP_VARIANTS[name] ?? 1); v++) keys.push(`prop:${name}:${v}`)
  return keys
}

/** Alle Fahrzeugmodelle (geparkt und fahrbar) */
export function vehicleKeys() {
  const keys = []
  for (const t of VEHICLE_IDS)
    for (const p of TYPE_PAINTS[t]) keys.push(vehicleKey(t, p, true), vehicleKey(t, p))
  return keys
}

/** Figuren: Spieler, Passanten, Verkäufer, Polizei, SWAT, Gangster */
export const characterKeys = () => [
  'char:player',
  ...Array.from({ length: 8 }, (_, n) => `char:npc${n}`),
  'char:clerk',
  'char:police',
  'char:swat',
  'char:thug',
  'char:boss',
]

/** Waffen in der Hand */
export const itemKeys = () => WEAPON_MODELS.map((w) => `item:${w}`)

export const startupKeys = () => [
  ...characterKeys(),
  ...itemKeys(),
  ...propKeys(),
  ...vehicleKeys(),
]
