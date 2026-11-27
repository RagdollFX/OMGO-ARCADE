// Third-Person-Kamera: weiches Nachziehen, Abstand und FOV wachsen mit Tempo/Boost, leichter Tilt im Drift,
// gedämpfte Höhe bei Sprüngen, kein Clipping durch Wände/Boden/Tunneldecke, Rückblick, drei Perspektiven.
import { KART } from '../shared/config.js'
import { clamp, damp, wrapAngle } from '../shared/math.js'

export const CAMERA_MODES = ['chase', 'far', 'hood']
const MODES = {
  chase: { dist: 7.4, height: 2.9, look: 6, lookY: 1.4, fov: 65 },
  far: { dist: 12, height: 4.8, look: 6, lookY: 1.6, fov: 66 },
  hood: { dist: -0.55, height: 2.35, look: 20, lookY: 1.8, fov: 78 },
}

export function createChaseCamera(camera, track) {
  let yaw = 0
  let x = 0
  let y = 5
  let z = 0
  let fov = 70
  let roll = 0
  let shake = 0
  let init = false
  const q = {}

  function snap(k) {
    yaw = k.yaw
    init = false
  }

  /**
   * @param k     Kart-Zustand (x, y, z, yaw, slip, v, boostT, drift, grounded)
   * @param o     { mode, lookBack, effects, sensitivity, intro: 0..1 (Kamerafahrt vor dem Start) }
   */
  function update(dt, k, o = {}) {
    const m = MODES[o.mode] ?? MODES.chase
    const sens = o.sensitivity ?? 1
    const sp = clamp(Math.abs(k.v) / KART.maxSpeed, 0, 1.6)
    const boosting = k.boostT > 0
    // Kamerarichtung folgt eher der Fahrtrichtung als der Nase: im Drift sieht man das Kart schräg (wie bei NFS)
    const target = k.yaw + (k.slip ?? 0) * 0.8
    if (!init) yaw = target
    yaw += wrapAngle(target - yaw) * Math.min(1, dt * 6 * sens)
    const dir = o.lookBack ? yaw + Math.PI : yaw
    const fx = Math.sin(dir)
    const fz = Math.cos(dir)
    let dist = m.dist + (m.dist > 0 ? sp * 1.3 + (boosting ? 0.8 : 0) : 0)
    let height = m.height + (m.dist > 0 ? sp * 0.25 : 0)
    if (o.lookBack && m.dist < 0) dist = 0.6
    // Intro: Kamerafahrt von vorn nach hinten
    let introYaw = 0
    if (o.intro > 0) {
      introYaw = o.intro * Math.PI * 0.9
      dist += o.intro * 8
      height += o.intro * 3
    }
    const cx = Math.sin(dir + introYaw)
    const cz = Math.cos(dir + introYaw)
    let tx = k.x - cx * dist
    let tz = k.z - cz * dist
    let ty = k.y + height

    // Kollision mit Wänden: in die Strecke zurückziehen
    track.query(tx, ty, tz, q)
    if (q.outside && !q.edgeVoid) {
      const over = Math.abs(q.lateral) - q.wall + 0.6
      tx -= Math.sign(q.lateral) * q.rx * over
      tz -= Math.sign(q.lateral) * q.rz * over
    }
    if (q.ground) {
      ty = Math.max(ty, q.groundY + 0.9)
      if (q.roof) ty = Math.min(ty, q.groundY + 6.2)
    }

    if (!init) {
      x = tx
      y = ty
      z = tz
      init = true
    }
    const rate = 12 * sens
    x = damp(x, tx, rate, dt)
    z = damp(z, tz, rate, dt)
    // Höhe in der Luft langsamer nachführen (keine harten Bewegungen bei Sprüngen)
    y = damp(y, ty, k.grounded ? 9 : 3.2, dt)
    if (o.intro > 0) {
      x = tx
      z = tz
      y = ty
    }

    camera.position.set(x, y, z)
    const lx = k.x + fx * m.look
    const lz = k.z + fz * m.look
    const ly = k.y + m.lookY
    camera.lookAt(lx, ly, lz)

    // Effekte: Drift-Tilt, FOV bei Tempo/Boost, kurzes Wackeln bei Treffern
    const fx2 = o.effects !== false
    roll = damp(roll, fx2 ? -(k.slip ?? 0) * 0.07 - (k.tilt ?? 0) * 0.05 : 0, 6, dt)
    camera.rotateZ(roll)
    const fovTarget = m.fov + (fx2 ? sp * 7 + (boosting ? 7 + (k.boostP ?? 0) * 6 : 0) : 0)
    fov = damp(fov, fovTarget, 4, dt)
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    if (fx2 && shake > 0) {
      shake = Math.max(0, shake - dt * 2.5)
      camera.position.x += (Math.random() - 0.5) * shake * 0.4
      camera.position.y += (Math.random() - 0.5) * shake * 0.3
    }
  }

  return {
    update,
    snap,
    shake(a) {
      shake = Math.max(shake, a)
    },
    get yaw() {
      return yaw
    },
  }
}
