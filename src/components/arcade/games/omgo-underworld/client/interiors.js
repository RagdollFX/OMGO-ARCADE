// Begehbare Gebäude: Innenräume als eigene Bühnen abseits der Stadt (shared/interiors.js, voxel/interiors.js).
//
// Betreten: Spieler wird in den Raum gesetzt (die Oberfläche blendet kurz über), Kamera rückt näher. Die Stadt
// läuft weiter (Verkehr, Uhrzeit, Wetter) und bleibt geladen. Wände zwischen Kamera und Raum werden ausgeblendet.
// Verlassen: zurück vor die Tür, mit Blick auf die Straße.
import * as THREE from 'three'
import { INTERIORS } from '../shared/interiors.js'
import { buildInterior } from '../voxel/interiors.js'
import { toGeometry } from '../render/library.js'

const ORIGIN = {
  home: [-2600, 0, -2600],
  food: [-2560, 0, -2600],
  pawn: [-2520, 0, -2600],
  bank: [-2480, 0, -2600],
}

/** has(req) → ist das Gerät gekauft? (Aktionspunkte und Modelle mit requires) */
export function createInteriors({ scene, materials, life, has = () => false }) {
  const built = new Map()
  let current = null

  function meshGroup(res) {
    const g = new THREE.Group()
    for (const [group, data] of Object.entries(res)) {
      if (group === 'quads' || !data) continue
      const m = new THREE.Mesh(toGeometry(data), materials.forGroup(group))
      m.castShadow = group === 'solid'
      m.receiveShadow = true
      g.add(m)
    }
    return g
  }

  function build(kind) {
    if (built.has(kind)) return built.get(kind)
    const origin = ORIGIN[kind]
    const res = buildInterior(kind, origin)
    const root = new THREE.Group()
    root.add(meshGroup(res.room))
    const walls = {}
    for (const side of ['n', 's', 'w', 'e']) {
      walls[side] = meshGroup(res.walls[side])
      root.add(walls[side])
    }
    const equip = {}
    for (const [id, data] of Object.entries(res.equip ?? {})) {
      equip[id] = meshGroup(data)
      root.add(equip[id])
    }
    root.position.set(origin[0], origin[1], origin[2])
    root.visible = false
    scene.add(root)
    const def = INTERIORS[kind]
    const entry = {
      kind,
      def,
      origin,
      root,
      walls,
      lights: res.lights,
      equip,
      center: [origin[0] + def.w / 2, origin[2] + def.d / 2],
    }
    built.set(kind, entry)
    return entry
  }

  /** Betreten: building = Gebäudebeschreibung (Tür, Name). Rückgabe: Startposition im Raum */
  function enter(building) {
    const e = build(building.enter)
    current = { ...e, building }
    e.root.visible = true
    current.equip = e.equip
    refresh()
    const { spawn, clerk } = e.def
    if (clerk) life.clerk(e.origin[0] + clerk.x, e.origin[2] + clerk.z, clerk.yaw)
    for (const c of e.def.clerks ?? []) life.clerk(e.origin[0] + c.x, e.origin[2] + c.z, c.yaw)
    return { x: e.origin[0] + spawn.x, z: e.origin[2] + spawn.z, yaw: spawn.yaw }
  }

  /** Verlassen: Position vor der Tür (Blick nach außen) */
  function exit() {
    if (!current) return null
    const d = current.building.door
    current.root.visible = false
    life.removeClerk()
    current = null
    return { x: d.x + d.nx * 1.6, z: d.z + d.nz * 1.6, yaw: Math.atan2(d.nx, d.nz) }
  }

  /** Aktionspunkt in Reichweite */
  function spotAt(x, z) {
    if (!current) return null
    for (const s of current.def.spots)
      if (
        (!s.requires || has(s.requires)) &&
        Math.hypot(current.origin[0] + s.x - x, current.origin[2] + s.z - z) < s.r
      )
        return s
    return null
  }

  /** Gekaufte Geräte einblenden */
  function refresh() {
    if (!current) return
    for (const [id, g] of Object.entries(current.equip ?? {})) g.visible = has(id)
  }

  /** Wände, die zwischen Kamera und Raummitte stehen, ausblenden (Puppenhaus-Ansicht) */
  function updateWalls(camPos) {
    if (!current) return
    const dx = camPos.x - current.center[0]
    const dz = camPos.z - current.center[1]
    current.walls.n.visible = dz > 0
    current.walls.s.visible = dz < 0
    current.walls.w.visible = dx > 0
    current.walls.e.visible = dx < 0
  }

  function dispose() {
    for (const e of built.values()) {
      scene.remove(e.root)
      e.root.traverse((o) => o.isMesh && o.geometry.dispose())
    }
    built.clear()
  }

  return {
    enter,
    exit,
    spotAt,
    updateWalls,
    refresh,
    dispose,
    get current() {
      return current
    },
    /** Lichtquellen des Raums (für den Punktlicht-Pool) */
    lights: () => current?.lights ?? [],
    /** Tür draußen (für Streaming und Spielstand, solange der Spieler drinnen ist) */
    door: () => (current ? current.building.door : null),
  }
}
