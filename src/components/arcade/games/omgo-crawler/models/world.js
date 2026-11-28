// OMGO CRAWLER: Voxel-Modelle für Level, Deko, Pflanzen und Tiere.
//   Level (Kante 1/16 m): Mauerflächen (4 Varianten), Bodenplatten (4), Deckenplatten (2)
//   Deko (Kante 1/32 m): Fackelhalter, Fass, Kiste, Knochenhaufen, Schädel, Kerzen, Kette, Käfig, Fleischerhaken,
//                        Sack, Spinnennetz, Tor
//   Pflanzen: Leuchtpilze, Farn, Moos, Wurzeln (SWAY = schwingt)
//   Tiere: Ratte, Fledermaus (Körper + 2 Flügel), Spinne
// Jede Funktion liefert ein VoxelModel; Material-Satz steht in model.meta.set.
import { VoxelModel, GLOSS, GLOW, METAL, FLAME, SWAY } from '../voxels.js'
import { createRng } from '../dungeon.js'
import { hash3, noise3 } from '../../omgo-farm/shared/rng.js'
import { shade } from '../../omgo-farm/voxel/colors.js'

export const LEVEL_VOXEL = 1 / 16
export const PROP_VOXEL = 1 / 32

const STONE = ['#536482', '#384663', '#676b82', '#343f56', '#4d5067', '#455671']
const MORTAR = '#1e1a22'

const tag = (m, set, extra = {}) => ((m.meta = { set, ...extra }), m)

// ---------- Level ----------
/**
 * Mauerfläche: 40 × 52 × 6 Voxel. Vorderkante (z = 5) liegt auf der Zellgrenze, Ziegel stehen teils vor.
 * flat: Fern-Variante ohne Relief (gleiche Ziegel und Farben, nur ein Bruchteil der Dreiecke)
 */
export function wallFace(variant, flat = false) {
  const rng = createRng(100 + variant * 13)
  const m = new VoxelModel(40, 52, 7, { origin: [0, 0, 5] })
  m.box(0, 0, 0, 39, 51, flat ? 4 : 2, m.pal(MORTAR))
  let y = 0
  let row = 0
  while (y < 52) {
    const h = 6 + Math.floor(rng() * 4)
    let x = row % 2 ? -Math.floor(rng() * 5) - 2 : 0
    while (x < 40) {
      const w = 9 + Math.floor(rng() * 9)
      const hex = STONE[Math.floor(rng() * STONE.length)]
      let k = 0.82 + rng() * 0.3
      // Moos und Schmutz unten, Wasserspuren
      let color = shade(hex, k)
      if (variant === 1 && y < 14 + rng() * 10 && rng() < 0.6) color = rng() < 0.5 ? '#3d5232' : '#4a6238'
      let front = rng() < 0.12 ? 5 : rng() < 0.1 ? 3 : 4 // vorstehend / abgebrochen / normal
      let missing = variant === 2 && rng() < 0.08
      const chip = rng() < 0.4
      if (flat) (front = 4), (missing = false)
      if (!missing) {
        const c = m.pal(color)
        m.box(Math.max(0, x), y, 2, Math.min(39, x + w - 2), Math.min(51, y + h - 2), front, c)
        m.box(Math.max(0, x + 1), Math.min(51, y + h - 2), front, Math.min(39, x + w - 3), Math.min(51, y + h - 2), front, m.pal(shade(color, 1.16)))
        // abgeschlagene Kanten
        if (chip && !flat) m.box(Math.max(0, x), y + h - 2, front, Math.max(0, x) + 1, y + h - 2, front, 0)
      }
      x += w
    }
    y += h
    row++
  }
  // Risse
  if (variant === 2 && !flat) {
    for (let c = 0; c < 4; c++) {
      let cx = Math.floor(rng() * 40)
      let cy = 20 + Math.floor(rng() * 30)
      for (let s = 0; s < 18; s++) {
        for (let z = 3; z <= 5; z++) m.set(cx, cy, z, 0)
        cx += Math.floor(rng() * 3) - 1
        cy -= 1
      }
    }
  }
  // Blut: Schmierspuren und Handabdruck
  if (variant === 3) {
    const blood = [m.pal('#5e070d', GLOSS), m.pal('#7a0b12', GLOSS), m.pal('#3e0408', GLOSS)]
    for (let s = 0; s < 6; s++) {
      const sx = 6 + Math.floor(rng() * 28)
      const sy = 14 + Math.floor(rng() * 26)
      const len = 6 + Math.floor(rng() * 16)
      for (let i = 0; i < len; i++) {
        const xx = sx + Math.round(Math.sin(i * 0.3 + s) * 1.5)
        const yy = sy - i
        for (let w = 0; w < 2; w++) for (let z = 6; z >= 0; z--) if (m.get(xx + w, yy, z)) (m.set(xx + w, yy, z, blood[(i + w) % 3]), (z = -1))
      }
    }
  }
  // Grünliche Feuchte unten (alle)
  if (!flat) m.recolor((x, yy, z, c) => (yy < 3 && hash3(x, yy, z, variant) < 0.35 ? m.pal('#2b3326') : null))
  return tag(m, 'stone')
}

