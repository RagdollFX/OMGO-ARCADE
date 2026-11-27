// Fahrphysik eines Karts – ein fester Schritt (TICK) pro Aufruf.
//
// Reine Funktion auf dem Kart-Zustand (nur Zahlen, siehe PHYS_FIELDS), damit derselbe Code im Browser
// (Offline-Rennen und Client-Prediction im Multiplayer) und auf dem Server läuft. Alles, was mehrere Karts
// betrifft (Kollisionen untereinander, Items, Windschatten), regelt race.js.
//
// Fahrzeug-Rig: threejs-cannones-rigger baut aus einer Rig-Beschreibung ein cannon-es RaycastVehicle (carRig.js):
//   Karosserie als Starrkörper, vier Federbeine mit Raycast-Rädern, Reifenreibung mit Haft-/Gleitreibung.
//   Radlasten, Nicken und Wanken entstehen aus den Federkräften. Drift entsteht physikalisch: Handbremse
//   (Hinterräder blockieren), Bremsen beim Einlenken (Last nach vorn) oder Gas (Hinterräder drehen durch).
//   Die Drift-Erkennung (Funken, Mini-Turbo) liest nur den Schräglauf der Hinterachse.
//
// Dazu ein abklingender Stoßvektor (ex, ez) für Abpraller und Knockback. Vertikal: eigener Sprung/Fall.
import { KART, SURFACES, DRIFT, BOOST, AIR, TICK, HANDLING } from './config.js'
import { clamp, wrapAngle } from './math.js'
import { Vec3, RaycastVehicle } from 'cannon-es'
import { rigOf, loadRig, saveRig } from './carRig.js'

/** Eingabe-Bits (auch im Netzwerkprotokoll). */
export const BTN = { throttle: 1, brake: 2, drift: 4, item: 8, reset: 16, lookBack: 32 }

/** Alle Zahlenfelder des Physik-Zustands (Reihenfolge = Netzwerkformat). */
export const PHYS_FIELDS = [
  'x', 'y', 'z', 'yaw', 'v', 'vy', 'slip', 'ex', 'ez', 'steer',
  'grounded', 'drift', 'charge', 'hopT', 'yawRate', 'airT',
  'boostT', 'boostP', 'spinT', 'spinDir', 'slowT', 'invT', 'shieldT',
  'trickW', 'trick', 'slipT', 'fallT', 'resetCd', 'lastS', 'wallT', 'prevBtn', 'surfFx', 'landFx', 'boostFx', 'tilt',
  'exitT', 'rearSlip', 'wheelSpin', 'pitch', 'roll', 'rigY', 'rigVy', 'wPitch', 'wRoll', 'slideMask',
]

export function createKartPhysics(spawn) {
  const k = {}
  for (const f of PHYS_FIELDS) k[f] = 0
  k.x = spawn.x
  k.y = spawn.y
  k.z = spawn.z
  k.yaw = spawn.yaw
  k.grounded = 1
  k.lastS = spawn.s ?? 0
  return k
}

const SURF = Object.keys(SURFACES)

/** Boost auslösen: stärkerer Boost überschreibt, gleich starker verlängert. */
export function applyBoost(k, power, time) {
  if (power >= k.boostP || k.boostT <= 0) {
    k.boostP = power
    k.boostT = Math.max(k.boostT, time)
  } else {
    k.boostT = Math.max(k.boostT, time * 0.6)
  }
  k.boostFx = power
}

/** Kart an einen Rücksetzpunkt setzen. */
export function placeKart(k, p) {
  k.x = p.x
  k.y = p.y
  k.z = p.z
  k.yaw = p.yaw
  k.v = 0
  k.vy = 0
  k.ex = k.ez = 0
  k.slip = 0
  k.yawRate = 0
  k.exitT = 0
  k.rearSlip = 0
  k.wheelSpin = 0
  k.pitch = k.roll = k.rigY = k.rigVy = k.wPitch = k.wRoll = 0
  k.slideMask = 0
  k.drift = 0
  k.charge = 0
  k.grounded = 1
  k.airT = 0
  k.fallT = 0
  k.spinT = 0
  k.boostT = 0
  k.invT = Math.max(k.invT, KART.respawnInvuln)
}

