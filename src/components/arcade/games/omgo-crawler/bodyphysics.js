// OMGO CRAWLER: physikalische Körperreaktionen der Gegner („Physical Animation“).
//
// Die Animation (enemies.js) liefert eine Zielpose. Darüber liegt ein einfaches, aber echtes Starrkörper-Modell:
//
//   Gelenkdynamik   Kopf, Brust, Becken und Arme haben je eine Winkel-Abweichung von der Zielpose (x, y, z) mit
//                   Trägheit (aus der Teilgröße), Muskelspannung (Feder zur Pose) und Dämpfung:
//                     I·α = −k·θ − d·ω + τ
//                   Ein Treffer ist ein Kraftstoß F am Trefferpunkt; jedes Gelenk der Kette vom getroffenen Teil bis
//                   zum Becken bekommt das Drehmoment τ = r × F (r = Gelenk → Trefferpunkt), nach oben abnehmend.
//   Gleichgewicht   der ganze Körper als umgekehrtes Pendel um die Füße: Schwerkraft kippt ihn weiter (g/h·θ), eine
//                   Balance-Regelung hält dagegen. Taumel und Wunden schwächen die Regelung. Wird die Neigung zu groß,
//                   stolpert die Figur in Kipprichtung – die Fußplanung setzt dann von selbst Ausgleichsschritte.
//   Knie            Beintreffer lassen die Knie einknicken (Becken sackt, federt zurück).
//   Trägheit        Beschleunigen, Bremsen und Drehen erzeugen Scheinkräfte: Kopf, Oberkörper und Arme schwingen nach.
import * as THREE from 'three'

// Muskelspannung (k), Dämpfung (d), Trägheit (I) und Ansprechen auf Scheinkräfte (inert) je Körperteil
const JOINT = {
  pelvis: { k: 160, d: 17, I: 1.6, inert: 0.15 },
  chest: { k: 120, d: 13, I: 1.2, inert: 0.45 },
  head: { k: 85, d: 8.5, I: 0.45, inert: 0.8 },
  armUL: { k: 48, d: 6, I: 0.35, inert: 1.2 },
  armUR: { k: 48, d: 6, I: 0.35, inert: 1.2 },
  armLL: { k: 42, d: 5, I: 0.25, inert: 1.3 },
  armLR: { k: 42, d: 5, I: 0.25, inert: 1.3 },
}
const CHAIN = {
  head: ['head', 'chest', 'pelvis'],
  chest: ['chest', 'pelvis'],
  pelvis: ['pelvis'],
  armUL: ['armUL', 'chest', 'pelvis'],
  armUR: ['armUR', 'chest', 'pelvis'],
  armLL: ['armLL', 'armUL', 'chest'],
  armLR: ['armLR', 'armUR', 'chest'],
  legUL: ['pelvis'],
  legUR: ['pelvis'],
  legLL: ['pelvis'],
  legLR: ['pelvis'],
}
const FALLOFF = [1, 0.55, 0.3]
const G_OVER_H = 9.81 / 1.05 // Schwerkraft / Schwerpunkthöhe (Pendel)

const ax = () => ({ a: 0, w: 0 })

export function initBody(e) {
  e.body = {
    joints: Object.fromEntries(Object.keys(JOINT).map((n) => [n, { x: ax(), y: ax(), z: ax() }])),
    lean: { x: ax(), z: ax() },
    buckle: ax(),
    lastVel: new THREE.Vector3(),
    lastYaw: e.yaw,
    stumble: new THREE.Vector3(),
  }
  e.root.rotation.order = 'YXZ' // Gierung um y, Neigung (Pendel) im Körperraum
}

const _q = new THREE.Quaternion()
const _inv = new THREE.Quaternion()
const _r = new THREE.Vector3()
const _f = new THREE.Vector3()
const _j = new THREE.Vector3()
const _t = new THREE.Vector3()

/**
 * Kraftstoß auf ein Körperteil. point/dir in Weltkoordinaten, impulse in „N·s“ (≈ 1 leicht … 8 Vorschlaghammer).
 */
export function hitReact(e, partName, point, dir, impulse) {
  if (!e.body) initBody(e)
  const b = e.body
  const s = e.def.scale
  e.root.updateWorldMatrix(true, true)
  e.root.getWorldQuaternion(_q)
  _inv.copy(_q).invert()
  _f.copy(dir).applyQuaternion(_inv).multiplyScalar(impulse / s) // Kraft im Körperraum (große Figuren träger)
  const chain = CHAIN[partName] ?? ['chest']
  chain.forEach((name, i) => {
    const part = e.parts[name]
    const J = b.joints[name]
    if (!part || part.severed || !J) return
    part.pivot.getWorldPosition(_j)
    _r.copy(point).sub(_j).applyQuaternion(_inv) // Hebelarm im Körperraum
    _t.crossVectors(_r, _f).multiplyScalar(FALLOFF[i] / (JOINT[name].I * s))
    J.x.w += _t.x * 6
    J.y.w += _t.y * 4
    J.z.w += _t.z * 6
  })
  // Gleichgewicht: der Stoß kippt den Körper (Treffer oben wirken stärker)
  const height = point.y / (1.9 * s)
  b.lean.x.w += _f.z * 0.9 * (0.4 + height)
  b.lean.z.w += -_f.x * 0.9 * (0.4 + height)
  // Beintreffer: Knie knicken ein
  if (partName.startsWith('leg')) b.buckle.w += impulse * 0.9 / s
  if (partName === 'head') b.joints.head.x.w += _f.z * 2.5 // Kopf fliegt nach hinten
}

