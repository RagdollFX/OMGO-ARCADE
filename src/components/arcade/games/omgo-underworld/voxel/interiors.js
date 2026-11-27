// Innenräume aus dem Brush (gleiches 1/16-m-Raster, gleiche Materialien wie die Stadt).
// Ergebnis: Raum (Boden + Einrichtung) und vier Wände als getrennte Puffer – die Darstellung blendet die Wände
// aus, die zwischen Kamera und Raum stehen (Puppenhaus-Ansicht). Dazu die Lichtquellen des Raums.
import { Brush, NY } from './brush.js'
import { INTERIORS } from '../shared/interiors.js'
import { createRng } from '../../omgo-farm/shared/rng.js'
import { M } from './facade.js'

const WALL_H = 44 // 2,75 m
const T = 4 // Wandstärke

function walls(kind, origin, def, colors, door) {
  const W = M(def.w)
  const D = M(def.d)
  const out = {}
  const make = (fn) => {
    const b = new Brush([0, 0, 0])
    fn(b)
    return b.finish()
  }
  const wall = (b) => b.mat(colors.wall, { rough: 0.9 })
  const base = (b) => b.mat(colors.base, { rough: 0.6 })
  out.n = make((b) => {
    b.box(-T, 0, -T, W + T, WALL_H, 0, wall(b), { gao: 0.7, gaoH: 6 })
    b.box(0, 0, 0, W, 5, 1, base(b))
    // Fenster
    const glass = b.mat('#9fc0d4', { rough: 0.05, group: 'glass', lit: 0 })
    const frame = b.mat('#e8e4da', { rough: 0.6 })
    const x0 = Math.floor(W * 0.55)
    b.box(x0, 16, 0, x0 + 32, 38, 1, glass)
    b.box(x0 - 2, 14, 0, x0 + 34, 16, 3, frame)
    b.box(x0 + 15, 16, 0, x0 + 17, 38, 2, frame)
    if (kind === 'food') {
      const glow = b.mat('#ffcf5a', { group: 'emissive', lit: 1 })
      b.box(W / 2 - 40, 34, 0, W / 2 + 40, 42, 1, glow)
    }
  })
  out.s = make((b) => {
    const dx = M(door) - 10
    b.box(-T, 0, D, dx, WALL_H, D + T, wall(b), { gao: 0.7, gaoH: 6 })
    b.box(dx + 20, 0, D, W + T, WALL_H, D + T, wall(b), { gao: 0.7, gaoH: 6 })
    b.box(dx, 36, D, dx + 20, WALL_H, D + T, wall(b))
    const fr = b.mat('#3a2e26', { rough: 0.6 })
    b.box(dx - 2, 0, D - 1, dx, 37, D + T + 1, fr)
    b.box(dx + 20, 0, D - 1, dx + 22, 37, D + T + 1, fr)
    b.box(dx - 2, 36, D - 1, dx + 22, 38, D + T + 1, fr)
  })
  out.w = make((b) => {
    b.box(-T, 0, 0, 0, WALL_H, D, wall(b), { gao: 0.7, gaoH: 6 })
    b.box(0, 0, 0, 1, 5, D, base(b))
  })
  out.e = make((b) => {
    b.box(W, 0, 0, W + T, WALL_H, D, wall(b), { gao: 0.7, gaoH: 6 })
    b.box(W - 1, 0, 0, W, 5, D, base(b))
  })
  return out
}

