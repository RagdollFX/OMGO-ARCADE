// Gelände: Bodenfarben (auch für die Boden-Textur im Haupt-Thread), Teich als Voxel-Modell und der
// geschichtete Erdrand der schwebenden Insel (direkt als Geometrie, ohne dichtes Volumen).
import { VoxelModel, SWAY } from '../voxel/model.js'
import { hexToLinear } from '../voxel/colors.js'
import { fbm2, noise2, hash2, createRng } from '../shared/rng.js'
import { VPT, VOXEL } from '../shared/config.js'
import { POND, pondDist, islandInside, W, H } from '../shared/world.js'
import { P } from './palette.js'

/** Grasfarbe einer Voxelspalte (vx, vz in Voxeln) – identisch für Boden-Textur und Teichufer */
export function grassColor(vx, vz) {
  const n = fbm2(vx / 46, vz / 46, 1, 3) * 0.62 + noise2(vx / 10, vz / 10, 2) * 0.38
  const k = Math.floor(n * 6.2 + hash2(vx, vz, 7) * 0.7 - 1.4)
  const c = P.grass[Math.max(0, Math.min(4, k))]
  const h = hash2(vx, vz, 9)
  if (h < 0.0012) return '#fff4f0'
  if (h < 0.0022) return '#ffd75e'
  if (h < 0.0028) return '#f7a3bc'
  return c
}

export const POND_RING = 1.24 // bis hierhin deckt das Teichmodell den Boden ab (Boden-Textur hat dort ein Loch)
export const WATER_Y = -2.5 * VOXEL

/** Teich: Uferbank, Becken, Steine, Schilf. Ursprung = Weltursprung (Modell wird bei 0,0,0 platziert). */
export function pond() {
  const x0 = Math.floor((POND.cx - POND.rx * 1.42) * VPT)
  const x1 = Math.ceil((POND.cx + POND.rx * 1.42) * VPT)
  const z0 = Math.floor((POND.cz - POND.rz * 1.42) * VPT)
  const z1 = Math.ceil((POND.cz + POND.rz * 1.42) * VPT)
  const depthMax = POND.depth + 4
  const G = depthMax + 1
  const m = new VoxelModel(x1 - x0, G + 22, z1 - z0, { origin: [-x0, G, -z0] })
  const sand = P.sand.map((c) => m.pal(c))
  const wet = [m.pal('#b9a272'), m.pal('#a8915f')]
  const floor = [m.pal('#9aa07a'), m.pal('#8a9270'), m.pal('#b3ad86'), m.pal('#7f8a68')]
  const dirt = P.dirt.map((c) => m.pal(c))
  const stone = P.stone.map((c) => m.pal(c))
  const grassIdx = new Map()
  const grass = (hex) => {
    if (!grassIdx.has(hex)) grassIdx.set(hex, m.pal(hex))
    return grassIdx.get(hex)
  }
  for (let x = 0; x < m.sx; x++)
    for (let z = 0; z < m.sz; z++) {
      const vx = x0 + x
      const vz = z0 + z
      const d = pondDist((vx + 0.5) / VPT, (vz + 0.5) / VPT)
      if (d < 1) {
        const fd = Math.round(2 + POND.depth * Math.pow(Math.max(0, 1 - d * d), 0.6))
        for (let y = G - fd - 3; y <= G - fd - 1; y++)
          m.set(x, y, z, floor[Math.floor(hash2(vx >> 1, vz >> 1, 3) * 4)])
      } else if (d < POND_RING) {
        for (let y = 0; y < G; y++) {
          let c
          if (y === G - 1)
            c =
              d < 1.06
                ? wet[hash2(vx, vz, 4) < 0.5 ? 0 : 1]
                : d < 1.13
                  ? sand[Math.floor(hash2(vx, vz, 5) * 3)]
                  : grass(grassColor(vx, vz))
          else if (y > G - 4) c = d < 1.13 ? sand[2] : dirt[2]
          else c = hash2(vx >> 1, y, 6) < 0.3 ? stone[1] : dirt[1 + Math.floor(hash2(vx, y, 7) * 2)]
          m.set(x, y, z, c)
        }
      }
    }
  // Ufersteine
  const rng = createRng(81)
  const st = (xx, yy, zz, nx, ny) => stone[Math.min(4, Math.floor((ny + 1) * 2 + rng() * 0.8))]
  const moss = P.moss.map((c) => m.pal(c))
  for (let k = 0; k < 26; k++) {
    const a = rng() * Math.PI * 2
    const r = 1.02 + rng() * 0.12
    const wx = POND.cx + Math.cos(a) * POND.rx * r
    const wz = POND.cz + Math.sin(a) * POND.rz * r
    const s = 2 + rng() * 3.4
    m.blob(
      wx * VPT - x0,
      G + s * 0.15,
      wz * VPT - z0,
      s * 1.2,
      s * 0.8,
      s,
      { seed: k, amp: 0.2, freq: 0.3, clump: 0 },
      (xx, yy, zz, nx, ny) => (ny > 0.6 && rng() < 0.4 ? moss[1] : st(xx, yy, zz, nx, ny)),
    )
  }
  // Schilf mit Rohrkolben
  const reed = [P.green[0], P.green[1], '#7fae5a'].map((c) => m.pal(c, SWAY))
  const cat = [m.pal('#7a4f30', SWAY), m.pal('#8d5d39', SWAY)]
  for (const a0 of [0.6, 2.4, 3.9, 5.3]) {
    for (let k = 0; k < 9; k++) {
      const a = a0 + (rng() - 0.5) * 0.35
      const r = 0.9 + rng() * 0.16
      const x = Math.round((POND.cx + Math.cos(a) * POND.rx * r) * VPT - x0)
      const z = Math.round((POND.cz + Math.sin(a) * POND.rz * r) * VPT - z0)
      const h = 9 + rng.int(0, 9)
      m.line([x, G - 3, z], [x + rng.int(-1, 1), G + h, z + rng.int(-1, 1)], reed[k % 3])
      if (k % 3 === 0) m.box(x, G + h - 3, z, x, G + h - 1, z, cat[k % 2])
    }
  }
  m.swayBase = G - 3
  return m
}