function integrate(st, k, d, I, dt, torque = 0) {
  st.w += ((-k * st.a - d * st.w + torque) / I) * dt
  st.a += st.w * dt
  if (st.a > 1.1) (st.a = 1.1), (st.w *= -0.3)
  if (st.a < -1.1) (st.a = -1.1), (st.w *= -0.3)
}

/** Vor der Pose: Pendel, Knie, Trägheit integrieren; Neigung auf die Wurzel legen */
export function stepBody(e, dt, alive = true) {
  if (!e.body) initBody(e)
  const b = e.body
  if (dt <= 0) return
  const s = e.def.scale
  // Kraft: Taumel und Wunden schwächen Muskeln und Balance
  const hurt = Math.max(0, 1 - e.hp / e.maxHp)
  const weak = (e.stun > 0 ? 0.45 : 1) * (1 - hurt * 0.4)
  // Scheinkräfte aus Beschleunigung und Drehung (im Körperraum)
  const ax = (e.vel.x - b.lastVel.x) / dt
  const az = (e.vel.z - b.lastVel.z) / dt
  b.lastVel.copy(e.vel)
  const fwd = Math.max(-25, Math.min(25, ax * Math.sin(e.yaw) + az * Math.cos(e.yaw)))
  const side = Math.max(-25, Math.min(25, ax * Math.cos(e.yaw) - az * Math.sin(e.yaw)))
  let yawRate = (e.yaw - b.lastYaw) / dt
  yawRate = Math.atan2(Math.sin(yawRate * dt), Math.cos(yawRate * dt)) / dt
  b.lastYaw = e.yaw
  for (const [name, J] of Object.entries(b.joints)) {
    const c = JOINT[name]
    const k = c.k * weak
    integrate(J.x, k, c.d, c.I, dt, -fwd * c.inert * 0.035)
    integrate(J.y, k, c.d, c.I, dt, -yawRate * c.inert * 0.09)
    integrate(J.z, k, c.d, c.I, dt, side * c.inert * 0.035)
  }
  // umgekehrtes Pendel: Schwerkraft kippt, Balance hält dagegen
  const kBal = 38 * weak * (alive ? 1 : 0)
  for (const [key, st] of [['x', b.lean.x], ['z', b.lean.z]]) {
    const acc = (G_OVER_H * Math.sin(st.a) - kBal * st.a - 6 * st.w) + (key === 'x' ? fwd * 0.012 : -side * 0.012)
    st.w += acc * dt
    st.a += st.w * dt
    st.a = Math.max(-0.5, Math.min(0.5, st.a))
  }
  integrate(b.buckle, 60 * weak, 9, 1, dt)
  b.buckle.a = Math.max(0, Math.min(0.6, b.buckle.a))
  // Stolpern: zu große Neigung zieht den Körper in Kipprichtung (Ausgleichsschritte)
  const over = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.07)
  const fx = over(b.lean.x.a) * 6 * s
  const fz = over(b.lean.z.a) * 6 * s
  b.stumble.set(Math.sin(e.yaw) * fx - Math.cos(e.yaw) * fz, 0, Math.cos(e.yaw) * fx + Math.sin(e.yaw) * fz)
  e.stumble = b.stumble
  // Neigung auf die Wurzel (Drehpunkt = Füße)
  e.root.rotation.x = b.lean.x.a
  e.root.rotation.z = b.lean.z.a
}

/** Nach der Pose: Gelenk-Abweichungen auf Becken, Brust, Kopf, Arme addieren */
export function applyBody(e) {
  const b = e.body
  if (!b) return
  for (const [name, J] of Object.entries(b.joints)) {
    if (name === 'pelvis') continue // Becken vor dem Bein-IK (enemies.js)
    const p = e.parts[name]
    if (!p || p.severed) continue
    p.pivot.rotation.x += J.x.a
    p.pivot.rotation.y += J.y.a
    p.pivot.rotation.z += J.z.a
  }
}

/** Einknicken der Knie: um so viel sinkt das Becken (Meter) */
export const buckleDrop = (e) => (e.body ? e.body.buckle.a * 0.22 * e.def.scale : 0)
