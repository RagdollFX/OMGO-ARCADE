// Spielfiguren in Detailstufe 2 (1/32 m). Eine Figur besteht aus zehn Teilen mit eigenem Drehpunkt, damit die
// Animationen (client/character.js) Hüfte, Rumpf, Kopf, Ober-/Unterarme und Ober-/Unterschenkel bewegen können.
//
// Rig-Format: { parts: { name: { model, pos, parent } }, meta }
//   pos    Lage des Drehpunkts relativ zum Drehpunkt des Elternteils (Voxel), Figur steht mit den Füßen auf y = 0
//   parent Elternteil (fehlt = Wurzel)
// Größe ≈ 1,78 m. Kleidung und Aussehen kommen aus einem Outfit (später über Läden änderbar, NPCs variieren es).
import { VoxelModel, GLOSS, METAL } from '../../omgo-farm/voxel/model.js'
import { shade } from '../../omgo-farm/voxel/colors.js'
import { hash3 } from '../../omgo-farm/shared/rng.js'
import { weaponModel } from './weapons.js'

export const OUTFITS = {
  player: {
    skin: '#c48d68',
    hair: '#231a16',
    hairStyle: 'fade',
    top: '#2a2e35',
    topStyle: 'hoodie',
    accent: '#d6a224',
    pants: '#2e4560',
    shoes: '#e6e3dc',
    sole: '#2b2b2e',
    chain: true,
  },
  // Passanten (npc0 … npc7) und Verkäufer – Hauttöne, Frisuren und Kleidung gemischt
  npc0: {
    skin: '#f0c8a8',
    hair: '#6b4a2e',
    hairStyle: 'short',
    top: '#8a2f3a',
    topStyle: 'tee',
    accent: '#8a2f3a',
    pants: '#3b3f46',
    shoes: '#2a2a2e',
    sole: '#e0ddd6',
  },
  npc1: {
    skin: '#8d5a3b',
    hair: '#18120e',
    hairStyle: 'buzz',
    top: '#2f5f7a',
    topStyle: 'hoodie',
    accent: '#e8e4da',
    pants: '#2b2d33',
    shoes: '#e6e3dc',
    sole: '#2b2b2e',
  },
  npc2: {
    skin: '#d9a07a',
    hair: '#c9a25a',
    hairStyle: 'short',
    top: '#e6e0d2',
    topStyle: 'tee',
    accent: '#e6e0d2',
    pants: '#4a6a8a',
    shoes: '#7a4a2e',
    sole: '#2b2b2e',
  },
  npc3: {
    skin: '#5e3a26',
    hair: '#100c0a',
    hairStyle: 'bald',
    top: '#3f5a3a',
    topStyle: 'jacket',
    accent: '#d8d2c4',
    pants: '#4a3c30',
    shoes: '#1d1d20',
    sole: '#1d1d20',
  },
  npc4: {
    skin: '#c48d68',
    hair: '#3a2418',
    hairStyle: 'short',
    top: '#c9852a',
    topStyle: 'tee',
    accent: '#c9852a',
    pants: '#2e4560',
    shoes: '#e6e3dc',
    sole: '#2b2b2e',
  },
  npc5: {
    skin: '#f1d0b5',
    hair: '#8a8a8a',
    hairStyle: 'fade',
    top: '#3a3a44',
    topStyle: 'jacket',
    accent: '#9a2f2f',
    pants: '#2a2a30',
    shoes: '#3a2418',
    sole: '#1d1d20',
  },
  npc6: {
    skin: '#a8714e',
    hair: '#2a1a12',
    hairStyle: 'short',
    top: '#7a3f7a',
    topStyle: 'hoodie',
    accent: '#ffd23f',
    pants: '#5a5a62',
    shoes: '#c03a3a',
    sole: '#e0ddd6',
  },
  npc7: {
    skin: '#e2b08c',
    hair: '#5a2a1a',
    hairStyle: 'buzz',
    top: '#2a4a3a',
    topStyle: 'tee',
    accent: '#2a4a3a',
    pants: '#8a7a5a',
    shoes: '#4a4a52',
    sole: '#1d1d20',
  },
  clerk: {
    skin: '#d9a07a',
    hair: '#231a16',
    hairStyle: 'short',
    top: '#b8222b',
    topStyle: 'jacket',
    accent: '#e8e4da',
    pants: '#2b2d33',
    shoes: '#1d1d20',
    sole: '#1d1d20',
  },
  // Bewaffnete (Polizei, SWAT, Gangster): Waffe fest in der rechten Hand
  police: {
    skin: '#d9a07a',
    hair: '#2a1a12',
    hairStyle: 'buzz',
    top: '#22324f',
    topStyle: 'jacket',
    accent: '#cfd6e0',
    pants: '#1c2436',
    shoes: '#141517',
    sole: '#141517',
    cap: '#1a2338',
    badge: true,
    weapon: 'pistol',
  },
  swat: {
    skin: '#a8714e',
    hair: '#141517',
    hairStyle: 'bald',
    top: '#25272b',
    topStyle: 'jacket',
    accent: '#3a3d42',
    pants: '#1d1f22',
    shoes: '#141517',
    sole: '#141517',
    helmet: '#1b1c20',
    weapon: 'smg',
  },
  thug: {
    skin: '#c48d68',
    hair: '#18120e',
    hairStyle: 'buzz',
    top: '#5a1a22',
    topStyle: 'hoodie',
    accent: '#141517',
    pants: '#25272b',
    shoes: '#e6e3dc',
    sole: '#2b2b2e',
    weapon: 'pistol',
  },
  boss: {
    skin: '#8d5a3b',
    hair: '#100c0a',
    hairStyle: 'fade',
    top: '#e6e0d2',
    topStyle: 'jacket',
    accent: '#141517',
    pants: '#e6e0d2',
    shoes: '#5a2a1a',
    sole: '#1d1d20',
    chain: true,
    weapon: 'smg',
  },
}