// Upper gallery. A recessed lancet has a carved stone reveal, paired lights
// and leaded glass. Dimensions also drive the projected light in post.js.
export function gallery(windowed) {
  const m = wallFace(windowed ? 0 : 1, true)
  const trim = m.pal('#808697'), shadow = m.pal('#454558')
  const lead = m.pal('#2e3448', METAL)
  for (let y = 0; y < 52; y++) {
    for (let x = 0; x < 40; x++) {
      const offset = Math.abs(x - 19.5)
      const edge = Math.min(12, (47 - y) * 0.72)
      if (windowed && y >= 4 && offset < edge + 2 && edge >= 0) {
        const rim = offset >= edge || y < 6
        const bar = offset < 1 || y === 19 || y === 32 || (y > 29 && Math.abs(offset - (42 - y) * 0.48) < 1)
        if (rim) m.box(x,y,4,x,y,6, (y % 7 === 0) ? shadow : trim)
        else {
          m.box(x,y,0,x,y,6,0)
          const glass = y > 33 ? '#a7d9ef' : ((x >> 2) + (y >> 2)) % 3 ? '#658dc1' : '#5379aa'
          m.set(x,y,0,m.pal(glass,GLOW))
          if (bar) m.set(x,y,3,lead)
        }
      }
    }
  }
  m.box(0,0,3,39,1,6,shadow)
  m.box(0,49,3,39,50,6,trim)
  return m
}

// A stepped rib rises from a clustered pier to the crown of each bay.
export function castleRib() {
  const m = new VoxelModel(10,104,24,{origin:[5,0,1]})
  const stone = m.pal('#535772'), edge = m.pal('#8792a3'), band = m.pal('#696e86')
  for (let y=0;y<104;y++) {
    const lift = Math.max(0,(y-65)/38)
    const reach = Math.round(1 + 18 * lift * lift)
    const capital = y < 4 || (y >= 62 && y < 67)
    const width = capital ? 4 : 3
    m.box(5-width,y,reach-1,4+width,y,reach+2, y % 9 === 0 ? band : stone)
    m.box(4,y,reach+2,5,y,reach+3,edge)
  }
  return tag(m,'stone')
}

export function ironChandelier() {
  const m = new VoxelModel(32,38,32,{origin:[16,38,16]})
  const iron=m.pal('#494352',METAL), brass=m.pal('#967554',METAL)
  const wax=m.pal('#d6c6a6'), wick=m.pal('#ffb65b',FLAME)
  m.box(15,24,15,16,37,16,iron)
  for(let i=0;i<24;i++) {
    const point = n => [Math.round(15.5+12*Math.cos(n*Math.PI/12)),5,Math.round(15.5+12*Math.sin(n*Math.PI/12))]
    const a=point(i), b=point(i+1)
    m.line(a,b,brass)
    m.line([a[0],4,a[2]],[b[0],4,b[2]],iron)
    if(i%6===0) m.line(a,[16,25,16],iron)
    if(i%3===0) {
      m.cylinder(a[0],a[2],6,10,1.2,wax)
      m.set(a[0],11,a[2],wick)
    }
  }
  return tag(m,'metal')
}