function home(b, def) {
  const W = M(def.w)
  const D = M(def.d)
  const wood = [
    b.mat('#8a6446', { rough: 0.7 }),
    b.mat('#7c583c', { rough: 0.7 }),
    b.mat('#966f4e', { rough: 0.7 }),
  ]
  for (let z = 0; z < D; z += 6) b.quad(1, 1, 0, z, 0, Math.min(D, z + 6), W, wood[(z / 6) % 3])
  const frame = b.mat('#4a3628', { rough: 0.6 })
  const sheet = b.mat('#e8e4da', { rough: 0.85 })
  const blanket = b.mat('#7a2e3a', { rough: 0.9 })
  // Bett (Nordwestecke)
  b.box(6, 0, 4, 38, 7, 36, frame, { gao: 0.6, gaoH: 3 })
  b.box(7, 7, 5, 37, 10, 35, sheet)
  b.box(7, 10, 13, 37, 11, 35, blanket)
  b.box(10, 10, 6, 34, 13, 11, sheet)
  b.box(6, 7, 3, 38, 18, 5, frame)
  // Nachttisch + Lampe
  b.box(40, 0, 5, 48, 8, 12, frame)
  b.box(42, 8, 7, 46, 14, 11, b.mat('#ffd9a0', { group: 'emissive' }))
  // Teppich
  b.quad(1, 1, 0.1, 50, 48, 96, 112, b.mat('#2d4f6a', { rough: 1 }))
  // Sofa (blickt nach Süden) und Couchtisch
  const sofa = b.mat('#5a6a52', { rough: 0.95 })
  b.box(52, 0, 8, 108, 7, 22, sofa, { gao: 0.6, gaoH: 3 })
  b.box(52, 7, 8, 108, 16, 12, sofa)
  b.box(48, 0, 8, 52, 11, 22, sofa)
  b.box(108, 0, 8, 112, 11, 22, sofa)
  b.box(66, 0, 34, 94, 7, 48, frame)
  // Fernseher an der Südwand-Seite (Bildschirm leuchtet)
  b.box(64, 0, 80, 96, 8, 88, frame)
  b.box(66, 8, 84, 94, 26, 86, b.mat('#18191c', { rough: 0.3 }))
  b.box(67, 9, 83, 93, 25, 84, b.mat('#3f5f8f', { group: 'emissive', lit: 0 }))
  // Küchenzeile an der Ostwand
  const counter = b.mat('#d8d2c4', { rough: 0.5 })
  b.box(W - 12, 0, 30, W, 14, 80, b.mat('#6f5a48', { rough: 0.7 }))
  b.box(W - 13, 14, 29, W, 15, 81, counter)
  b.box(W - 10, 14, 44, W - 3, 15, 56, b.mat('#8d9196', { rough: 0.3, metal: 0.8 }))
  b.box(W - 12, 0, 84, W, 30, 96, b.mat('#e9e7e2', { rough: 0.35 }))
}

/** Produktionsgeräte im Apartment (an der Westwand, je eigener Puffer – sichtbar, sobald gekauft) */
function equipment() {
  const make = (fn) => {
    const b = new Brush([0, 0, 0])
    fn(b)
    return b.finish()
  }
  const steel = (b) => b.mat('#8d9196', { rough: 0.35, metal: 0.8 })
  const dark = (b) => b.mat('#2a2c30', { rough: 0.5, metal: 0.4 })
  return {
    mixer: make((b) => {
      // Edelstahltisch, Mischtrommel, Waage, leuchtendes Bedienfeld
      b.box(2, 13, 52, 20, 14, 76, steel(b), { gao: 0.6, gaoH: 3 })
      for (const [x, z] of [
        [2, 52],
        [18, 52],
        [2, 74],
        [18, 74],
      ])
        b.box(x, 0, z, x + 2, 13, z + 2, dark(b))
      b.box(4, 14, 56, 14, 26, 66, steel(b))
      b.box(5, 26, 57, 13, 28, 65, dark(b))
      b.box(14, 14, 58, 18, 20, 64, dark(b))
      b.box(15, 18, 64, 17, 20, 65, b.mat('#5aff9a', { group: 'emissive', lit: 1 }))
      b.box(6, 14, 68, 14, 16, 74, b.mat('#d8d2c4', { rough: 0.4 }))
      b.box(3, 14, 69, 5, 18, 72, b.mat('#3f8f4a', { rough: 0.6 }))
    }),
    packer: make((b) => {
      // Holztisch mit Tütchen, Rolle, Lampe
      const wood = b.mat('#7a5436', { rough: 0.6 })
      b.box(2, 12, 82, 18, 13, 100, wood, { gao: 0.6, gaoH: 3 })
      for (const [x, z] of [
        [2, 82],
        [16, 82],
        [2, 98],
        [16, 98],
      ])
        b.box(x, 0, z, x + 2, 12, z + 2, dark(b))
      const bag = b.mat('#e8e2d6', { rough: 0.5 })
      for (let n = 0; n < 6; n++) {
        const x = 5 + (n % 3) * 3
        const z = 85 + Math.floor(n / 3) * 3
        b.box(x, 13, z, x + 2, 14, z + 2, bag)
      }
      b.box(5, 13, 92, 13, 17, 97, b.mat('#2d6b9a', { rough: 0.6 }))
      b.box(14, 13, 92, 16, 22, 94, dark(b))
      b.box(12, 22, 90, 17, 24, 95, b.mat('#ffd9a0', { group: 'emissive', lit: 1 }))
    }),
  }
}

