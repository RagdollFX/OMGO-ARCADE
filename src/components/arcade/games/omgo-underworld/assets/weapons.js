// Waffen in Detailstufe 2 (1/32 m). Gehalten in der rechten Hand: Ursprung = Griff in der Hand, der Lauf zeigt
// entlang −y (Verlängerung des Unterarms), die Oberseite entlang +z. Hängt der Arm, zeigt die Waffe zu Boden;
// beim Zielen (Arm nach vorn) zeigt sie aufs Ziel.
import { VoxelModel, METAL, GLOSS } from '../../omgo-farm/voxel/model.js'

export const WEAPON_MODELS = ['bat', 'pistol', 'smg', 'shotgun']

export function weaponModel(kind) {
  if (kind === 'bat') {
    const m = new VoxelModel(4, 28, 4, { origin: [2, 24, 2] })
    const wood = m.pal('#c08a4e', GLOSS)
    const dark = m.pal('#8a5a30')
    const tape = m.pal('#1d1d20')
    for (let y = 0; y < 28; y++) {
      const thick = y < 14 ? 2 : 1 // Schlagfläche dicker
      const c = y >= 22 ? tape : y % 7 === 0 ? dark : wood
      const lo = 2 - thick
      const hi = 1 + thick
      m.box(Math.max(0, lo), y, Math.max(0, lo), Math.min(3, hi), y, Math.min(3, hi), c)
    }
    m.box(0, 27, 0, 3, 27, 3, tape) // Knauf
    return m
  }
  const steel = (m) => m.pal('#2a2c30', METAL)
  const black = (m) => m.pal('#141517')
  if (kind === 'pistol') {
    const m = new VoxelModel(2, 10, 7, { origin: [1, 9, 3] })
    m.box(0, 0, 3, 1, 9, 5, steel(m)) // Schlitten + Lauf
    m.box(0, 6, 0, 1, 9, 2, black(m)) // Griff
    m.box(0, 4, 2, 1, 5, 2, black(m)) // Abzugsbügel
    return m
  }
  if (kind === 'smg') {
    const m = new VoxelModel(3, 16, 9, { origin: [1.5, 11, 4] })
    const s = steel(m)
    const b = black(m)
    m.box(0, 0, 4, 2, 13, 7, s)
    m.box(1, 0, 5, 1, 0, 6, b) // Mündung
    m.box(0, 8, 0, 2, 10, 3, b) // Griff
    m.box(0, 4, 0, 2, 6, 3, b) // Magazin
    m.box(1, 13, 5, 1, 15, 6, b) // Schulterstütze
    return m
  }
  // Schrotflinte: langer Lauf, Pumpe, Holzschaft
  const m = new VoxelModel(3, 26, 8, { origin: [1.5, 18, 4] })
  const wood = m.pal('#7a4a2a', GLOSS)
  m.box(0, 0, 4, 2, 17, 6, steel(m))
  m.box(0, 5, 2, 2, 9, 3, wood) // Pumpe
  m.box(0, 16, 0, 2, 18, 3, black(m)) // Griff
  m.box(0, 18, 2, 2, 25, 6, wood) // Schaft
  return m
}