export function runner() {
  const m = new VoxelModel(24,1,40,{origin:[12,0,20]})
  const red=m.pal('#612332'), worn=m.pal('#482633'), gold=m.pal('#9a7450')
  for(let x=0;x<24;x++) for(let z=0;z<40;z++) {
    const border=x===2 || x===21
    const diamond=Math.abs(x-11.5)+Math.abs(z%20-9.5)===7
    m.set(x,0,z,border||diamond?gold:hash3(x>>1,0,z>>1)<0.24?worn:red)
  }
  return tag(m,'fabric')
}

export function wallTomb() {
  const m = new VoxelModel(30,19,13,{origin:[15,0,0]})
  const stone=m.pal('#51576a'), bevel=m.pal('#818896'), iron=m.pal('#303344',METAL)
  m.box(1,0,0,28,2,11,stone)
  m.box(3,3,1,26,8,9,stone)
  m.box(1,9,0,28,10,11,bevel)
  for (const x of [5,14,23]) m.box(x,4,10,x+1,7,10,iron)
  // A recumbent, hooded effigy carved into the lid.
  m.ellipsoid(6,13,6,3.4,3.4,3.2,bevel)
  m.ellipsoid(13,12,6,5.5,2.6,3.3,stone)
  m.box(16,11,4,24,12,8,stone)
  m.box(10,14,6,18,14,6,bevel)
  return tag(m,'stone')
}

export function heraldicPanel() {
  const m = new VoxelModel(22,38,5,{origin:[11,0,0]})
  const oak=m.pal('#37222b'), velvet=m.pal('#612436'), brass=m.pal('#ba9466',METAL)
  m.box(0,34,1,21,36,3,brass)
  for(let y=1;y<34;y++) {
    const w=Math.min(9,Math.ceil(y*0.72))
    m.box(11-w,y,1,10+w,y,2,velvet)
    m.set(11-w,y,3,oak)
    m.set(10+w,y,3,oak)
  }
  m.box(10,10,3,11,27,3,brass)
  m.box(6,18,3,15,19,3,brass)
  for(let i=0;i<4;i++) m.box(7+i,23+i,3,14-i,23+i,3,brass)
  return tag(m,'fabric')
}

/** Bodenplatte 40 × 4 × 40, Oberkante bei y = 0 */
export function floorTile(variant) {
  const rng = createRng(300 + variant * 7)
  const m = new VoxelModel(40, 4, 40, { origin: [0, 4, 0] })
  m.box(0, 0, 0, 39, 1, 39, m.pal(MORTAR))
  // unregelmäßige Platten
  const cut = [0, 14 + Math.floor(rng() * 10), 40]
  for (let a = 0; a < 2; a++) {
    const cutZ = [0, 12 + Math.floor(rng() * 14), 40]
    for (let b = 0; b < 2; b++) {
      const x0 = cut[a] + 1
      const x1 = cut[a + 1] - 1
      const z0 = cutZ[b] + 1
      const z1 = cutZ[b + 1] - 1
      const hex = shade(STONE[Math.floor(rng() * STONE.length)], 0.8 + rng() * 0.2)
      const top = rng() < 0.7 ? 3 : 2
      m.box(x0, 2, z0, x1 - 1, top, z1 - 1, m.pal(hex))
    }
  }
  if (variant === 1) {
    // Pfütze
    const water = m.pal('#141820', GLOSS)
    m.ellipsoid(14 + rng() * 12, 3, 14 + rng() * 12, 9, 1.2, 7, (x, y, z) => (y === 3 ? 0 : y === 2 ? water : null))
  }
  if (variant === 2) {
    // Kies und Knochensplitter in den Fugen
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(rng() * 40)
      const z = Math.floor(rng() * 40)
      if (!m.get(x, 2, z)) m.set(x, 2, z, m.pal(rng() < 0.3 ? '#d8cfb6' : '#2a2630'))
    }
  }
  if (variant === 3) {
    // alte Blutlache
    const blood = m.pal('#3a0508', GLOSS)
    const bx = 20 + (rng() - 0.5) * 10
    const bz = 20 + (rng() - 0.5) * 10
    m.recolor((x, y, z) => (y >= 2 && Math.hypot(x - bx, z - bz) < 6 + noise3(x * 0.3, 0, z * 0.3, 3) * 6 ? blood : null))
  }
  return tag(m, 'stone')
}