// Maße (Voxel à 1/32 m)
const J = {
  hipY: 26, // Hüftgelenk (Füße stehen genau auf y = 0)
  waistY: 27,
  neckY: 46,
  shoulderY: 43,
  shoulderX: 8,
  hipX: 3.5,
  thigh: 13,
  shin: 12,
  upper: 9,
  fore: 10,
}

function pals(m, base, n = 3) {
  return [m.pal(shade(base, 1.12)), m.pal(base), m.pal(shade(base, 0.82))].slice(0, n)
}

/** Oberschenkel: Ursprung am Hüftgelenk (oben), hängt nach unten */
function thigh(o, side) {
  const m = new VoxelModel(6, J.thigh + 1, 7, { origin: [3, J.thigh + 1, 3.5] })
  const p = pals(m, o.pants)
  m.box(0, 0, 0, 5, J.thigh, 6, (x, y, z) => {
    if ((x === 0 || x === 5) && (z === 0 || z === 6)) return null
    if (x === (side < 0 ? 0 : 5) && z === 3) return p[2] // Seitennaht
    return p[z >= 5 ? 0 : 1]
  })
  return m
}

/** Unterschenkel mit Schuh: Ursprung am Knie */
function shin(o, side) {
  const m = new VoxelModel(6, J.shin + 1, 11, { origin: [3, J.shin + 1, 3.5] })
  const p = pals(m, o.pants)
  const sh = [m.pal(o.shoes, GLOSS), m.pal(shade(o.shoes, 0.85)), m.pal(o.sole)]
  m.box(0, 4, 0, 5, J.shin, 6, (x, y, z) => {
    if ((x === 0 || x === 5) && (z === 0 || z === 6)) return null
    if (y === 4) return p[2] // Saum
    return p[x === (side < 0 ? 0 : 5) && z === 3 ? 2 : 1]
  })
  // Sneaker: Sohle, Schaft, Kappe vorne
  m.box(0, 0, 0, 5, 0, 9, sh[2])
  m.box(0, 1, 0, 5, 3, 8, (x, y, z) =>
    z >= 7 && y === 3 ? null : y === 1 && z > 5 ? sh[1] : sh[0],
  )
  m.box(1, 2, 2, 4, 2, 5, sh[1])
  return m
}

function hips(o) {
  const m = new VoxelModel(13, 6, 8, { origin: [6.5, 2, 4] })
  const p = pals(m, o.pants)
  const belt = m.pal('#1d1d20')
  const buckle = m.pal('#c9b26a', METAL)
  m.box(0, 0, 0, 12, 5, 7, (x, y, z) => {
    if ((x === 0 || x === 12) && (z === 0 || z === 7)) return null
    if (y === 5) return x === 6 && z === 7 ? buckle : belt
    return p[1]
  })
  return m
}

