import { WEAPON_MODEL_INFO } from './weaponModels.js'

// Die Waffenmodelle sind in echter Größe gebaut; in der Hand werden sie verkleinert, damit sie
// nicht den halben Bildschirm füllen (übliche FPS-Darstellung).
export const VIEW_SCALE = 0.55
// Abstand des Visiers vor dem Auge beim Zielen (Meter, Kamera-Koordinaten)
const SIGHT_DISTANCE = { ar: 0.17, smg: 0.16, sniper: 0.12, shotgun: 0.2, pistol: 0.24 }
// Hüftposition (Kamera-Koordinaten, Ursprung = Griff): unten rechts, wie üblich bei Shootern
const HIP = {
  ar: [0.118, -0.087, -0.274],
  smg: [0.121, -0.098, -0.267],
  sniper: [0.139, -0.112, -0.35],
  shotgun: [0.122, -0.098, -0.29],
  pistol: [0.095, -0.084, -0.244],
}
// Visierposition: die Visierlinie (WEAPON_MODEL_INFO.sight) liegt genau auf der Blickachse
export const POSE = Object.fromEntries(
  Object.entries(HIP).map(([id, hip]) => {
    const sight = WEAPON_MODEL_INFO[id].sight
    const ads = [0, -sight.y * VIEW_SCALE, -SIGHT_DISTANCE[id] - sight.z * VIEW_SCALE]
    // Underside of the support glove in the neutral aimed pose (camera space).
    const support = WEAPON_MODEL_INFO[id].fore.map((v, i) => ads[i] + v * VIEW_SCALE)
    support[1] -= 0.017
    return [id, { hip, ads, support }]
  }),
)