/** Deckenplatte 40 × 4 × 40, Unterkante bei y = 0; Variante 1 mit Holzbalken */
export function ceilingTile(variant) {
  const rng = createRng(500 + variant)
  const m = new VoxelModel(40, 6, 40, { origin: [0, 0, 0] })
  for (let x = 0; x < 40; x += 8)
    for (let z = 0; z < 40; z += 10) {
      const hex = shade(STONE[Math.floor(rng() * STONE.length)], 0.55 + rng() * 0.2)
      m.box(x, 2 + (rng() < 0.3 ? 1 : 0), z, x + 7, 5, z + 9, m.pal(hex))
    }
  m.box(0, 4, 0, 39, 5, 39, m.pal(MORTAR))
  if (variant === 1) {
    const wood = [m.pal('#3e2a1a'), m.pal('#4a3220'), m.pal('#352315')]
    m.box(0, 0, 16, 39, 2, 23, (x, y, z) => wood[(Math.floor(z / 2) + (hash3(x >> 2, 0, z, 9) < 0.3 ? 1 : 0)) % 3])
    for (let x = 4; x < 40; x += 12) m.set(x, 0, 19, m.pal('#6a6e74', METAL))
  }
  return tag(m, 'stone')
}

// ---------- Deko ----------
export function torchBracket() {
  const m = new VoxelModel(10, 22, 12, { origin: [5, 0, 1] })
  const iron = m.pal('#3a3c42', METAL)
  m.box(3, 2, 0, 6, 9, 1, iron) // Wandplatte
  m.line([5, 5, 1], [5, 9, 6], iron)
  m.line([4, 5, 1], [4, 9, 6], iron)
  // Halter-Ring
  m.cylinder(5, 7, 9, 10, 2.2, (x, y, z, t, d) => (d > 0.5 ? iron : null))
  // Holzstab mit Stoffwicklung
  const wood = m.pal('#4a3018')
  m.capsule([5, 5, 6], [5, 17, 7], 1.1, 1.3, wood)
  m.ellipsoid(5, 17.5, 7, 2.2, 2.4, 2.2, (x, y, z) => (hash3(x, y, z) < 0.5 ? m.pal('#1e140c') : m.pal('#3a2414')))
  m.ellipsoid(5, 19, 7, 1.4, 1.2, 1.4, m.pal('#ff9a2a', FLAME))
  return tag(m, 'metal', { flame: [5, 20, 7] })
}

export function barrel(seed = 0) {
  const m = new VoxelModel(20, 26, 20, { origin: [10, 0, 10] })
  const staves = ['#5a3c22', '#4e331c', '#634328']
  m.cylinder(10, 10, 0, 25, 8.2, (x, y, z, t) => {
    const r = 8.2 + Math.sin(t * Math.PI) * 1.4
    const d = Math.hypot(x + 0.5 - 10, z + 0.5 - 10)
    if (d > r) return null
    if (y === 3 || y === 4 || y === 21 || y === 22) return m.pal('#3a3c42', METAL)
    const a = Math.floor(((Math.atan2(z - 10, x - 10) + Math.PI) / (Math.PI * 2)) * 18)
    return m.pal(staves[(a + seed) % 3])
  }, 9.6)
  m.ellipsoid(10, 25.5, 10, 9, 0.6, 9, (x, y, z) => (hash3(x, 0, z, seed) < 0.1 ? m.pal('#6a0a10', GLOSS) : m.pal('#4a3020')))
  return tag(m, 'wood')
}

