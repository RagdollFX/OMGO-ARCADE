// Fahrzeug-Rig auf Basis von threejs-cannones-rigger (cannon-es RaycastVehicle).
//
// Der Rig wird wie ein Blender-Export beschrieben (Object3D mit userData-Markierungen: Fahrzeug, Karosserie-Box,
// Räder mit Antrieb/Lenkung) und vom ThreeJsCannonEsSceneRigger in ein cannon-es RaycastVehicle übersetzt:
// Karosserie als Starrkörper, je Rad ein Federbein (Raycast, Feder, Dämpfer) und Reifenreibung.
// Radlastverlagerung, Nicken, Wanken und Haftgrenzen entstehen dadurch physikalisch aus den Federkräften.
//
// Jedes Auto bekommt eine eigene kleine cannon-Welt (Karosserie + ebener Boden). Der gesamte Zustand steckt in den
// Zahlenfeldern des Kart-Zustands (PHYS_FIELDS) und wird vor jedem Schritt in die Welt geladen – so bleibt die
// Physik eine reine Funktion des Zustands: identisch auf dem Server, in der Client-Vorhersage und bei Bots.
// Höhenverlauf, Sprünge und Wände der Strecke regelt weiterhin physics.js.
import { World, Body, Box, Vec3, Quaternion, Material, ContactMaterial, NaiveBroadphase } from 'cannon-es'
import { Object3D } from 'three'
import { ThreeJsCannonEsSceneRigger } from 'threejs-cannones-rigger'
import { HANDLING as H, KART } from './config.js'

/** Rig-Beschreibung wie aus Blender (Maße in m, Masse normiert auf 1 → Kräfte = Beschleunigungen). */
function describeCar() {
  const root = new Object3D()
  const car = new Object3D()
  car.userData = { name: 'car', threejscannones_type: 'rvehicle', threejscannones_mass: 1 }
  root.add(car)
  const chassis = new Object3D()
  chassis.userData = { threejscannones_type: 'vehiclechasis' }
  chassis.scale.set(H.bodyHalfWidth, H.bodyHalfHeight, H.bodyHalfLength) // Box: Halbachsen
  car.add(chassis)
  const half = H.track / 2
  // Räder (x = links, z = vorn): Vorderachse lenkt, Hinterachse treibt an
  for (const [x, z, front] of [[half, H.frontAxle, true], [-half, H.frontAxle, true], [half, -H.rearAxle, false], [-half, -H.rearAxle, false]]) {
    const w = new Object3D()
    w.userData = { threejscannones_type: 'wheel', threejscannones_engine: !front, threejscannones_steer: front }
    w.position.set(x, -H.wheelDrop, z) // Rig-Konvention: Federweg in Ruhe = 1,5 × Abstand unter der Karosserie
    w.scale.setScalar(H.wheelRadius) // Rig-Konvention: Radius = Skalierung
    car.add(w)
  }
  root.updateMatrixWorld(true)
  return root
}

function buildRig() {
  const world = new World({ gravity: new Vec3(0, -KART.gravity, 0) })
  world.broadphase = new NaiveBroadphase()
  world.allowSleep = false
  const groundMat = new Material('ground')
  const bodyMat = new Material('body')
  world.addContactMaterial(new ContactMaterial(groundMat, bodyMat, { friction: 0.3, restitution: 0 }))
  // Boden als große flache Box (die Karosserie steht immer im Ursprung; cannon-Ebenen werden von Strahlen
  // nicht überall getroffen)
  const ground = new Body({ mass: 0, shape: new Box(new Vec3(50, 1, 50)), material: groundMat })
  ground.position.set(0, -1, 0)
  world.addBody(ground)

  const rigger = new ThreeJsCannonEsSceneRigger(world, describeCar())
  const vehicle = rigger.newVehicle('car')
  vehicle.chassisBody.material = bodyMat
  vehicle.chassisBody.linearDamping = 0
  vehicle.chassisBody.angularDamping = 0
  vehicle.updateWheelsConfig({
    suspensionStiffness: H.suspensionStiffness,
    dampingRelaxation: H.dampingRelaxation,
    dampingCompression: H.dampingCompression,
    maxSuspensionTravel: H.maxSuspensionTravel,
    rollInfluence: H.rollInfluence,
    useCustomSlidingRotationalSpeed: false,
  })
  // Ruhelage des Federbeins: Karosserie steht in Fahrhöhe
  const rest = vehicle.wheelInfos[0].suspensionRestLength
  const sag = KART.gravity / (4 * H.suspensionStiffness)
  return { world, vehicle, body: vehicle.chassisBody, rideY: rest - sag + H.wheelRadius }
}

