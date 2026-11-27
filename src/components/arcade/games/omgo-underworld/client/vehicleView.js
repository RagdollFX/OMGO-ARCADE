// Darstellung eines fahrbaren Autos: Karosserie mit Federung (Nicken/Wanken aus dem Rig von OMGO RACING),
// Räder mit Drehung und Lenkeinschlag, Scheinwerfer (Spotlicht nachts), Bremslicht.
// Streifenwagen: Blinklichter (rot/blau im Wechsel) auf dem Lichtbalken, ohne eigenes Spotlicht.
import * as THREE from 'three'
import { wheelSteerAngle } from '../shared/vehicleSim.js'
import { rigRestY } from '../../omgo-racing/shared/carRig.js'

export function createVehicleView(asset, materials, { headlight = true, beacons = false } = {}) {
  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)
  const lights = materials.lightsMaterial()
  const wheels = []
  for (const p of asset.parts) {
    const g = new THREE.Group()
    g.position.copy(p.pos)
    for (const [group, geo] of Object.entries(p.geometries)) {
      if (!geo) continue
      const mat = group === 'emissive' ? lights : materials.forGroup(group, { actorMode: true })
      const m = new THREE.Mesh(geo, mat)
      m.castShadow = group !== 'emissive'
      m.receiveShadow = true
      g.add(m)
    }
    if (p.name === 'body') body.add(g)
    else {
      // Räder hängen nicht an der Karosserie (sie federt über ihnen)
      const steer = new THREE.Group()
      steer.position.copy(p.pos)
      g.position.set(0, 0, 0)
      steer.add(g)
      root.add(steer)
      wheels.push({ steer, spin: g, front: p.pos.z > 0 })
    }
  }
  // Scheinwerfer
  const head = headlight ? new THREE.SpotLight('#fff0d8', 0, 38, 0.55, 0.55, 1.6) : null
  if (head) {
    head.position.set(0, 0.75, 2.1)
    head.target.position.set(0, 0, 14)
    head.castShadow = false
    root.add(head, head.target)
  }
  // Blinklichter (Lichtbalken des Streifenwagens)
  const flash = beacons
    ? ['#ff2030', '#2050ff'].map((c, n) => {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(0.3, 0.08, 0.16),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(c).multiplyScalar(4),
            toneMapped: false,
          }),
        )
        m.position.set(n === 0 ? -0.2 : 0.2, 1.47, -0.09)
        body.add(m)
        return m
      })
    : []
  let flashT = 0

  let on = 0
  const rest = rigRestY()
  /** v: Fahrzeug (shared/vehicleSim.js); o: { night, driven } */
  function update(v, dt, o) {
    const k = v.k
    root.position.set(k.x, k.y, k.z)
    root.rotation.y = k.yaw
    // Federung: Nicken/Wanken des Rigs, leicht übertrieben für die Lesbarkeit von oben
    body.rotation.set(-k.pitch * 1.6, 0, -k.roll * 1.6, 'YXZ')
    // Einfedern: Lage der Rig-Karosserie relativ zur Ruhelage
    body.position.y = k.rigY ? Math.max(-0.07, Math.min(0.07, (k.rigY - rest) * 0.8)) : 0
    const steer = wheelSteerAngle(v)
    for (const w of wheels) {
      w.spin.rotation.x = v.wheelRot
      w.steer.rotation.y = w.front ? steer : 0
    }
    const want = o.driven ? (o.night > 0.25 ? 1 : 0.35) : 0
    on += (want - on) * Math.min(1, dt * 6)
    lights.userData.local.uOn.value = on + (o.driven && v.brake ? 0.8 : 0)
    if (head) head.intensity = o.driven ? o.night * 90 : 0
    if (flash.length) {
      flashT += dt
      const phase = Math.floor(flashT * 7) % 4
      flash[0].visible = !!o.siren && (phase === 0 || phase === 1)
      flash[1].visible = !!o.siren && (phase === 2 || phase === 3)
    }
  }

  return {
    root,
    update,
    dispose() {
      root.removeFromParent()
      head?.dispose()
      for (const m of flash) {
        m.geometry.dispose()
        m.material.dispose()
      }
      lights.dispose()
    },
  }
}