export function crate(seed = 0) {
  const rng = createRng(seed + 70)
  const m = new VoxelModel(22, 20, 22, { origin: [11, 0, 11] })
  const planks = ['#6a4a2c', '#5c3f24', '#73512f']
  m.box(0, 0, 0, 21, 19, 21, (x, y, z) => {
    const edge = (x <= 1 || x >= 20) + (y <= 1 || y >= 18) + (z <= 1 || z >= 20) >= 2
    if (edge) return m.pal('#3e2a18')
    return m.pal(planks[Math.floor(y / 5 + rng() * 0.3) % 3])
  })
  m.box(2, 2, 2, 19, 17, 19, 0) // hohl
  m.line([1, 1, 21], [20, 18, 21], m.pal('#3e2a18'))
  return tag(m, 'wood')
}

export function skull() {
  const m = new VoxelModel(9, 9, 10, { origin: [4.5, 0, 5] })
  const bone = m.pal('#e3dac2')
  m.ellipsoid(4.5, 5, 5, 4, 4, 4.5, bone)
  m.box(2, 0, 6, 6, 2, 9, bone)
  for (const ex of [2, 5]) m.box(ex, 4, 8, ex + 1, 5, 9, m.pal('#120c0a'))
  m.box(4, 3, 9, 4, 3, 9, m.pal('#120c0a'))
  for (let x = 2; x <= 6; x += 2) m.set(x, 1, 9, 0)
  return tag(m, 'stone')
}

export function bonePile(seed = 0) {
  const rng = createRng(seed + 900)
  const m = new VoxelModel(40, 14, 40, { origin: [20, 0, 20] })
  const bones = [m.pal('#e3dac2'), m.pal('#cfc3a4'), m.pal('#b9ab8a')]
  for (let i = 0; i < 26; i++) {
    const a = [6 + rng() * 28, 1 + rng() * 6 * (1 - i / 30), 6 + rng() * 28]
    const ang = rng() * Math.PI
    const len = 5 + rng() * 9
    const b = [a[0] + Math.cos(ang) * len, a[1] + rng() * 2, a[2] + Math.sin(ang) * len]
    const c = bones[Math.floor(rng() * 3)]
    m.capsule(a, b, 0.8, 0.8, c)
    m.sphere(a[0], a[1], a[2], 1.4, c)
    m.sphere(b[0], b[1], b[2], 1.4, c)
  }
  // ein Schädel obenauf
  m.stamp(skull(), 15, 4, 14)
  return tag(m, 'stone')
}

export function candles(seed = 0) {
  const rng = createRng(seed + 400)
  const m = new VoxelModel(16, 16, 16, { origin: [8, 0, 8] })
  const wax = [m.pal('#e6dcc2', GLOSS), m.pal('#d4c6a4', GLOSS), m.pal('#b5a27e', GLOSS)]
  const flames = []
  for (let i = 0; i < 5; i++) {
    const x = 3 + Math.floor(rng() * 10)
    const z = 3 + Math.floor(rng() * 10)
    const h = 3 + Math.floor(rng() * 9)
    m.cylinder(x, z, 0, h, 1.4, wax[i % 3])
    // Wachsläufer
    m.box(x + 1, Math.max(0, h - 4), z, x + 1, h, z, wax[(i + 1) % 3])
    m.set(x, h + 1, z, m.pal('#201810'))
    m.set(x, h + 2, z, m.pal('#ffcf6a', FLAME))
    flames.push([x, h + 2.5, z])
  }
  // Wachspfütze
  m.ellipsoid(8, 0, 8, 7, 0.6, 7, (x, y, z) => (y === 0 ? wax[1] : null))
  return tag(m, 'organic', { flames })
}

export function chain(length = 40) {
  const m = new VoxelModel(6, length, 6, { origin: [3, length, 3] })
  const iron = m.pal('#4a4c52', METAL)
  const rust = m.pal('#5a3a26', METAL)
  for (let y = 0; y < length; y += 4) {
    const alt = (y / 4) % 2
    for (let k = 0; k < 4; k++) {
      const c = hash3(y, k, 0) < 0.25 ? rust : iron
      if (alt) {
        m.set(3, y + k, 1, c)
        m.set(3, y + k, 4, c)
      } else {
        m.set(1, y + k, 3, c)
        m.set(4, y + k, 3, c)
      }
    }
    if (alt) (m.set(3, y, 2, iron), m.set(3, y, 3, iron))
    else (m.set(2, y, 3, iron), m.set(3, y, 3, iron))
  }
  // Haken am Ende
  m.line([3, 0, 3], [3, 3, 3], iron)
  m.line([3, 0, 3], [3, 1, 5], iron)
  return tag(m, 'metal')
}

