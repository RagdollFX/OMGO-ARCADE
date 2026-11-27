// Treffererkennung (Hitscan) gegen Welt und Spieler-Hitboxen.
// Jeder Spieler hat zwei achsenparallele Boxen: Kopf (Headshot-Multiplikator) und Körper.
// Beim Sliden/Ducken schrumpft die Figur, die Kopfbox wandert entsprechend nach unten.
import { COMBAT, MOVEMENT } from './config.js'
import { rayBox } from './math.js'
import { falloff } from './weapons.js'

/**
 * Oberkante des Kopfes über den Füßen bei Körperhöhe h. Die Figuren haben große Würfelköpfe, die beim
 * Ducken/Sliden höher bleiben als die Kollisionshöhe – die Kopfbox folgt dem sichtbaren Kopf.
 */
export function headTop(h) {
  const k = Math.min(1, Math.max(0, (h - MOVEMENT.lowHeight) / (MOVEMENT.standHeight - MOVEMENT.lowHeight)))
  return COMBAT.lowHeadTop + (MOVEMENT.standHeight + 0.04 - COMBAT.lowHeadTop) * k
}

/** Hitboxen für eine Position (x, y = Füße, z) und Höhe h. */
export function hitboxes(x, y, z, h) {
  const hw = COMBAT.headWidth / 2
  const bw = MOVEMENT.radius + COMBAT.bodyWidthExtra
  const top = y + headTop(h)
  const headBottom = top - COMBAT.headHeight
  return {
    head: [x - hw, headBottom, z - hw, x + hw, top, z + hw],
    body: [x - bw, y, z - bw, x + bw, headBottom, z + bw],
  }
}

/**
 * Wertet einen Schuss aus.
 * @param world     Voxelwelt
 * @param shot      { origin, dirs, def }
 * @param targets   [{ id, x, y, z, h }] – mögliche Ziele (bereits auf den Schusszeitpunkt zurückgespult)
 * @param shooterId wird ignoriert
 * @returns { pellets: [{ end:{x,y,z}, normal, target, head, dist }], damage: Map(id → {dmg, head, x,y,z}) }
 */
export function resolveShot(world, shot, targets, shooterId) {
  const { origin: o, def } = shot
  const pellets = []
  const damage = new Map()
  for (const d of shot.dirs) {
    const wall = world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, def.range)
    let best = wall ? wall.dist : def.range
    let hit = null
    let head = false
    for (const t of targets) {
      if (t.id === shooterId) continue
      const box = hitboxes(t.x, t.y, t.z, t.h)
      const th = rayBox(o.x, o.y, o.z, d.x, d.y, d.z, ...box.head, best)
      if (th >= 0 && th < best) {
        best = th
        hit = t
        head = true
      }
      const tb = rayBox(o.x, o.y, o.z, d.x, d.y, d.z, ...box.body, best)
      if (tb >= 0 && tb < best) {
        best = tb
        hit = t
        head = false
      }
    }
    const end = { x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best }
    pellets.push({
      end,
      normal: !hit && wall && best === wall.dist ? { x: wall.nx, y: wall.ny, z: wall.nz } : null,
      mat: !hit && wall ? wall.mat : 0,
      target: hit ? hit.id : null,
      head,
      dist: best,
    })
    if (hit) {
      const dmg = def.damage * falloff(def, best) * (head ? def.headMult : 1)
      const entry = damage.get(hit.id) ?? { dmg: 0, head: false, x: end.x, y: end.y, z: end.z }
      entry.dmg += dmg
      entry.head = entry.head || head
      damage.set(hit.id, entry)
    }
  }
  return { pellets, damage }
}