const RIG = Symbol('rig')
/** Rig eines Karts (einmal je Zustandsobjekt; nicht Teil des Netzwerkzustands). */
export function rigOf(k) {
  if (!k[RIG]) Object.defineProperty(k, RIG, { value: buildRig(), enumerable: false })
  return k[RIG]
}

/** Fahrhöhe der Karosserie in Ruhe (für frische Zustände). */
let restY = null
export function rigRestY() {
  if (restY == null) restY = buildRig().rideY
  return restY
}

const qYaw = new Quaternion()
const qTilt = new Quaternion()
const tmp = new Vec3()
const FWD = new Vec3()
const LEFT = new Vec3()

/** Zustand → cannon-Körper (Position immer im Ursprung: der ebene Boden ist überall gleich). */
export function loadRig(k, r) {
  const b = r.body
  qYaw.setFromAxisAngle(new Vec3(0, 1, 0), k.yaw)
  qTilt.setFromEuler(k.pitch, 0, k.roll, 'YZX')
  qYaw.mult(qTilt, b.quaternion)
  b.position.set(0, k.rigY || r.rideY, 0)
  const sy = Math.sin(k.yaw)
  const cy = Math.cos(k.yaw)
  FWD.set(sy, 0, cy)
  LEFT.set(cy, 0, -sy)
  const u = k.v * Math.cos(k.slip)
  const w = k.v * Math.sin(k.slip)
  b.velocity.set(FWD.x * u + LEFT.x * w, k.rigVy, FWD.z * u + LEFT.z * w)
  b.angularVelocity.set(LEFT.x * k.wPitch + FWD.x * k.wRoll, k.yawRate, LEFT.z * k.wPitch + FWD.z * k.wRoll)
  b.force.setZero()
  b.torque.setZero()
  b.previousPosition.copy(b.position)
  b.interpolatedPosition.copy(b.position)
  b.previousQuaternion.copy(b.quaternion)
  b.interpolatedQuaternion.copy(b.quaternion)
}

/** cannon-Körper → Zustand (Gier, Nicken, Wanken, Geschwindigkeit in Fahrzeugachsen). */
export function saveRig(k, r) {
  const b = r.body
  const q = b.quaternion
  // Gierwinkel aus der Vorwärtsachse, Nicken/Wanken relativ dazu
  q.vmult(new Vec3(0, 0, 1), tmp)
  const yaw = Math.atan2(tmp.x, tmp.z)
  qYaw.setFromAxisAngle(new Vec3(0, 1, 0), -yaw)
  qYaw.mult(q, qTilt)
  const e = new Vec3()
  qTilt.toEuler(e, 'YZX')
  k.pitch = e.x
  k.roll = e.z
  k.yaw = yaw
  const sy = Math.sin(yaw)
  const cy = Math.cos(yaw)
  const u = b.velocity.x * sy + b.velocity.z * cy
  const w = b.velocity.x * cy - b.velocity.z * sy
  const spd = Math.hypot(u, w)
  if (u >= -0.3) {
    k.v = spd
    k.slip = spd > 0.05 ? Math.atan2(w, u) : 0
  } else {
    k.v = -spd
    k.slip = Math.atan2(-w, -u)
  }
  k.rigVy = b.velocity.y
  k.rigY = b.position.y
  k.yawRate = b.angularVelocity.y
  k.wPitch = b.angularVelocity.x * cy - b.angularVelocity.z * sy
  k.wRoll = b.angularVelocity.x * sy + b.angularVelocity.z * cy
  return { u, w }
}