const sharedQ = {} // Abfrageergebnis, wenn kein eigenes übergeben wird
const H = HANDLING
const FORWARD = new Vec3(0, 0, 1)

/** Größter Radeinschlag aus der Lenkung bei Tempo v (geschwindigkeitsabhängige Lenkübersetzung). */
export function steerAngleMax(v) {
  const sf = clamp(Math.abs(v) / KART.maxSpeed, 0, 1)
  return H.steerLow + (H.steerHigh - H.steerLow) * Math.pow(sf, H.steerCurve)
}

/**
 * Ein Physikschritt.
 * @param k      Kart-Zustand
 * @param btn    Eingabe-Bits (BTN)
 * @param steerIn Lenkung -1 (links) … 1 (rechts)
 * @param track  Strecke (builder.js)
 * @param opts   { frozen: Countdown läuft, controls: false = keine Steuerung, out: eigenes Abfrageobjekt je Kart }
 * @returns      Abfrage der Bodenposition (für race.js)
 */
export function stepKart(k, btn, steerIn, track, opts = {}) {
  const q = opts.out ?? sharedQ
  const dt = TICK
  const pressed = btn & ~k.prevBtn
  k.prevBtn = btn
  k.landFx = 0
  k.boostFx = 0

  // ---------- Timer ----------
  k.boostT = Math.max(0, k.boostT - dt)
  if (k.boostT <= 0) k.boostP = 0
  k.spinT = Math.max(0, k.spinT - dt)
  k.slowT = Math.max(0, k.slowT - dt)
  k.invT = Math.max(0, k.invT - dt)
  k.shieldT = Math.max(0, k.shieldT - dt)
  k.trickW = Math.max(0, k.trickW - dt)
  k.resetCd = Math.max(0, k.resetCd - dt)
  k.wallT = Math.max(0, k.wallT - dt)

  // ---------- Absturz: kurz warten, dann am letzten sicheren Punkt einsetzen ----------
  if (k.fallT > 0) {
    k.fallT -= dt
    k.vy = Math.max(-KART.maxFallSpeed, k.vy - KART.gravity * dt)
    k.y += k.vy * dt
    if (k.fallT <= 0) placeKart(k, track.resetPoint(k.lastS))
    track.query(k.x, k.y, k.z, q)
    return q
  }

  if (opts.frozen) {
    track.query(k.x, k.y, k.z, q)
    k.y = q.groundY
    k.steer += (steerIn - k.steer) * Math.min(1, dt * KART.steerResponse)
    return q
  }

  const controls = opts.controls !== false
  let throttle = controls && btn & BTN.throttle ? 1 : 0
  let brake = controls && btn & BTN.brake ? 1 : 0
  let steer = controls ? clamp(steerIn, -1, 1) : 0
  const spinning = k.spinT > 0
  if (spinning) {
    throttle = 0
    brake = 0
    steer = 0
  }
  const handbrake = controls && (btn & BTN.drift) !== 0 && !spinning

  // R: zurücksetzen
  if (controls && pressed & BTN.reset && k.resetCd <= 0 && !spinning) {
    k.resetCd = KART.resetCooldown
    placeKart(k, track.resetPoint(k.lastS))
    k.invT = KART.respawnInvuln
    track.query(k.x, k.y, k.z, q)
    return q
  }

  track.query(k.x, k.y, k.z, q)
  const surf = SURFACES[q.surface] ?? SURFACES.asphalt
  k.surfFx = SURF.indexOf(q.surface)
  const grounded = k.grounded === 1

  // ---------- Lenkung (Lenkgeschwindigkeit sinkt mit dem Tempo, zurück zur Mitte geht es schnell) ----------
  {
    const sf = clamp(Math.abs(k.v) / KART.maxSpeed, 0, 1)
    const outward = Math.abs(steer) > Math.abs(k.steer) && (Math.sign(steer) === Math.sign(k.steer) || k.steer === 0)
    const rate = outward ? H.steerSpeed + (H.steerSpeedHigh - H.steerSpeed) * sf : H.steerReturn
    k.steer += clamp(steer - k.steer, -rate * dt, rate * dt)
  }

  // ---------- Tempolimit ----------
  const boosting = k.boostT > 0
  let surfSpeed = surf.speed
  let surfAccel = surf.accel
  if (boosting && BOOST.offroadImmune) {
    surfSpeed = Math.max(surfSpeed, 0.98)
    surfAccel = Math.max(surfAccel, 1)
  }
  let limit = KART.maxSpeed * (grounded ? surfSpeed : 1)
  if (boosting) limit = KART.maxSpeed * (1 + k.boostP) * (grounded ? surfSpeed : 1)
  if (k.slowT > 0) limit *= 0.6

  // ---------- Trick in der Luft (nach Rampen) ----------
  if (controls && pressed & BTN.drift && k.trickW > 0 && !grounded) {
    k.trick = 1
    k.trickW = 0
  }
  if (k.hopT > 0) k.hopT = Math.max(0, k.hopT - dt)

  const heading0 = k.yaw + k.slip
  if (spinning) {
    // Treffer: das Auto dreht sich, die Fahrtrichtung gleicht sich langsam der Nase an
    k.drift = 0
    k.charge = 0
    k.yawRate = k.spinDir * 11 * (k.spinT / 1.2 + 0.25)
    k.yaw = wrapAngle(k.yaw + k.yawRate * dt)
    k.slip *= Math.exp(-4 * dt)
    k.v *= Math.exp(-2.4 * dt)
    relaxRig(k, dt)
  } else if (!grounded) {
    relaxRig(k, dt)
    // Luft: keine Reifenkräfte – leichte Lenkbarkeit, Fahrtrichtung bleibt
    k.yawRate += (-k.steer * KART.airSteer - k.yawRate) * Math.min(1, dt * 4)
    k.yaw = wrapAngle(k.yaw + k.yawRate * dt)
    // Flugrichtung gleicht sich sanft der Nase an (sonst landet man nach einem Sprung in einer Kurve quer)
    k.slip = wrapAngle(heading0 - k.yaw) * Math.exp(-KART.airAlign * dt)
  } else {
    integrateRig(k, { throttle, brake, handbrake, limit, surfAccel, grip: surf.grip, offroad: !!surf.offroad, boosting })
  }

  // ---------- Drift-Erkennung (Funken, Mini-Turbo) ----------
  const ra = Math.abs(k.rearSlip)
  if (!k.drift) {
    if (grounded && !spinning && ra > DRIFT.enterAngle && k.v > DRIFT.minSpeed) {
      k.drift = Math.sign(k.rearSlip)
      k.charge = 0
      k.exitT = 0
    }
  } else {
    if (grounded && k.v >= DRIFT.minSpeed * 0.9) k.charge += dt * DRIFT.chargeRate * clamp(ra / DRIFT.chargeSlip, 0, DRIFT.chargeMax)
    if (ra < DRIFT.exitAngle || Math.sign(k.rearSlip) === -k.drift) k.exitT += dt
    else k.exitT = 0
    const aborted = spinning || k.wallT > 0.15 || k.v < DRIFT.cancelSpeed
    if (k.exitT >= DRIFT.exitTime || aborted) {
      // Mini-Turbo, wenn das Auto sauber abgefangen wird (nicht bei Wand, Treffer oder zu wenig Tempo)
      if (!aborted) {
        const tier = driftTier(k.charge)
        if (tier > 0) {
          const b = DRIFT.boosts[tier - 1]
          applyBoost(k, b.power, b.time)
          k.boostFx = 10 + tier // Effekt-Kennung für die Darstellung
        }
      }
      k.drift = 0
      k.charge = 0
      k.exitT = 0
    }
  }
  const headingRate = spinning ? 0 : k.yawRate // für die Neigung

  const moveYaw = k.yaw + k.slip
  const fx = Math.sin(moveYaw)
  const fz = Math.cos(moveYaw)

  // ---------- Horizontale Bewegung ----------
  const damp = Math.exp(-KART.externalDamping * dt)
  k.ex *= damp
  k.ez *= damp
  const vx = fx * k.v + k.ex
  const vz = fz * k.v + k.ez
  k.x += vx * dt
  k.z += vz * dt

  // ---------- Vertikal ----------
  track.query(k.x, k.y, k.z, q)
  if (k.grounded) {
    if (!q.ground) {
      k.grounded = 0
      k.airT = 0
    } else if (q.groundY < k.y - KART.groundSnap && k.hopT <= 0) {
      // Kuppe oder Kante: abheben mit der bisherigen Steiggeschwindigkeit
      k.grounded = 0
      k.airT = 0
      k.vy = Math.max(-2, k.vy)
    } else if (k.hopT <= 0 || q.groundY > k.y) {
      const newY = q.groundY
      k.vy = clamp((newY - k.y) / dt, -12, 18)
      k.y = newY
      k.lastGY = newY
    }
  }
  if (!k.grounded) {
    k.airT += dt
    k.vy = Math.max(-KART.maxFallSpeed, k.vy - KART.gravity * dt)
    k.y += k.vy * dt
    if (q.ground && k.y <= q.groundY && k.vy <= 0) {
      // Landung
      k.y = q.groundY
      k.landFx = Math.min(1, -k.vy / 14) + 0.01
      // Landung: die Reifen fangen das Auto weitgehend in Fahrtrichtung ab
      k.slip *= KART.landAlign
      k.yawRate *= 0.5
      k.vy = 0
      k.grounded = 1
      if (k.trick) {
        k.trick = 0
        if (k.airT >= AIR.minTrickAir) {
          applyBoost(k, BOOST.trick.power, BOOST.trick.time)
          k.boostFx = 20
        }
      }
      k.airT = 0
      k.hopT = 0
    }
    // Abgrund
    if (!q.ground && k.y < q.groundY - 7) {
      k.fallT = KART.respawnDelay
      k.drift = 0
      k.charge = 0
    }
    if (q.ground && q.groundY > k.y + 1.6) {
      // unter eine höhere Ebene geraten (sollte nicht vorkommen): nach oben setzen
      k.y = q.groundY
    }
  }

  // ---------- Wände ----------
  if (q.outside && !q.edgeVoid) {
    const over = Math.abs(q.lateral) - q.wall
    const nx = -Math.sign(q.lateral) * q.rx // Normale zurück zur Fahrbahn
    const nz = -Math.sign(q.lateral) * q.rz
    k.x += nx * (over + 0.02)
    k.z += nz * (over + 0.02)
    // Anteil der Bewegung in die Wand
    const into = -(vx * nx + vz * nz)
    if (into > 0) {
      const frontal = clamp(into / Math.max(1, Math.abs(k.v)), 0, 1)
      k.v *= 1 - KART.wallSpeedLoss * frontal
      k.ex += nx * (into * 0.5 + KART.wallBounce * frontal * 0.4)
      k.ez += nz * (into * 0.5 + KART.wallBounce * frontal * 0.4)
      // Nase leicht an der Wand ausrichten
      const along = Math.atan2(q.tx, q.tz)
      const back = Math.atan2(-q.tx, -q.tz)
      const target = Math.abs(wrapAngle(along - k.yaw)) < Math.abs(wrapAngle(back - k.yaw)) ? along : back
      k.yaw = wrapAngle(k.yaw + wrapAngle(target - k.yaw) * Math.min(1, frontal * 0.35))
      if (into > 3) k.wallT = Math.min(0.5, into / 20)
      track.query(k.x, k.y, k.z, q)
    }
  }

  // ---------- Strecken-Elemente ----------
  if (k.grounded && q.ground) {
    for (const pad of track.pads) {
      if (pad.path === q.pathIndex && inZone(pad, q)) {
        applyBoost(k, BOOST.pad.power, BOOST.pad.time)
        if (k.v < KART.maxSpeed * 0.8) k.v = KART.maxSpeed * 0.8
        break
      }
    }
    for (const ramp of track.ramps) {
      if (ramp.path === q.pathIndex && inZone(ramp, q) && k.v > 8) {
        k.grounded = 0
        k.vy = ramp.power * (0.55 + 0.45 * clamp(k.v / KART.maxSpeed, 0, 1.3))
        k.y += 0.05
        k.airT = 0
        k.hopT = 0
        k.trickW = AIR.trickWindow
        k.trick = 0
        break
      }
    }
  }

  // sicherer Fortschritt für Rücksetzpunkte
  if (k.grounded && q.ground && q.onRoad && q.path.kind === 'main') k.lastS = q.s

  // Neigung (nur Optik, aber deterministisch mitgeführt)
  k.tilt += (clamp(-headingRate * k.v * 0.009, -0.25, 0.25) - k.tilt) * Math.min(1, dt * 6)
  return q
}