export function cage() {
  const m = new VoxelModel(28, 44, 28, { origin: [14, 0, 14] })
  const iron = m.pal('#33353b', METAL)
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2
    const x = 14 + Math.cos(ang) * 12
    const z = 14 + Math.sin(ang) * 12
    m.line([x, 1, z], [14 + Math.cos(ang) * 8, 42, 14 + Math.sin(ang) * 8], iron)
  }
  m.cylinder(14, 14, 0, 1, 13, iron)
  m.cylinder(14, 14, 20, 20, 12.5, (x, y, z, t, d) => (d > 0.9 ? iron : null))
  m.cylinder(14, 14, 42, 43, 8.5, iron)
  // Gefangener: Skelett
  m.stamp(skull(), 10, 2, 9)
  m.capsule([14, 2, 16], [16, 10, 18], 1, 1, m.pal('#d8cfb6'))
  return tag(m, 'metal')
}

export function meatHook() {
  const m = new VoxelModel(14, 56, 14, { origin: [7, 56, 7] })
  const iron = m.pal('#3a3c42', METAL)
  m.line([7, 55, 7], [7, 40, 7], iron)
  m.capsule([7, 40, 7], [7, 35, 9], 0.6, 0.6, iron)
  // Fleischstück: Rippen, Fett, Muskel
  m.blob(7, 22, 7, 6, 13, 4.5, { amp: 0.15, seed: 3 }, (x, y, z, nx, ny, nz, d) => {
    if (d > 0.82) return m.pal(z > 7 ? (y % 4 === 0 ? '#e6dcc2' : '#c84050') : '#e0b98a', GLOSS)
    return m.pal(hash3(x, y, z) < 0.5 ? '#9a1c24' : '#b83440', GLOSS)
  })
  return tag(m, 'organic')
}

export function sack(seed = 0) {
  const m = new VoxelModel(18, 18, 16, { origin: [9, 0, 8] })
  m.blob(9, 7, 8, 8, 7.5, 7, { amp: 0.12, seed }, (x, y, z) => m.pal(hash3(x, y, z, seed) < 0.6 ? '#7a6848' : '#6a5a3c'))
  m.cylinder(9, 8, 13, 16, 2, m.pal('#5a4a30'))
  return tag(m, 'fabric')
}

export function cobweb() {
  const m = new VoxelModel(24, 24, 24, { origin: [0, 24, 0] })
  const silk = m.pal('#d8d8dc', SWAY)
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * (Math.PI / 2)
    m.line([0, 23, 0], [Math.cos(a) * 22, 23 - Math.sin(a) * 4, Math.sin(a) * 22], silk)
    m.line([0, 23, 0], [Math.cos(a) * 18, 4, Math.sin(a) * 18], silk)
  }
  for (let r = 5; r < 20; r += 5) {
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * (Math.PI / 2)
      const a1 = ((i + 1) / 12) * (Math.PI / 2)
      m.line([Math.cos(a0) * r, 23 - (r / 20) * 12, Math.sin(a0) * r], [Math.cos(a1) * r, 23 - (r / 20) * 12, Math.sin(a1) * r], silk)
    }
  }
  return tag(m, 'fabric')
}

// ---------- Pflanzen ----------
export function mushrooms(seed = 0) {
  const rng = createRng(seed + 1300)
  const m = new VoxelModel(22, 20, 22, { origin: [11, 0, 11] })
  const hue = rng() < 0.5 ? ['#5ef0ff', '#2ab8d8'] : ['#9cff6a', '#5ad83a']
  for (let i = 0; i < 6 + Math.floor(rng() * 5); i++) {
    const x = 3 + rng() * 16
    const z = 3 + rng() * 16
    const h = 3 + rng() * 11
    const r = 1.5 + rng() * 3
    m.cylinder(x, z, 0, h, 0.9, m.pal('#d8d0c0'))
    m.ellipsoid(x, h + 0.5, z, r, Math.max(1, r * 0.5), r, (xx, yy, zz, nx, ny) => (ny > 0.1 && hash3(xx, yy, zz) > 0.25 ? m.pal(hue[0], GLOW) : m.pal(hue[1], GLOW)))
    if (r > 2.5) m.set(Math.round(x), Math.round(h - 0.5), Math.round(z), m.pal('#f0e8d8'))
  }
  return tag(m, 'organic')
}

