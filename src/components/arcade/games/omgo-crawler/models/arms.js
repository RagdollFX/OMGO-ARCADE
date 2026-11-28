// OMGO CRAWLER: Arm-Segmente für das Ego-Rig (Kante 1/64 m wie die Waffen).
// Jedes Segment liegt entlang +y: Ursprung = oberes Gelenk (Schulter bzw. Ellbogen), Ende = nächstes Gelenk.
// Die Rückseite des Arms zeigt nach +z (dorthin richtet das Rig die Pol-Seite = Ellbogenspitze aus).
//   upperArm  Jackenärmel mit Falten, Schulterkugel, Naht
//   forearm   Ellbogen, Ärmelende, Lederarmschiene mit Riemen und Nieten, Handgelenk-Stulpe
import { VoxelModel, METAL } from '../voxels.js'
import { hash3 } from '../../omgo-farm/shared/rng.js'

export const UPPER_LEN = 26 // Voxel
export const FORE_LEN = 24

const tag = (m) => ((m.meta = { set: 'fabric' }), m)
const jacket = (m, x, y, z, k = 0) => m.pal(hash3(x, y, z, 4 + k) < 0.7 ? '#3b3346' : '#332c3d')

export function upperArm(side = 1) {
  const L = UPPER_LEN
  const m = new VoxelModel(14, L + 6, 14, { origin: [7, 3, 7] })
  // Schulterkugel (wird von der Kamera aus kaum gesehen, schließt aber die Lücke)
  m.sphere(7, 3, 7, 5.6, (x, y, z) => jacket(m, x, y, z))
  // Ärmel: leicht verjüngt, Falten als dunklere Ringe, Naht auf der Rückseite
  m.capsule([7, 3, 7], [7, L + 3, 7], 5, 4.4, (x, y, z) => {
    if (z >= 11 && Math.abs(x - 7) < 1) return m.pal('#251f2c') // Naht
    if ((y + Math.round(Math.sin(x * 0.9) * 1.2)) % 6 === 0) return m.pal('#2a2432') // Falten
    return jacket(m, x, y, z)
  })
  // Stoff-Flicken (Seite nach außen)
  m.box(7 + side * 4, 10, 5, 7 + side * 5, 15, 9, (x, y, z) => (m.inside(x, y, z) && m.get(x, y, z) ? m.pal(y % 2 ? '#4a3a2a' : '#5a4632') : null))
  return tag(m)
}

export function forearm(side = 1) {
  const L = FORE_LEN
  const m = new VoxelModel(12, L + 6, 12, { origin: [6, 3, 6] })
  // Ellbogen
  m.sphere(6, 3, 6, 4.6, (x, y, z) => jacket(m, x, y, z, 1))
  // Ärmelende bis zur Mitte
  m.capsule([6, 3, 6], [6, 11, 6], 4.4, 4.2, (x, y, z) => ((y % 5 === 0) ? m.pal('#2a2432') : jacket(m, x, y, z, 1)))
  // Lederarmschiene mit Riemen und Nieten
  m.capsule([6, 11, 6], [6, L, 6], 4, 3.4, (x, y, z) => {
    if (y === 14 || y === 20) return m.pal('#1e140c') // Riemen
    if ((y === 15 || y === 21) && x === 6 + side * 3) return m.pal('#b8bcc4', METAL) // Schnalle
    if (y % 3 === 0 && (x + z) % 4 === 0) return m.pal('#9aa0a8', METAL) // Nieten
    return m.pal(hash3(x, y, z, 7) < 0.7 ? '#5a3a22' : '#4a2e1a')
  })
  // Handgelenk-Stulpe (geht in den Handschuh über)
  m.cylinder(6, 6, L, L + 2, 3.2, m.pal('#2a1e14'))
  return tag(m)
}