/**
 * Erdrand der Insel als fertige Geometrie (Format wie meshModel().solid). Nur die zur Kamera zeigenden
 * Seiten (+x, +z), Schichten: Grasnarbe, Mutterboden, Erdbänder, Fels. Tiefe schwankt weich.
 */
export function islandSkirt() {
  const SW = W * VPT
  const SH = H * VPT
  const inside = new Uint8Array(SW * SH)
  for (let z = 0; z < SH; z++)
    for (let x = 0; x < SW; x++)
      inside[z * SW + x] = islandInside((x + 0.5) / VPT, (z + 0.5) / VPT) ? 1 : 0
  const isIn = (x, z) => x >= 0 && z >= 0 && x < SW && z < SH && inside[z * SW + x] === 1
  const pos = []
  const nor = []
  const col = []
  const idx = []
  let count = 0
  const grassTop = [P.grass[1], P.grass[0], '#5f9a4c'].map(hexToLinear)
  const soilC = ['#5e4030', '#6b4a36'].map(hexToLinear)
  const dirtC = [...P.dirt, '#a36f4c', '#b07d58'].map(hexToLinear)
  const rockC = ['#8f8784', '#9d9592', '#7f7774'].map(hexToLinear)

  function quad(a, b, c, d, n, colTop, colBot) {
    pos.push(...a, ...b, ...c, ...d)
    for (let k = 0; k < 4; k++) nor.push(...n)
    col.push(...colTop, ...colTop, ...colBot, ...colBot)
    idx.push(count, count + 1, count + 2, count, count + 2, count + 3)
    count += 4
  }

  for (let z = 0; z < SH; z++)
    for (let x = 0; x < SW; x++) {
      if (!isIn(x, z)) continue
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
      ]) {
        if (isIn(x + dx, z + dz)) continue
        const depth = Math.round(30 + fbm2(x / 30, z / 30, 41) * 26 + hash2(x >> 2, z >> 2, 4) * 4)
        // Schichtgrenzen (in Voxeln unter der Oberfläche)
        const hang = hash2(x, z, 5) < 0.18 ? 2 : 0
        const bands = [
          [0, 2 + hang, grassTop[hash2(x, z, 6) < 0.5 ? 0 : 1]],
          [
            2 + hang,
            5 + Math.round(noise2(x / 6, z / 6, 7) * 2),
            soilC[hash2(x >> 1, z, 8) < 0.5 ? 0 : 1],
          ],
        ]
        let y = bands[1][1]
        let b = 0
        const rockStart = Math.round(depth * 0.62 + noise2(x / 9, z / 9, 9) * 6)
        while (y < rockStart) {
          const t = 4 + Math.round(noise2(x / 14, (y + b * 13) / 3, 10 + b) * 4)
          const c = dirtC[(b + Math.floor(noise2(x / 40, z / 40, 11) * 2)) % dirtC.length]
          bands.push([y, Math.min(rockStart, y + t), c])
          y += t
          b++
        }
        bands.push([rockStart, depth, rockC[hash2(x >> 2, z >> 2, 12) < 0.5 ? 0 : 1]])
        const fx = (x + (dx ? 1 : 0)) * VOXEL
        const fz = (z + (dz ? 1 : 0)) * VOXEL
        for (const [y0, y1, c] of bands) {
          if (y1 <= y0) continue
          const fade0 = 1 - (y0 / 60) * 0.45
          const fade1 = 1 - (y1 / 60) * 0.45
          const top = c.map((v) => v * fade0)
          const bot = c.map((v) => v * fade1)
          const ya = -y0 * VOXEL
          const yb = -y1 * VOXEL
          if (dx)
            quad(
              [fx, ya, z * VOXEL],
              [fx, ya, (z + 1) * VOXEL],
              [fx, yb, (z + 1) * VOXEL],
              [fx, yb, z * VOXEL],
              [1, 0, 0],
              top,
              bot,
            )
          else
            quad(
              [(x + 1) * VOXEL, ya, fz],
              [x * VOXEL, ya, fz],
              [x * VOXEL, yb, fz],
              [(x + 1) * VOXEL, yb, fz],
              [0, 0, 1],
              top,
              bot,
            )
        }
      }
    }
  return {
    solid: {
      position: new Float32Array(pos),
      normal: new Float32Array(nor),
      color: new Float32Array(col),
      sway: new Float32Array(count),
      index: new Uint32Array(idx),
    },
    glow: null,
    flame: null,
    bounds: { min: [0, -2, 0], max: [W, 0, H] },
  }
}