export function fern(seed = 0) {
  const rng = createRng(seed + 1500)
  const m = new VoxelModel(30, 22, 30, { origin: [15, 0, 15], swayBase: 0 })
  const greens = [m.pal('#3e6a2e', SWAY), m.pal('#4f7d36', SWAY), m.pal('#2f5524', SWAY)]
  const fronds = 7 + Math.floor(rng() * 5)
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + rng() * 0.4
    const len = 9 + rng() * 5
    const lift = 8 + rng() * 9
    let px = 15
    let py = 0
    let pz = 15
    for (let s = 1; s <= 12; s++) {
      const t = s / 12
      const nx = 15 + Math.cos(a) * len * t
      const nz = 15 + Math.sin(a) * len * t
      const ny = Math.sin(t * Math.PI * 0.8) * lift
      m.line([px, py, pz], [nx, ny, nz], greens[2])
      // Fiederblättchen
      const leaf = (1 - t) * 3
      for (const side of [-1, 1]) m.line([nx, ny, nz], [nx - Math.sin(a) * leaf * side, ny - 0.5, nz + Math.cos(a) * leaf * side], greens[s % 2])
      px = nx
      py = ny
      pz = nz
    }
  }
  return tag(m, 'organic')
}

export function moss(seed = 0) {
  const m = new VoxelModel(30, 4, 30, { origin: [15, 0, 15] })
  m.blob(15, 0, 15, 13, 3, 11, { amp: 0.35, freq: 0.2, seed }, (x, y, z) => m.pal(hash3(x, y, z, seed) < 0.6 ? '#3d5a2a' : '#4e6e32', y >= 1 ? SWAY : 0))
  return tag(m, 'organic')
}

export function roots(seed = 0) {
  const rng = createRng(seed + 1700)
  const m = new VoxelModel(30, 40, 30, { origin: [15, 40, 15], swayBase: 40 })
  for (let r = 0; r < 6; r++) {
    let p = [10 + rng() * 10, 39, 10 + rng() * 10]
    const len = 12 + rng() * 26
    for (let s = 0; s < len; s += 3) {
      const q = [p[0] + (rng() - 0.5) * 4, p[1] - 3, p[2] + (rng() - 0.5) * 4]
      m.capsule(p, q, 1.2 - s / len, 1.1 - s / len, m.pal(rng() < 0.5 ? '#4a3420' : '#3a2818', SWAY))
      p = q
    }
  }
  return tag(m, 'wood')
}

// ---------- Tiere ----------
export function rat() {
  const m = new VoxelModel(8, 7, 22, { origin: [4, 0, 9] })
  const fur = [m.pal('#4a4036'), m.pal('#3c342c'), m.pal('#5a4e42')]
  m.ellipsoid(4, 3, 9, 3, 2.6, 5.5, (x, y, z) => fur[Math.floor(hash3(x, y, z) * 3)])
  m.ellipsoid(4, 3, 15, 2, 1.8, 2.6, fur[0])
  m.set(4, 3, 17, m.pal('#d88a8a'))
  m.set(3, 4, 15, m.pal('#ff2a2a', GLOW))
  m.set(5, 4, 15, m.pal('#ff2a2a', GLOW))
  m.set(2, 5, 14, m.pal('#c07a7a'))
  m.set(6, 5, 14, m.pal('#c07a7a'))
  m.line([4, 2, 3], [4, 1, 0], m.pal('#c08a80'))
  for (const [x, z] of [[2, 6], [6, 6], [2, 12], [6, 12]]) m.set(x, 0, z, m.pal('#c08a80'))
  return tag(m, 'organic')
}