/**
 * Fahrzeug-Rig (threejs-cannones-rigger → cannon-es RaycastVehicle, s. carRig.js): ein Tick in H.substeps
 * Teilschritten. Hier werden nur die Bedienelemente des Autos gesetzt – Lenkwinkel der Vorderräder, Motorkraft an
 * den Hinterrädern, Bremsen, Handbremse, Reifen-Haftbeiwert (Haft-/Gleitreibung) – die Bewegung rechnet cannon-es.
 * Exportiert für OMGO UNDERWORLD (Open-World-Adapter: games/omgo-underworld/shared/vehicleSim.js): c.limit = Höchsttempo,
 * c.surfAccel = Beschleunigungsfaktor, c.grip = Haftungsfaktor je Fahrzeugtyp.
 */
export function integrateRig(k, c) {
  const r = rigOf(k)
  const V = r.vehicle
  const b = r.body
  loadRig(k, r)
  const n = H.substeps
  const h = TICK / n
  const fwd = new Vec3()
  let spin = 0
  let rearAlpha = 0
  let betaPrev = k.slip
  let slideMask = k.slideMask | 0
  for (let s = 0; s < n; s++) {
    // Fahrzeugachsen aus der Lage der Karosserie
    b.quaternion.vmult(FORWARD, fwd)
    const yaw = Math.atan2(fwd.x, fwd.z)
    const sy = Math.sin(yaw)
    const cy = Math.cos(yaw)
    const u = b.velocity.x * sy + b.velocity.z * cy
    const w = b.velocity.x * cy - b.velocity.z * sy
    const yr = b.angularVelocity.y
    const rearSlip = u > 1 ? Math.atan2(w - H.rearAxle * yr, Math.max(Math.abs(u), H.lowSpeed)) : 0

    // ----- Lenkung -----
    // Grip: die Taste hält das Lenkrad auf festem Einschlag (geschwindigkeitsabhängig), losgelassen stellt es sich
    // gerade. Rutscht das Heck, übernehmen die Hände des Fahrers: Vorderräder in Bewegungsrichtung der Vorderachse
    // (Nachlauf), Gegenlenken nach Driftwinkel (Soll aus der Taste: in die Kurve + Gas = Winkel halten,
    // los/gegen = abfangen) und gegen das Weiterdrehen. Wirkt nur über die Vorderreifen.
    const frontVel = H.caster * Math.atan2(w + H.frontAxle * yr, Math.max(Math.abs(u), H.lowSpeed))
    const cs = -k.steer
    const range = steerAngleMax(u)
    const gripDelta = cs * range
    const beta = Math.atan2(w, Math.max(Math.abs(u), 0.5))
    const betaRate = (beta - betaPrev) / h
    betaPrev = beta
    // Soll aus der Lenkung allein: in die Kurve = Winkel halten (ob das Heck draußen bleibt, entscheidet das Gas über
    // die Hinterreifen), los/gegen = abfangen
    const into = Math.max(0, -cs * Math.sign(beta))
    const betaTarget = Math.sign(beta) * H.driftAngle * into
    const away = (beta - betaTarget) * betaRate > 0 ? 1 : H.handsRateToward
    // In die Kurve: kein Sollwinkel – Gas und Hinterreifen bestimmen den Winkel; los/gegen: die Hände fangen ab
    const catchGain = into ? 0 : H.handsAngle
    const slideDelta = frontVel + catchGain * (beta - betaTarget) + H.handsRate * away * betaRate + cs * (into ? H.slideIn : H.slideLock)
    const hold = clamp((Math.abs(rearSlip) - H.holdFrom) / H.holdRange, 0, 1) * (u > 3 ? 1 : 0)
    const delta = clamp(gripDelta + (slideDelta - gripDelta) * hold, -H.maxWheelAngle, H.maxWheelAngle)
    V.setSteeringValue(delta)

    // ----- Antrieb und Bremsen (Masse = 1 → Kraft = Beschleunigung) -----
    let drive = 0
    let brakeA = 0
    let engineBrake = 0
    if (c.throttle && !c.brake) {
      if (u < -0.5) brakeA = KART.brakeDecel
      else if (u < c.limit) {
        const fade = clamp((c.limit - u) / (c.limit * 0.04), 0, 1) // Drehzahlbegrenzer am Tempolimit
        drive = KART.accel * c.surfAccel * (1 - KART.accelFalloff * clamp(u / KART.maxSpeed, 0, 1)) * fade
      }
    } else if (c.brake) {
      if (u > 0.5) brakeA = KART.brakeDecel
      else if (!c.throttle && u > -KART.reverseSpeed) drive = -KART.reverseAccel
    } else engineBrake = H.engineBrake * (c.offroad ? 1.8 : 1)
    // Traktionskontrolle: nur beim Geradeaus-Beschleunigen (Lenkung nahezu mittig, Heck steht nicht quer) –
    // eingelenkt darf das Heck mit Gas kommen (Power-Oversteer, Drift mit Gas spielen)
    const rearSliding = (slideMask & 12) !== 0
    if (drive > 0 && rearSliding && Math.abs(rearSlip) < H.peakSlip * 1.5 && Math.abs(k.steer) < H.tcSteer) drive *= 1 - H.tc * 0.6
    // RaycastVehicle: positive Motorkraft schiebt nach hinten (−Z) → Vorzeichen umdrehen
    V.applyEngineForce(-drive / 2)
    for (let i = 0; i < 4; i++) {
      const front = i < 2
      let br = 0
      if (brakeA) br += (brakeA * (front ? H.brakeFront : 1 - H.brakeFront)) / 2
      if (!front) br += engineBrake / 2
      if (!front && c.handbrake) br += H.handbrake
      // Bremse im RaycastVehicle = größter Roll-Reibungsimpuls je Schritt
      RaycastVehicle.prototype.setBrake.call(V, br * h, i)
      // Reifen: Haftreibung, solange das Rad nicht rutscht, sonst Gleitreibung; blockierte Räder gleiten
      const wi = V.wheelInfos[i]
      let mu = (H.grip / KART.gravity) * c.grip * (front ? H.frontGrip : H.rearGrip)
      // Reifenkurve: ein rutschendes Rad verliert Haftung erst mit wachsendem Schräglauf (Peak → Gleitreibung)
      if (slideMask & (1 << i)) {
        if (front) mu *= H.frontSlideFriction
        else mu *= 1 - (1 - H.slideFriction) * clamp((Math.abs(rearSlip) - H.peakSlip * H.slideFrom) / (H.peakSlip * H.slideOver), 0, 1)
      }
      if (!front && c.handbrake) mu *= H.handbrakeFriction
      // Reibungskreis: Antriebskraft am Hinterrad kostet Seitenhaftung (cannon rechnet den Antrieb hier nur zur
      // Hälfte an) – Gas in der Kurve bringt das Heck, Gas lösen gibt ihm die Haftung zurück
      if (!front && drive > 0) {
        const use = drive / 2 / Math.max(0.1, mu * KART.gravity * H.rearLoad)
        mu *= Math.sqrt(Math.max(0.2, 1 - H.combined * use * use))
      }
      // durchdrehendes Hinterrad (rutscht und Gas liegt an): noch weniger Seitenhalt – das hält den Drift
      if (!front && (slideMask & (1 << i)) !== 0 && drive > 0 && !c.handbrake) mu *= H.spinFriction
      wi.frictionSlip = mu
    }
    // Boost (Nitro) schiebt am Schwerpunkt, dazu Roll- und Luftwiderstand sowie Abbau von Übertempo
    const speed = Math.hypot(u, w)
    let push = c.boosting && u < c.limit && !c.brake ? BOOST.accel * 0.55 : 0
    let drag = H.rolling + H.aero * speed * speed
    if (speed > c.limit) drag += (speed - c.limit) * KART.overSpeedDecay + 4
    drag = Math.min(drag, speed / h)
    const dx = speed > 0.05 ? (b.velocity.x / speed) * drag : 0
    const dz = speed > 0.05 ? (b.velocity.z / speed) * drag : 0
    b.applyForce(new Vec3(sy * push - dx, 0, cy * push - dz))
    // Durchdrehende Hinterräder treiben weiter an: cannon skaliert beim Rutschen auch den Motorschub herunter,
    // ein durchdrehender Reifen setzt seine Leistung aber als Gleitreibung nach vorn um (am Rad, also mit Giermoment)
    if (drive > 0) {
      for (let i = 2; i < 4; i++) {
        if (!(slideMask & (1 << i))) continue
        const f = (drive / 2) * H.spinThrust
        const wx = V.wheelInfos[i].chassisConnectionPointLocal
        b.applyForce(new Vec3(sy * f, 0, cy * f), b.quaternion.vmult(new Vec3(wx.x, -0.3, wx.z)))
      }
    }

    r.world.step(h)

    slideMask = 0
    for (let i = 0; i < 4; i++) if (V.wheelInfos[i].sliding) slideMask |= 1 << i
    if ((slideMask & 12) && drive > 0) spin = 1
    rearAlpha += rearSlip / n
    // Stillstand: kein Zittern
    if (Math.hypot(b.velocity.x, b.velocity.z) < 0.05 && !drive) {
      b.velocity.x = 0
      b.velocity.z = 0
      b.angularVelocity.y *= 0.5
    }
  }
  saveRig(k, r)
  k.slideMask = slideMask
  k.rearSlip = k.v > 1 ? rearAlpha : 0
  k.wheelSpin = spin
}

/** Ohne Bodenkontakt / beim Schleudern: Federung entspannt, Karosserie richtet sich auf. */
function relaxRig(k, dt) {
  const f = Math.exp(-6 * dt)
  k.pitch *= f
  k.roll *= f
  k.wPitch = 0
  k.wRoll = 0
  k.rigVy = 0
  k.rigY = 0
  k.slideMask = 0
}

function inZone(z, qq) {
  let s = qq.s
  return s >= z.s0 && s <= z.s1 && qq.lateral >= z.l0 && qq.lateral <= z.l1
}

/** Drift-Stufe aus dem Charge (0 = noch kein Boost). */
export function driftTier(charge) {
  let t = 0
  for (const th of DRIFT.tiers) if (charge >= th) t++
  return t
}

/** Gesamtgeschwindigkeit (für HUD und Effekte). */
export function kartSpeed(k) {
  return Math.hypot(Math.sin(k.yaw + k.slip) * k.v + k.ex, Math.cos(k.yaw + k.slip) * k.v + k.ez)
}

/** Zustand kopieren (Prediction/Reconciliation). */
export function copyPhys(dst, src) {
  for (const f of PHYS_FIELDS) dst[f] = src[f]
  return dst
}
