// Isometrische Verfolgerkamera: perspektivische 3D-Kamera unter festem Neigungswinkel (3/4-Draufsicht).
//
//   • weiches Folgen mit Vorausschau in Bewegungsrichtung (kritisch gedämpft, framerate-unabhängig)
//   • Zoom (Mausrad) und freie Drehung um die Figur (Q / Y bzw. mittlere Maustaste)
//   • beim Fahren größerer Abstand je nach Tempo und – optional – sanftes Eindrehen hinter das Fahrzeug
//   • Erschütterung (Trauma-Modell: Stärke² → Versatz und Drehung, klingt ab) für Kollisionen und Explosionen
//   • Bodenausschnitt (sichtbare Fläche auf y = 0) für das Chunk-Streaming
// Verdeckende Gebäude blendet der Durchblick-Shader aus (render/materials.js); die Kamera liefert dafür die Strecke.
// Gebäude, die höher sind als die Kamera, schneidet die mitwandernde Nahebene ab (Schnitt wie in einem Architekturmodell).
import * as THREE from 'three'

const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt)
const wrap = (a) => {
  a %= Math.PI * 2
  if (a > Math.PI) a -= Math.PI * 2
  else if (a < -Math.PI) a += Math.PI * 2
  return a
}

export const ZOOM = { min: 12, start: 26, step: 1.12 }

export function createCameraController(camera, { maxZoom = 95 } = {}) {
  const s = {
    target: new THREE.Vector3(),
    yaw: Math.PI * 0.25,
    yawGoal: Math.PI * 0.25,
    pitch: 0.94,
    dist: ZOOM.start,
    distGoal: ZOOM.start,
    maxZoom,
    trauma: 0,
    ahead: new THREE.Vector3(),
    driveMul: 1,
    cinematic: 0, // 0 = Spiel, 1 = Titel-Kamerafahrt
    shakeOn: true,
  }
  const goal = new THREE.Vector3()
  const off = new THREE.Vector3()
  const ray = new THREE.Raycaster()
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  const ndc = new THREE.Vector2()

  /** f: { focus, vx, vz, driving, speed, heading, follow, time } */
  function update(dt, f) {
    // Vorausschau: beim Fahren deutlich, zu Fuß leicht
    const look = f.driving ? 0.55 : 0.18
    s.ahead.x = damp(s.ahead.x, f.vx * look, 2.5, dt)
    s.ahead.z = damp(s.ahead.z, f.vz * look, 2.5, dt)
    goal.set(f.focus.x + s.ahead.x, f.focus.y + 0.9, f.focus.z + s.ahead.z)
    const rate = f.driving ? 6 : 8
    s.target.x = damp(s.target.x, goal.x, rate, dt)
    s.target.y = damp(s.target.y, goal.y, rate, dt)
    s.target.z = damp(s.target.z, goal.z, rate, dt)
    // Abstand: Zoom × Fahrfaktor
    const want = f.driving ? 1.15 + Math.min(0.6, Math.max(0, f.speed - 6) / 55) : 1
    s.driveMul = damp(s.driveMul, want, 1.6, dt)
    s.dist = damp(s.dist, s.distGoal, 9, dt)
    if (f.driving && f.follow && f.speed > 7) {
      const behind = f.heading + Math.PI
      s.yawGoal =
        s.yaw + wrap(behind - s.yaw) * Math.min(1, dt * 0.9 * Math.min(1, (f.speed - 7) / 12))
    }
    // Titel: langsame Kreisfahrt
    if (s.cinematic > 0) s.yawGoal += dt * 0.05 * s.cinematic
    s.yaw = s.yaw + wrap(s.yawGoal - s.yaw) * Math.min(1, dt * 10)
    const d = s.dist * s.driveMul * (1 + s.cinematic * 0.35)
    const pitch = s.pitch - s.cinematic * 0.22
    off
      .set(Math.sin(s.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(s.yaw) * Math.cos(pitch))
      .multiplyScalar(d)
    camera.position.copy(s.target).add(off)
    camera.lookAt(s.target)
    // Nahschnitt: Hochhäuser, die höher als die Kamera sind, würden das Bild füllen. Der sichtbare Boden liegt immer
    // weiter als ~0,8 × Abstand entfernt – alles davor (nur hohe Bauteile nahe der Kamera) wird abgeschnitten.
    const near = Math.max(1, d * (0.3 + 0.15 * THREE.MathUtils.clamp((d - 26) / 30, 0, 1)))
    if (Math.abs(camera.near - near) > 0.05) {
      camera.near = near
      camera.updateProjectionMatrix()
    }
    // Erschütterung
    if (s.trauma > 0) {
      const k = s.shakeOn ? s.trauma * s.trauma : 0
      const t = f.time * 31
      camera.position.x += (Math.sin(t * 1.3) + Math.sin(t * 2.9)) * 0.35 * k
      camera.position.y += Math.sin(t * 1.7 + 1.3) * 0.3 * k
      camera.position.z += (Math.cos(t * 1.1) + Math.sin(t * 3.3)) * 0.35 * k
      camera.rotateZ(Math.sin(t * 2.1) * 0.02 * k)
      s.trauma = Math.max(0, s.trauma - dt * 1.4)
    }
    camera.updateMatrixWorld()
  }

  function zoom(steps) {
    s.distGoal = THREE.MathUtils.clamp(s.distGoal * ZOOM.step ** steps, ZOOM.min, s.maxZoom)
  }
  function rotate(rad) {
    s.yawGoal += rad
  }
  function shake(amount) {
    s.trauma = Math.min(1, s.trauma + amount)
  }
  function snap(focus) {
    s.target.set(focus.x, (focus.y ?? 0) + 0.9, focus.z)
    s.yaw = s.yawGoal
    s.dist = s.distGoal
  }

  /** Richtungen für die Steuerung: vorwärts = vom Betrachter weg, rechts = Bildschirm rechts (Welt, xz) */
  function basis() {
    return { fx: -Math.sin(s.yaw), fz: -Math.cos(s.yaw), rx: Math.cos(s.yaw), rz: -Math.sin(s.yaw) }
  }

  /** Sichtbarer Bodenbereich (Hüllrechteck der vier Bildecken auf y = 0) */
  function groundRect() {
    let x0 = Infinity
    let z0 = Infinity
    let x1 = -Infinity
    let z1 = -Infinity
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      ndc.set(x, y)
      ray.setFromCamera(ndc, camera)
      if (!ray.ray.intersectPlane(ground, hit)) {
        // Strahl über dem Horizont: in Blickrichtung begrenzen
        hit.copy(ray.ray.direction).multiplyScalar(250).add(ray.ray.origin)
      }
      x0 = Math.min(x0, hit.x)
      z0 = Math.min(z0, hit.z)
      x1 = Math.max(x1, hit.x)
      z1 = Math.max(z1, hit.z)
    }
    return { x0, z0, x1, z1 }
  }

  /** Bildschirmpunkt (NDC) → Bodenpunkt in Höhe y */
  function pick(nx, ny, y = 0, out = new THREE.Vector3()) {
    ndc.set(nx, ny)
    ray.setFromCamera(ndc, camera)
    ground.constant = -y
    const ok = ray.ray.intersectPlane(ground, out)
    ground.constant = 0
    return ok ? out : null
  }

  return { state: s, update, zoom, rotate, shake, snap, basis, groundRect, pick }
}
