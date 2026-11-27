// Stadtplan von OMGO UNDERWORLD: Bezirke, ihre Lage im Raster und fest platzierte Orte (reine Daten).
//
// Die Bezirkskarte ist von Hand gesetzt (bewusst gestaltete Stadt), die Bebauung innerhalb der Blöcke entsteht
// deterministisch aus dem Seed (shared/cityGen.js). Wichtige Orte (LANDMARKS) liegen fest auf einem bestimmten
// Grundstück und wechseln nie ihren Platz – spätere Missionen können sich auf sie verlassen.
import { CITY } from './config.js'

/**
 * Bezirke. Neben Aussehen (Kartenfarbe, Grundfarben) tragen sie bereits die Werte, auf denen spätere Systeme
 * aufbauen (Polizeipräsenz, Wohlstand, Nachfrage-Grundwert) – hier nur als Daten, ohne Spiellogik.
 */
export const DISTRICTS = {
  downtown: {
    name: 'Downtown',
    map: '#4f8fd8',
    police: 0.9,
    wealth: 0.85,
    desc: 'Wolkenkratzer, Banken und Büros – viel Geld, viel Polizei.',
  },
  entertainment: {
    name: 'Neon Mile',
    map: '#d64fc8',
    police: 0.55,
    wealth: 0.65,
    desc: 'Clubs, Bars und Casinos – das Nachtleben der Stadt.',
  },
  projects: {
    name: 'The Projects',
    map: '#c8733c',
    police: 0.3,
    wealth: 0.15,
    desc: 'Sozialbauten und enge Gassen – hier beginnt alles.',
  },
  industrial: {
    name: 'Industrial District',
    map: '#8c8f5a',
    police: 0.35,
    wealth: 0.35,
    desc: 'Fabriken, Lagerhallen und Werkstätten.',
  },
  suburbs: {
    name: 'Suburbs',
    map: '#6fae6a',
    police: 0.5,
    wealth: 0.5,
    desc: 'Wohnhäuser, Gärten und kleine Läden.',
  },
  harbor: {
    name: 'Harbor',
    map: '#3fa3a8',
    police: 0.4,
    wealth: 0.4,
    desc: 'Container, Docks und Schmuggler.',
  },
  hills: {
    name: 'The Hills',
    map: '#c9b35a',
    police: 0.7,
    wealth: 1,
    desc: 'Villen mit Pool – und hohe Mauern.',
  },
  outskirts: {
    name: 'Outskirts',
    map: '#4d6b45',
    police: 0.15,
    wealth: 0.2,
    desc: 'Landstraßen, Wälder und vergessene Grundstücke.',
  },
  park: {
    name: 'Liberty Park',
    map: '#5c9a52',
    police: 0.6,
    wealth: 0.6,
    desc: 'Die grüne Mitte von Downtown.',
  },
}

// Bezirkskarte: Zeile = z (Norden oben), Spalte = x (Westen links)
// D Downtown · E Neon Mile · P Projects · I Industrial · S Suburbs · R Harbor · H Hills · O Outskirts · K Park
const PLAN = [
  'OOHHHOOOOO',
  'OHHHSSSOOO',
  'HHSDDDSSOO',
  'SSDDKDEESO',
  'SPDDDDEESS',
  'PPPDEEEIIS',
  'PPPSEEIIII',
  'PPSSSIIIRR',
  'SSSSIIIRRR',
  'OOSSIIRRRR',
]
const CODE = {
  D: 'downtown',
  E: 'entertainment',
  P: 'projects',
  I: 'industrial',
  S: 'suburbs',
  R: 'harbor',
  H: 'hills',
  O: 'outskirts',
  K: 'park',
}

export const GRID = CITY.grid

/** Bezirk einer Zelle; außerhalb des Rasters 'edge' (Kulisse) */
export function cellDistrict(i, j) {
  if (i < 0 || j < 0 || i >= GRID || j >= GRID) return 'edge'
  return CODE[PLAN[j][i]]
}

/** Art der Kulisse außerhalb der Stadt: Meer im Süden/Osten (am Hafen), sonst Wald */
export function edgeKind(i, j) {
  if (j >= GRID && i >= 3) return 'sea'
  if (i >= GRID && j >= 6) return 'sea'
  if (j >= GRID || i >= GRID) return 'shore'
  return 'forest'
}

/** Bezirk an einer Weltposition */
export function districtAt(x, z) {
  return cellDistrict(Math.floor(x / CITY.cell), Math.floor(z / CITY.cell))
}

/**
 * Fest platzierte Orte. slot = Grundstück der Blockvorlage (cityGen.js), sign = Leuchtschrift.
 * Diese Gebäude stehen bei jedem Laden an derselben Stelle.
 */
export const LANDMARKS = [
  { id: 'home', cell: [1, 5], slot: 0, kind: 'apartment', name: 'Dein Apartment', floors: 6 },
  {
    id: 'bank',
    cell: [4, 4],
    slot: 0,
    kind: 'tower',
    name: 'First Liberty Bank',
    sign: 'BANK',
    floors: 26,
  },
  {
    id: 'police',
    cell: [3, 3],
    slot: 0,
    kind: 'office',
    name: 'Polizeirevier Downtown',
    sign: 'POLICE',
    floors: 5,
  },
  {
    id: 'club',
    cell: [5, 5],
    slot: 0,
    kind: 'shops',
    name: 'Club Velvet',
    sign: 'VELVET',
    floors: 3,
  },
  {
    id: 'casino',
    cell: [6, 4],
    slot: 0,
    kind: 'shops',
    name: 'Lucky Seven Casino',
    sign: 'CASINO',
    floors: 4,
  },
  { id: 'pawn', cell: [2, 6], slot: 1, kind: 'shops', name: 'Pfandhaus', sign: 'PAWN', floors: 2 },
  {
    id: 'garage',
    cell: [7, 6],
    slot: 0,
    kind: 'warehouse',
    name: 'Rusty’s Garage',
    sign: 'GARAGE',
  },
  { id: 'docks', cell: [8, 8], slot: 0, kind: 'warehouse', name: 'Pier 8 Lager', sign: 'PIER 8' },
]
export const LANDMARK_BY_CELL = new Map(LANDMARKS.map((l) => [`${l.cell[0]},${l.cell[1]}`, l]))
export const LANDMARK_BY_ID = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]))
