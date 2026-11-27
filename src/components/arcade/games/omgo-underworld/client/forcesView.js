// Darstellung der bewaffneten Kräfte (shared/police.js): Einheiten zu Fuß GPU-animiert und instanziert (wie die
// Passanten, eigene Outfits mit Waffe in der Hand, Zielhaltung), Streifenwagen als Fahrzeugmodelle mit
// Blinklichtern. Liefert die Blaulichter zusätzlich als Lichtquellen für den Punktlicht-Pool.
// Gang-Mitglieder (u.skin = 'char:gang:…') bekommen je Aussehen ein eigenes instanziertes Mesh; das Modell wird beim
// ersten Auftauchen nachgeladen (bis dahin unsichtbar). Einheiten in Innenräumen (x < −1000) sind nur drinnen sichtbar.
import { createCrowdView } from '../render/crowd.js'
import { createVehicleView } from './vehicleView.js'
import { vehicleKey } from '../shared/vehicles.js'

const skinOf = (u) => u.skin ?? `char:${u.type}`
const indoor = (u) => u.x < -1000

export function createForcesView({ scene, library, materials }) {
  const views = new Map() // Aussehen → instanziertes Mesh
  const loading = new Set()
  const groups = new Map()
  function viewFor(key) {
    let v = views.get(key)
    if (v) return v
    if (!library.get(key)) {
      if (!loading.has(key)) {
        loading.add(key)
        library.loadAsset(key).catch((e) => console.warn('Figur nicht geladen', key, e))
      }
      return null
    }
    v = createCrowdView({
      scene,
      library,
      materials,
      capacity: 24,
      keys: [key],
      slotOf: () => 0,
      name: 'units',
    })
    views.set(key, v)
    return v
  }
  const cars = new Map()
  const sirens = []

  function carView(c) {
    let e = cars.get(c.id)
    if (e) return e
    const model = c.model ?? { type: 'police', paint: 3 }
    const view = createVehicleView(library.get(vehicleKey(model.type, model.paint)), materials, {
      headlight: false,
      beacons: !c.model,
    })
    scene.add(view.root)
    // Darstellungszustand im Format der Fahrzeugsimulation (k = Kinematik)
    const v = {
      type: model.type,
      k: { x: c.x, y: 0, z: c.z, yaw: c.yaw, pitch: 0, roll: 0, steer: 0, v: 0, rigY: 0 },
      wheelRot: 0,
      brake: false,
    }
    e = { view, v, seen: true }
    cars.set(c.id, e)
    return e
  }

  /** Pro Bild: forces = createForces(), ground(x, z), visible (Stadt im Bild?) */
  function update(forces, ground, dt, night, visible = true) {
    // nach Aussehen gruppieren; draußen nur Stadt-Einheiten, drinnen nur die des Innenraums
    for (const list of groups.values()) list.length = 0
    for (const u of forces.units) {
      if (indoor(u) === visible) continue
      const key = skinOf(u)
      let list = groups.get(key)
      if (!list) groups.set(key, (list = []))
      list.push(u)
    }
    for (const [key, list] of groups) {
      const v = list.length ? viewFor(key) : views.get(key)
      v?.update(list, ground, true)
    }
    for (const e of cars.values()) e.seen = false
    sirens.length = 0
    for (const c of forces.cars) {
      const e = carView(c)
      e.seen = true
      const k = e.v.k
      // Wanken in Kurven und Nicken beim Bremsen andeuten
      const turn = Math.atan2(Math.sin(c.yaw - k.yaw), Math.cos(c.yaw - k.yaw)) / Math.max(dt, 1e-3)
      k.roll +=
        (Math.max(-0.05, Math.min(0.05, turn * c.v * 0.0016)) - k.roll) * Math.min(1, dt * 6)
      k.pitch +=
        (Math.max(-0.04, Math.min(0.04, (k.v - c.v) * 0.02)) - k.pitch) * Math.min(1, dt * 6)
      k.x = c.x
      k.z = c.z
      k.y = ground(c.x, c.z)
      k.yaw = c.yaw
      k.v = c.v
      e.v.wheelRot += (c.v / 0.36) * dt
      e.v.brake = c.mode === 'parked'
      e.view.root.visible = visible
      e.view.update(e.v, dt, { night, driven: c.mode !== 'parked', siren: c.siren })
      if (c.siren && visible) {
        const blue = Math.floor(performance.now() / 140) % 2 === 0
        sirens.push({
          x: c.x,
          y: 2.2,
          z: c.z,
          color: blue ? '#3060ff' : '#ff2a3a',
          i: 0.9,
          range: 14,
          kind: 'lamp',
        })
      }
    }
    for (const [id, e] of cars)
      if (!e.seen) {
        e.view.dispose()
        cars.delete(id)
      }
  }

  function dispose() {
    for (const v of views.values()) v.dispose()
    views.clear()
    for (const e of cars.values()) e.view.dispose()
    cars.clear()
  }

  return { update, sirens, dispose }
}