export function batBody() {
  const m = new VoxelModel(6, 6, 7, { origin: [3, 3, 3.5] })
  m.ellipsoid(3, 3, 3.5, 2, 2.4, 2.6, m.pal('#2a2224'))
  m.set(2, 4, 6, m.pal('#ff3a2a', GLOW))
  m.set(4, 4, 6, m.pal('#ff3a2a', GLOW))
  m.set(2, 5, 4, m.pal('#3a2e30'))
  m.set(4, 5, 4, m.pal('#3a2e30'))
  return tag(m, 'organic')
}

export function batWing() {
  const m = new VoxelModel(12, 2, 8, { origin: [0, 1, 4] })
  const skin = m.pal('#3a2a2e')
  const bone = m.pal('#1e1618')
  for (let x = 0; x < 12; x++) {
    const span = Math.round(4 - Math.abs(x - 5) * 0.45 + (x % 4 === 3 ? -1 : 0))
    for (let z = 4 - span; z <= 4 + Math.max(0, span - 1); z++) m.set(x, 1, z, skin)
  }
  m.line([0, 1, 4], [11, 1, 5], bone)
  return tag(m, 'organic')
}

export function spider() {
  const m = new VoxelModel(16, 6, 16, { origin: [8, 0, 8] })
  const body = m.pal('#1c1618')
  m.ellipsoid(8, 3, 6.5, 3, 2.4, 3.6, body)
  m.ellipsoid(8, 3, 10.5, 1.8, 1.6, 1.8, body)
  m.set(7, 4, 12, m.pal('#ff3030', GLOW))
  m.set(9, 4, 12, m.pal('#ff3030', GLOW))
  m.set(8, 5, 6, m.pal('#8a1010'))
  for (const s of [-1, 1])
    for (let l = 0; l < 4; l++) {
      const z = 8 + l * 1.4 - 2
      m.line([8 + s * 1.5, 3, z + 2], [8 + s * 5, 5, z + 1 + l * 0.4], body)
      m.line([8 + s * 5, 5, z + 1 + l * 0.4], [8 + s * 7.4, 0, z + (l - 1.5) * 1.6], body)
    }
  return tag(m, 'organic')
}

// ---------- Höllentor ----------
export function gate() {
  const m = new VoxelModel(64, 70, 14, { origin: [32, 0, 7] })
  const stone = [m.pal('#3a3440'), m.pal('#2e2934'), m.pal('#463f4e')]
  for (let y = 0; y < 70; y++)
    for (let x = 0; x < 64; x++) {
      const dx = x + 0.5 - 32
      const dy = y + 0.5 - 40
      const outer = Math.abs(dx) < 31 && (y < 40 || Math.hypot(dx, dy) < 31)
      const inner = Math.abs(dx) < 22 && (y < 40 || Math.hypot(dx, dy) < 22)
      if (!outer || inner) continue
      const block = (Math.floor(Math.atan2(dy, dx) * 6) + Math.floor(y / 6)) % 3
      for (let z = 1; z < 13; z++) m.set(x, y, z, stone[(block + 3) % 3])
      // Runen
      if (Math.hypot(dx, dy) > 25 && Math.hypot(dx, dy) < 28 && y > 40 && hash3(x, y, 0) < 0.35) m.set(x, y, 13, m.pal('#ff3a1a', GLOW))
    }
  // Schädel als Schlussstein
  m.stamp(skull(), 27, 60, 10)
  return tag(m, 'stone')
}

export function gateBars() {
  const m = new VoxelModel(44, 62, 3, { origin: [22, 0, 1.5] })
  const iron = m.pal('#2c2e34', METAL)
  for (let x = 2; x < 44; x += 5) for (let y = 0; y < 62; y++) if (Math.hypot(x - 22, Math.max(0, y - 40)) < 22) m.box(x, y, 0, x + 1, y, 2, iron)
  for (const y of [12, 30, 48]) m.box(0, y, 1, 43, y + 1, 1, (x) => (Math.hypot(x - 22, Math.max(0, y - 40)) < 22 ? iron : null))
  return tag(m, 'metal')
}