function food(b, def, rng, pawn = false) {
  const W = M(def.w)
  const D = M(def.d)
  const tiles = [b.mat('#e6e2da', { rough: 0.35 }), b.mat('#2a2b2f', { rough: 0.35 })]
  for (let x = 0; x < W; x += 8)
    for (let z = 0; z < D; z += 8)
      b.quad(1, 1, 0, z, x, Math.min(D, z + 8), Math.min(W, x + 8), tiles[((x + z) / 8) % 2])
  const wood = b.mat('#7a5436', { rough: 0.6 })
  const dark = b.mat('#25272b', { rough: 0.5, metal: 0.4 })
  const glass = b.mat('#bfe0ea', { rough: 0.05, group: 'glass', lit: 0 })
  // Pfandhaus: Metall, Gold, Holz statt bunter Lebensmittel
  const products = (
    pawn
      ? ['#2a2c30', '#3a3d42', '#c9b26a', '#7a4a2a', '#8d9196', '#5a2a1a', '#1b1c20']
      : ['#c0392b', '#e0a526', '#2d6b9a', '#3f8f4a', '#e8e2d6', '#9b4f9a', '#d96a2a']
  ).map((c) => b.mat(c, { rough: pawn ? 0.4 : 0.6, metal: pawn ? 0.5 : 0 }))
  // Theke mit Kasse und Vitrine
  b.box(32, 0, 38, 144, 16, 48, wood, { gao: 0.6, gaoH: 4 })
  b.box(31, 16, 37, 145, 17, 49, b.mat('#d8d2c4', { rough: 0.4 }))
  b.box(100, 17, 40, 112, 24, 46, dark)
  b.box(102, 24, 41, 110, 28, 43, b.mat('#5aff9a', { group: 'emissive', lit: 1 }))
  b.box(44, 17, 40, 84, 27, 47, glass)
  for (let x = 46; x < 82; x += 6)
    b.box(x, 18, 42, x + 4, 21, 45, products[Math.floor(rng() * products.length)])
  // Regale an der Rückwand (drei Böden mit Waren)
  for (let lvl = 0; lvl < 3; lvl++) {
    const y = 6 + lvl * 11
    b.box(8, y, 1, W - 8, y + 1, 10, wood)
    for (let x = 10; x < W - 10; x += 5 + Math.floor(rng() * 3)) {
      const h = 4 + Math.floor(rng() * 5)
      b.box(x, y + 1, 3, x + 4, y + 1 + h, 9, products[Math.floor(rng() * products.length)])
    }
  }
  b.box(8, 0, 1, W - 8, 6, 10, wood)
  // Pfandhaus: Waffenwand statt Kühlschränken
  if (pawn) {
    b.box(1, 6, 18, 3, 38, D - 30, b.mat('#3a2e26', { rough: 0.7 }))
    for (let z = 22; z + 10 <= D - 32; z += 12) {
      b.box(3, 24, z, 4, 26, z + 8, products[0])
      b.box(3, 14, z + 2, 4, 20, z + 4, products[3])
    }
  }
  // Kühlschränke an der Westwand (leuchten)
  for (let z = 20; !pawn && z + 22 <= D - 30; z += 24) {
    b.box(1, 0, z, 12, 36, z + 22, dark)
    b.box(12, 3, z + 1, 13, 34, z + 21, b.mat('#e8f6ff', { group: 'emissive' }))
  }
  // Freistehendes Regal
  for (const x of [W - 40, W - 24]) {
    b.box(x, 0, 64, x + 8, 30, 104, wood, { gao: 0.6, gaoH: 4 })
    for (let z = 66; z < 102; z += 5)
      for (const y of [8, 18])
        b.box(x - 2, y, z, x, y + 5, z + 4, products[Math.floor(rng() * products.length)])
  }
}