function torso(o) {
  const m = new VoxelModel(16, 20, 10, { origin: [8, 0, 5] })
  const t = pals(m, o.top)
  const acc = m.pal(o.accent)
  const string = m.pal('#d8d4cc')
  const chain = m.pal('#d9b44a', METAL)
  // Rumpf: verjüngt zur Taille, Schultern abgerundet
  m.box(1, 0, 1, 14, 18, 8, (x, y, z) => {
    const waist = y < 4 ? 1 : 0
    if (x < 1 + waist || x > 14 - waist) return null
    if (y >= 17 && (x <= 2 || x >= 13)) return null
    if ((x === 1 || x === 14) && (z === 1 || z === 8)) return null
    if (o.topStyle === 'hoodie') {
      if (y <= 1) return t[2] // Bund
      if (z === 8 && y >= 4 && y <= 8 && x >= 4 && x <= 11)
        return y === 8 || x === 4 || x === 11 ? t[2] : t[1] // Bauchtasche
      if (z === 8 && x === 7 && y >= 11 && y <= 16) return t[0]
    }
    return t[z === 8 ? 1 : z === 1 ? 2 : 1]
  })
  if (o.topStyle === 'jacket') {
    const shirt = m.pal(o.accent)
    m.box(6, 4, 8, 9, 16, 8, shirt)
    m.box(4, 15, 8, 11, 17, 8, t[2]) // Kragen
  }
  if (o.topStyle === 'hoodie') {
    // Kapuze im Nacken, Kordeln, Akzentstreifen
    m.box(4, 15, 0, 11, 19, 2, t[2])
    m.box(5, 18, 1, 10, 19, 3, t[0])
    m.box(6, 12, 9, 6, 15, 9, string)
    m.box(9, 12, 9, 9, 15, 9, string)
    m.box(1, 10, 3, 1, 12, 6, acc)
    m.box(14, 10, 3, 14, 12, 6, acc)
  }
  if (o.badge) {
    const gold = m.pal('#d9b44a', METAL)
    m.box(10, 13, 9, 11, 14, 9, gold)
  }
  if (o.chain) {
    for (let x = 5; x <= 10; x++)
      m.set(x, x === 5 || x === 10 ? 17 : x === 6 || x === 9 ? 16 : 15, 9, chain)
  }
  return m
}

function head(o) {
  const m = new VoxelModel(12, 14, 12, { origin: [6, 0, 6] })
  const s = pals(m, o.skin)
  const hair = pals(m, o.hair)
  const eye = m.pal('#1a1716')
  const white = m.pal('#ece7df')
  const brow = m.pal(shade(o.hair, 0.8))
  const lip = m.pal(shade(o.skin, 0.78))
  // Hals
  m.box(4, 0, 4, 7, 2, 7, s[2])
  // Kopf 9 × 10 × 9 mit abgerundeten Kanten
  const x0 = 1
  const x1 = 10
  const y0 = 2
  const y1 = 11
  const z0 = 1
  const z1 = 10
  m.box(x0, y0, z0, x1, y1, z1, (x, y, z) => {
    const ex = Math.min(x - x0, x1 - x)
    const ey = Math.min(y - y0, y1 - y)
    const ez = Math.min(z - z0, z1 - z)
    if ((ex === 0 && ez === 0) || (ey === 0 && (ex === 0 || ez === 0))) return null
    // Haare
    const style = o.hairStyle
    if (style !== 'bald') {
      if (y >= y1 - 1 && !(style === 'fade' && ex === 0)) return hair[(hash3(x, y, z) * 3) | 0]
      if (z <= z0 + 2 && y >= y0 + 4) return hair[(hash3(x, y, z) * 3) | 0]
      if (ex === 0 && y >= y0 + 6 && z <= z0 + 6) return style === 'fade' ? hair[2] : hair[1]
      if (y === y1 - 2 && z >= z1 - 1 && style !== 'buzz') return hair[0]
    }
    return s[ez === 0 && z === z1 ? 1 : ex === 0 ? 2 : 1]
  })
  // Polizeimütze bzw. Helm
  if (o.cap) {
    const cap = m.pal(o.cap)
    m.box(x0, y1 - 1, z0, x1, y1 + 1, z1, cap)
    m.box(x0 + 1, y1 - 1, z1 + 1, x1 - 1, y1 - 1, z1 + 1, m.pal('#101114', GLOSS)) // Schirm
  }
  if (o.helmet) {
    const hel = m.pal(o.helmet, GLOSS)
    m.box(x0 - 1, y1 - 3, z0 - 1, x1 + 1, y1 + 1, z1, hel)
    m.box(x0, y0 + 6, z1, x1, y0 + 7, z1 + 1, m.pal('#3a3d42', METAL)) // Visierkante
  }
  // Gesicht (vorne z = z1)
  const fz = z1
  m.set(3, 6, fz, white).set(4, 6, fz, eye)
  m.set(7, 6, fz, eye).set(8, 6, fz, white)
  m.box(3, 7, fz, 4, 7, fz, brow).box(7, 7, fz, 8, 7, fz, brow)
  m.set(5, 5, fz + 1, s[0]).set(6, 5, fz + 1, s[0]) // Nase
  m.box(5, 3, fz, 6, 3, fz, lip)
  // Ohren
  m.box(x0 - 1, 5, 5, x0 - 1, 6, 6, s[2])
  m.box(x1 + 1, 5, 5, x1 + 1, 6, 6, s[2])
  return m
}