/** Schalterhalle: Marmorboden, Schalter mit Glas, Säulen, Messinglampen, runde Tresortür in der Nordwand */
function bank(b, def) {
  const W = M(def.w)
  const D = M(def.d)
  const marble = [b.mat('#e9e5dc', { rough: 0.15 }), b.mat('#c9c3b6', { rough: 0.15 })]
  for (let x = 0; x < W; x += 16)
    for (let z = 0; z < D; z += 16)
      b.quad(1, 1, 0, z, x, Math.min(D, z + 16), Math.min(W, x + 16), marble[((x + z) / 16) % 2])
  // Teppichläufer von der Tür zum Schalter
  b.quad(1, 1, 0.1, 80, W / 2 - 16, D, W / 2 + 16, b.mat('#7a1f2b', { rough: 1 }))
  const wood = b.mat('#4a2e1e', { rough: 0.45 })
  const brass = b.mat('#c9a24a', { rough: 0.25, metal: 0.9 })
  const glass = b.mat('#cfe6ee', { rough: 0.05, group: 'glass', lit: 0 })
  // Schalter über fast die ganze Breite (Durchgang rechts zum Tresor)
  b.box(24, 0, 56, W - 40, 18, 68, wood, { gao: 0.6, gaoH: 4 })
  b.box(23, 18, 55, W - 39, 19, 69, b.mat('#2b2b2e', { rough: 0.3 }))
  b.box(24, 19, 60, W - 40, 34, 61, glass)
  for (let x = 24; x <= W - 40; x += 32) b.box(x, 19, 59, x + 1, 36, 62, brass)
  // Säulen
  for (const x of [40, W - 40])
    for (const z of [100, 150]) {
      b.box(x - 5, 0, z - 5, x + 5, 44, z + 5, b.mat('#ddd6c8', { rough: 0.3 }), {
        gao: 0.5,
        gaoH: 6,
      })
      b.box(x - 6, 0, z - 6, x + 6, 2, z + 6, brass)
    }
  // Tresor: Rahmen, runde Tür aus Stahlringen, Griffrad
  const steel = b.mat('#8d9196', { rough: 0.3, metal: 0.85 })
  const dark = b.mat('#3a3d42', { rough: 0.4, metal: 0.6 })
  const cx = W / 2
  b.box(cx - 30, 0, 1, cx + 30, 42, 4, dark)
  for (let r = 20; r > 4; r -= 4)
    for (let y = -r; y <= r; y += 2) {
      const w = Math.round(Math.sqrt(r * r - y * y))
      b.box(cx - w, 21 + y, 4, cx + w, 22 + y, 4 + (24 - r) / 4, r % 8 === 0 ? steel : dark)
    }
  b.box(cx - 1, 12, 9, cx + 1, 30, 10, brass)
  b.box(cx - 9, 20, 9, cx + 9, 22, 10, brass)
  // Wartebänke und Pflanzen
  for (const x of [20, W - 36]) b.box(x, 0, 140, x + 16, 7, 150, wood)
  b.box(8, 0, 170, 18, 6, 180, b.mat('#6f5a48', { rough: 0.7 }))
  b.box(9, 6, 171, 17, 18, 179, b.mat('#3f7a3a', { rough: 0.9 }))
}

/**
 * Innenraum bauen (Geometrie lokal ab der Raumecke; die Darstellung setzt die Gruppe auf origin).
 * Rückgabe: { room, walls, lights, equip } – Lichter in Weltkoordinaten, equip = Geräte (nur Apartment)
 */
export function buildInterior(kind, origin) {
  const def = INTERIORS[kind]
  const rng = createRng(kind === 'home' ? 11 : kind === 'pawn' ? 37 : kind === 'bank' ? 41 : 23)
  const b = new Brush([0, 0, 0])
  const colors =
    kind === 'home'
      ? { wall: '#b9a58c', base: '#5a4636' }
      : kind === 'pawn'
        ? { wall: '#8a7f6e', base: '#2a2420' }
        : kind === 'bank'
          ? { wall: '#cfc8b8', base: '#4a2e1e' }
          : { wall: '#d9d4c7', base: '#2a2b2f' }
  if (kind === 'home') home(b, def)
  else if (kind === 'bank') bank(b, def)
  else food(b, def, rng, kind === 'pawn')
  const doorX = def.spots.find((s) => s.id === 'door').x
  const lights =
    kind === 'bank'
      ? [3, 8, 13].map((x) => ({
          x: origin[0] + x,
          y: 2.6,
          z: origin[2] + 6,
          color: '#ffe2b0',
          i: 0.9,
          range: 10,
          kind: 'lamp',
        }))
      : kind === 'home'
        ? [
            {
              x: origin[0] + 2.8,
              y: 1.6,
              z: origin[2] + 0.6,
              color: '#ffd9a0',
              i: 0.8,
              range: 7,
              kind: 'lamp',
            },
            {
              x: origin[0] + 5,
              y: 2.4,
              z: origin[2] + 4,
              color: '#ffe8c8',
              i: 0.7,
              range: 8,
              kind: 'lamp',
            },
          ]
        : [
            {
              x: origin[0] + 3,
              y: 2.6,
              z: origin[2] + 3,
              color: '#eef6ff',
              i: 0.9,
              range: 9,
              kind: 'lamp',
            },
            {
              x: origin[0] + 8,
              y: 2.6,
              z: origin[2] + 5,
              color: '#eef6ff',
              i: 0.9,
              range: 9,
              kind: 'lamp',
            },
          ]
  return {
    room: b.finish(),
    walls: walls(kind, origin, def, colors, doorX),
    lights,
    equip: kind === 'home' ? equipment() : null,
  }
}

export { NY }