/** Oberarm: Ursprung an der Schulter */
function upperArm(o) {
  const m = new VoxelModel(5, J.upper + 1, 5, { origin: [2.5, J.upper + 1, 2.5] })
  const t = pals(m, o.top)
  m.box(0, 0, 0, 4, J.upper, 4, (x, y, z) =>
    (x === 0 || x === 4) && (z === 0 || z === 4) ? null : t[z === 4 ? 0 : 1],
  )
  return m
}

/** Unterarm mit Hand: Ursprung am Ellbogen */
function foreArm(o) {
  const m = new VoxelModel(5, J.fore + 1, 5, { origin: [2.5, J.fore + 1, 2.5] })
  const t = pals(m, o.top)
  const s = pals(m, o.skin)
  m.box(0, 3, 0, 4, J.fore, 4, (x, y, z) => {
    if ((x === 0 || x === 4) && (z === 0 || z === 4)) return null
    if (y === 3 || y === 4) return t[2] // Bündchen
    return t[1]
  })
  m.box(1, 0, 1, 3, 2, 3, (x, y) => s[y === 0 ? 2 : 1])
  m.box(1, 1, 3, 2, 2, 3, s[0]) // Daumen
  return m
}

/**
 * Gang-Outfit (eigene Gang und KI-Gangs): Farbe der Gang an Oberteil bzw. Mütze, zwei Stile
 * (0 Straße: Hoodie in Gangfarbe, 1 schwer: dunkle Jacke mit Akzent und Mütze). armed: Waffe in der Hand
 * (Stil 0 Pistole, Stil 1 Maschinenpistole). Schlüssel: char:gang:<farbe ohne #>:<stil>:<bewaffnet 0/1>
 */
export function gangOutfit(hex, style = 0, armed = true) {
  const c =
    '#' +
    String(hex)
      .replace(/[^0-9a-f]/gi, '')
      .slice(0, 6)
      .padEnd(6, '0')
  const skins = ['#c48d68', '#8d5a3b', '#e2b08c', '#5e3a26', '#d9a07a']
  const skin = skins[parseInt(c.slice(1, 3), 16) % skins.length]
  const o =
    Number(style) === 1
      ? {
          skin,
          hair: '#100c0a',
          hairStyle: 'buzz',
          top: '#1d1f22',
          topStyle: 'jacket',
          accent: c,
          pants: '#2b2d33',
          shoes: '#141517',
          sole: '#141517',
          cap: c,
          chain: true,
        }
      : {
          skin,
          hair: '#18120e',
          hairStyle: 'fade',
          top: c,
          topStyle: 'hoodie',
          accent: '#141517',
          pants: '#25272b',
          shoes: '#e6e3dc',
          sole: '#2b2b2e',
        }
  if (armed) o.weapon = Number(style) === 1 ? 'smg' : 'pistol'
  return o
}

/** Rig einer Figur aus einem Outfit */
export function buildCharacter(o) {
  return {
    parts: {
      hips: { model: hips(o), pos: [0, J.hipY, 0] },
      torso: { model: torso(o), pos: [0, J.waistY - J.hipY, 0], parent: 'hips' },
      head: { model: head(o), pos: [0, J.neckY - J.waistY - 1, 0.5], parent: 'torso' },
      armL: { model: upperArm(o), pos: [J.shoulderX, J.shoulderY - J.waistY, 0], parent: 'torso' },
      armR: { model: upperArm(o), pos: [-J.shoulderX, J.shoulderY - J.waistY, 0], parent: 'torso' },
      foreL: { model: foreArm(o), pos: [0, -J.upper, 0], parent: 'armL' },
      foreR: { model: foreArm(o), pos: [0, -J.upper, 0], parent: 'armR' },
      thighL: { model: thigh(o, 1), pos: [J.hipX, 0, 0], parent: 'hips' },
      thighR: { model: thigh(o, -1), pos: [-J.hipX, 0, 0], parent: 'hips' },
      shinL: { model: shin(o, 1), pos: [0, -J.thigh, 0], parent: 'thighL' },
      shinR: { model: shin(o, -1), pos: [0, -J.thigh, 0], parent: 'thighR' },
      ...(o.weapon
        ? { weapon: { model: weaponModel(o.weapon), pos: [0, -J.fore + 1, 0], parent: 'foreR' } }
        : {}),
    },
    meta: { joints: J, height: 57 },
  }
}
