// Polizeiverfolgung im Arcade-Menü – Hintergrund-Show und Minispiel "INPUT TEST".
//
// Fahren: jedes Auto nutzt das Fahrzeug-Rig von OMGO RACING (stepKart: cannon-es RaycastVehicle mit Federbeinen
// und Reifenreibung). Drifts entstehen physikalisch aus Handbremse und Lastwechsel.
//
// Kollisionen als Starrkörper: jedes Auto ist ein Quader mit Masse und Trägheitsmoment. Berührungen werden als
// Kontakt-Bedingungen gelöst (Separating Axis Test zwischen gedrehten Rechtecken → Kontaktpunkt, Normale,
// Eindringtiefe; dann Stoßimpuls mit Restitution und Reibungsimpuls am Kontaktpunkt, inklusive Drehimpuls, und
// Lagekorrektur). Das Ergebnis geht zurück in den Rig-Zustand (Tempo, Schräglauf, Gierrate) – ein Treffer am Heck
// dreht das Auto also physikalisch weg. Die Felswände links und rechts sind feste Kontakt-Bedingungen.
//
// Schaden: aus der Aufprallgeschwindigkeit entlang der Normalen; wer mit der Front rammt, nimmt weniger.
//
// Ablauf im Spiel (chaseGame.mode): intro/countdown – alle fahren automatisch, play – der Spieler steuert den
// Gangster, die Polizei rammt; over – Spieler zerstört.
import * as THREE from 'three'
import { stepKart, createKartPhysics, placeKart, applyBoost, BTN } from '../games/omgo-racing/shared/physics.js'
import { TICK } from '../games/omgo-racing/shared/config.js'
import { bend, project, pathYaw, pathSlope, pathCurvature, PERIOD } from './canyonPath.js'
import { carGeometries, carMaterials, lightPoolMaterial } from './chaseCars.js'
import { chaseGame, finishChaseGame } from './chaseGame.js'

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt))
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// ---------- Spielwerte ----------
const WALL = 15.5 // Felswand (seitlicher Abstand zur Mitte)
const LANE = 10 // KI fährt innerhalb dieser Spur
const PLAYER_HP = 100
const POLICE_HP = 70
const DAMAGE = 1.6 // Schaden je m/s Aufprall über der Schwelle
const DAMAGE_FROM = 3 // m/s – darunter nur Lackkratzer
const RAM_FACTOR = 0.35 // wer mit der Front trifft, nimmt nur diesen Anteil
const WALL_DAMAGE = 0.35
const RESTITUTION = 0.22
const FRICTION = 0.45
const HP_PACK = 30
const HURT_PAUSE = 0.4 // s zwischen zwei Treffern desselben Autos
const GRACE = 1.5 // s nach dem Start: Spieler unverwundbar
// Power: lädt durch Drifts. Antippen (Strg/Shift, Controller X) = Dash in Lenkrichtung, Halten = Nitro
const POWER_START = 50
const POWER_DRIFT = 16 // Power je Sekunde Drift (bei deutlichem Schräglauf, mehr bei stärkerem)
const POWER_WRECK = 15 // Bonus je zerstörtem Streifenwagen
const DASH_COST = 25
const DASH_SPEED = 17 // m/s Geschwindigkeitsstoß
const DASH_ANGLE = 1.0 // rad: so weit zur Seite bei vollem Lenkeinschlag
const DASH_TIME = 0.5 // s: Rammwirkung nach dem Dash
const DASH_MASS = 2.2 // wirkt beim Rammen so viel schwerer
const DASH_DAMAGE = 2.6 // Schaden am Gegner im Dash …
const DASH_GUARD = 0.3 // … eigener Schaden im Dash
const TAP_TIME = 0.25 // kürzer gedrückt = Antippen (Dash), länger = Halten (Nitro)
const DASH_STEER = 0.3 // Dash nur mit Lenkeinschlag ab diesem Wert
const NITRO_DRAIN = 45 // Power je Sekunde
const NITRO_ACCEL = 30 // m/s² zusätzlicher Schub
const RAMP_UP = 4 // s, bis die Polizei voll angreift
const POLICE_STEPS = [[0, 2], [35, 3], [80, 4], [140, 5]] // ab Sekunde → Streifenwagen

// Ebene, endlose Strecke für das Rig (Wände regelt die Kontakt-Physik unten)
const MENU_PATH = { kind: 'menu' }
const flatTrack = {
  pads: [],
  ramps: [],
  query(x, y, z, out = {}) {
    out.ground = true
    out.groundY = 0
    out.surface = 'asphalt'
    out.outside = false
    out.edgeVoid = false
    out.onRoad = true
    out.path = MENU_PATH
    out.pathIndex = 0
    out.s = 0
    out.lateral = 0
    out.wall = 99
    out.tx = 0
    out.tz = 1
    out.rx = 1
    out.rz = 0
    return out
  },
  resetPoint() {
    return { x: 0, y: 0, z: 0, yaw: Math.PI }
  },
}

// ---------- Partikel (Funken, Rauch, Sammel-Effekte) ----------
function particles(n, srgbOut, additive) {
  const g = new THREE.BufferGeometry()
  const attr = (k, size) => {
    const a = new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute(k, a)
    return a
  }
  const pos = attr('position', 3)
  const col = attr('aColor', 3)
  const life = attr('aLife', 1)
  const size = attr('aSize', 1)
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uScale: { value: 1000 } },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aLife, aSize;
      uniform float uScale;
      varying vec3 vColor;
      varying float vLife;
      void main() {
        vColor = aColor;
        vLife = aLife;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aLife > 0.0 ? max(aSize * uScale / -mv.z, 1.0) : 0.0;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, ${additive ? '0.0' : '0.2'}, d) * min(1.0, vLife * 2.5);
        gl_FragColor = vec4(vColor, a * ${additive ? '1.6' : '0.75'});
        ${additive ? '' : srgbOut}
      }
    `,
  })
  const points = new THREE.Points(g, m)
  points.frustumCulled = false
  const vel = new Float32Array(n * 3)
  const decay = new Float32Array(n)
  const grow = new Float32Array(n)
  const grav = new Float32Array(n)
  let next = 0
  return {
    points,
    emit(x, y, z, vx, vy, vz, color, sz, lifeTime, gravity = 0, growth = 0) {
      const k = next
      next = (next + 1) % n
      pos.array.set([x, y, z], k * 3)
      vel.set([vx, vy, vz], k * 3)
      col.array.set(color, k * 3)
      life.array[k] = 1
      size.array[k] = sz
      decay[k] = 1 / lifeTime
      grav[k] = gravity
      grow[k] = growth
    },
    update(dt) {
      const p = pos.array
      const drag = 1 - dt * 1.6
      for (let k = 0; k < n; k++) {
        if (life.array[k] <= 0) continue
        life.array[k] = Math.max(0, life.array[k] - decay[k] * dt)
        vel[k * 3] *= drag
        vel[k * 3 + 1] = vel[k * 3 + 1] * drag - grav[k] * dt
        vel[k * 3 + 2] *= drag
        p[k * 3] += vel[k * 3] * dt
        p[k * 3 + 1] = Math.max(0.05, p[k * 3 + 1] + vel[k * 3 + 1] * dt)
        p[k * 3 + 2] += vel[k * 3 + 2] * dt
        size.array[k] += grow[k] * dt
      }
      pos.needsUpdate = col.needsUpdate = life.needsUpdate = size.needsUpdate = true
    },
    shift(dz) {
      for (let k = 0; k < n; k++) pos.array[k * 3 + 2] += dz
    },
    setScale(s) {
      m.uniforms.uScale.value = s
    },
    dispose() {
      g.dispose()
      m.dispose()
    },
  }
}

const SPARK = [1, 0.62, 0.2]
const SPARK_HOT = [1, 0.9, 0.55]
const SMOKE = [0.14, 0.1, 0.2]
const SMOKE_FIRE = [0.6, 0.22, 0.08]
const GOLD = [1, 0.8, 0.25]
const HEAL = [0.35, 1, 0.55]
const DASH_FX = [0.25, 0.85, 1]
const DASH_HOT = [0.85, 0.5, 1]

/**
 * @param scene   three.js-Szene
 * @param srgbOut GLSL-Zeile für die Farbausgabe der Szene
 * @param fog     Nebelfarbe (THREE.Color)
 * @param startS  Startpunkt auf der Strecke
 */
export function createChase(scene, { srgbOut, fog, startS = 0 }) {
  const geo = carGeometries()
  const mats = carMaterials(srgbOut, fog)
  const disposables = [mats.solid]
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  disposables.push(poolGeo)
  const fx = particles(900, srgbOut, true)
  const smoke = particles(500, srgbOut, false)
  scene.add(fx.points, smoke.points)

  const pt = {}
  const pr = {}
  const cars = []

  // ---------- Fahrzeuge ----------
  function makeCar(type, gap = 0, side = 0) {
    const g = type === 'police' ? geo.police : geo.gangster
    const sp = g.spec
    const root = new THREE.Group()
    const chassis = new THREE.Group()
    chassis.position.y = 0.6 // Drehpunkt für Nicken/Wanken etwa im Schwerpunkt
    root.add(chassis)
    const addMesh = (parent, geometry, material, y = -0.6) => {
      if (!geometry) return null
      const m = new THREE.Mesh(geometry, material)
      m.position.y = y
      parent.add(m)
      return m
    }
    const bodyMat = mats.solid.clone() // eigenes Material: Schaden dunkelt den Lack ab
    disposables.push(bodyMat)
    addMesh(chassis, g.body.solid, bodyMat)
    const glowMat = mats.glow()
    disposables.push(glowMat)
    addMesh(chassis, g.body.glow, glowMat)

    let red = null
    let blue = null
    if (type === 'police') {
      red = mats.glow()
      blue = mats.glow()
      disposables.push(red, blue)
      addMesh(chassis, g.red.glow, red)
      addMesh(chassis, g.blue.glow, blue)
    }

    const wheels = []
    const track = sp.W / 2 - 0.17
    for (const [x, z, front] of [[track, sp.wheels[0], true], [-track, sp.wheels[0], true], [track, sp.wheels[1], false], [-track, sp.wheels[1], false]]) {
      const pivot = new THREE.Group()
      pivot.position.set(x, sp.wr, z)
      const spin = new THREE.Group()
      pivot.add(spin)
      addMesh(spin, g.wheel.solid, mats.solid, 0)
      root.add(pivot)
      wheels.push({ pivot, spin, front })
    }

    const headPool = new THREE.Mesh(poolGeo, lightPoolMaterial(srgbOut))
    headPool.material.uniforms.uColor.value.set('#ffe7c2')
    headPool.material.uniforms.uIntensity.value = 0.45
    headPool.scale.set(4.5, 1, 9)
    headPool.position.set(0, 0.05, sp.L / 2 + 4)
    root.add(headPool)
    disposables.push(headPool.material)
    let flashPool = null
    if (type === 'police') {
      flashPool = new THREE.Mesh(poolGeo, lightPoolMaterial(srgbOut))
      flashPool.scale.set(11, 1, 11)
      flashPool.position.set(0, 0.06, -0.3)
      root.add(flashPool)
      disposables.push(flashPool.material)
    }
    scene.add(root)

    const mass = type === 'police' ? 1.06 : 1
    const car = {
      type,
      gap,
      side,
      k: createKartPhysics({ x: 0, y: 0, z: 0, yaw: 0 }),
      q: {},
      s: 0,
      u: side * 3,
      root,
      chassis,
      wheels,
      red,
      blue,
      flashPool,
      headPool,
      glowMat,
      bodyMat,
      wr: sp.wr,
      hx: sp.W / 2,
      hz: sp.L / 2,
      mass,
      inertia: (mass * (sp.L * sp.L + sp.W * sp.W)) / 12,
      hp: type === 'police' ? POLICE_HP : PLAYER_HP,
      hpMax: type === 'police' ? POLICE_HP : PLAYER_HP,
      wreckT: 0, // > 0: zerstört seit … s
      wheelAngle: 0,
      driftT: 0,
      driftDir: 1,
      driftCd: 1 + Math.random(),
      stuckT: 0,
      ramCd: 0,
      resetCd: 0,
      hurtCd: 0,
      lastHurt: 0,
      dashT: 0,
      m: mass, // wirksame Masse/Trägheit (im Dash größer)
      I: (mass * (sp.L * sp.L + sp.W * sp.W)) / 12,
      phase: Math.random() * 6,
      // Zustand am Anfang des laufenden Physik-Ticks (für die Interpolation beim Zeichnen)
      prev: { x: 0, y: 0, z: 0, yaw: 0, s: 0 },
      // gezeichnete (interpolierte) Lage – auch für die Kamera
      rx: 0,
      ry: 0,
      rz: 0,
      ryaw: 0,
    }
    cars.push(car)
    return car
  }

  function removeCar(car) {
    scene.remove(car.root)
    cars.splice(cars.indexOf(car), 1)
  }

  function placeCar(car, s, u, v) {
    bend(u, 0, s, pt)
    placeKart(car.k, { x: pt.x, y: 0, z: pt.z, yaw: pathYaw(s) })
    car.k.invT = 0
    car.k.v = v
    car.s = s
    car.u = u
    snapPrev(car) // Teleport: nicht über die Strecke interpolieren
  }

  function snapPrev(car) {
    const { k, prev } = car
    prev.x = k.x
    prev.y = k.y
    prev.z = k.z
    prev.yaw = k.yaw
    prev.s = car.s
  }

  const player = makeCar('gangster')
  placeCar(player, startS + 40, 0, 38)
  for (const [gap, side] of [[11, 1], [21, -1]]) placeCar(makeCar('police', gap, side), startS + 40 - gap, side * 3, 38)

  // ---------- Sammelobjekte ----------
  const items = []
  let spawnS = 0
  let groupNo = 0

  function addItem(type, s, u) {
    const g = type === 'coin' ? geo.coin : geo.health
    const root = new THREE.Group()
    if (g.solid) root.add(new THREE.Mesh(g.solid, mats.solid))
    if (g.glow) {
      const gm = mats.glow()
      gm.uniforms.uIntensity.value = type === 'coin' ? 0.32 : 0.55
      disposables.push(gm)
      root.add(new THREE.Mesh(g.glow, gm))
    }
    const pool = new THREE.Mesh(poolGeo, lightPoolMaterial(srgbOut))
    pool.material.uniforms.uColor.value.set(type === 'coin' ? '#ffc12e' : '#ff3048')
    pool.material.uniforms.uIntensity.value = 0.5
    pool.scale.set(3, 1, 3)
    disposables.push(pool.material)
    bend(u, 0, s, pt)
    root.position.set(pt.x, 0, pt.z)
    pool.position.set(pt.x, 0.07, pt.z)
    scene.add(root, pool)
    items.push({ type, s, u, root, pool, phase: Math.random() * 6 })
  }

  function clearItems() {
    for (const it of items) scene.remove(it.root, it.pool)
    items.length = 0
  }

  function spawnItems() {
    while (spawnS < player.s + 230) {
      groupNo++
      if (groupNo % 7 === 0) addItem('health', spawnS, (Math.random() - 0.5) * 2 * (LANE - 1))
      else {
        // Münzreihe, leicht geschwungen
        const n = 4 + Math.floor(Math.random() * 3)
        const u0 = (Math.random() - 0.5) * 2 * (LANE - 2)
        const bendU = (Math.random() - 0.5) * 6
        for (let i = 0; i < n; i++) addItem('coin', spawnS + i * 4.5, clamp(u0 + bendU * Math.sin((i / n) * Math.PI), -LANE, LANE))
      }
      spawnS += 38 + Math.random() * 30
    }
  }

  // ---------- Fahrzeugachsen und Geschwindigkeit in Weltkoordinaten ----------
  function axes(car) {
    const y = car.k.yaw
    return { fx: Math.sin(y), fz: Math.cos(y), lx: Math.cos(y), lz: -Math.sin(y) }
  }
  function worldVel(car) {
    const { k } = car
    const a = axes(car)
    const u = k.v * Math.cos(k.slip)
    const w = k.v * Math.sin(k.slip)
    return { x: a.fx * u + a.lx * w + k.ex, z: a.fz * u + a.lz * w + k.ez }
  }
  /** Weltgeschwindigkeit zurück in den Rig-Zustand (Tempo + Schräglauf in Fahrzeugachsen) */
  function setWorldVel(car, vx, vz) {
    const { k } = car
    const a = axes(car)
    const u = vx * a.fx + vz * a.fz
    const w = vx * a.lx + vz * a.lz
    const spd = Math.hypot(u, w)
    if (u >= -0.3) {
      k.v = spd
      k.slip = spd > 0.05 ? Math.atan2(w, u) : 0
    } else {
      k.v = -spd
      k.slip = Math.atan2(-w, -u)
    }
    k.ex = 0
    k.ez = 0
  }

  // ---------- Schaden ----------
  let onHit = null
  const playing = () => chaseGame.mode === 'play'

  function damage(car, amount, cx, cz) {
    if (amount <= 0 || car.wreckT > 0) return
    if (!playing()) return // vor dem Start und im Menü: nur Show
    if (car === player && chaseGame.time < GRACE) return
    // Anhaltender Kontakt (Schieben, Schleifen) zählt nicht in jedem Physikschritt: kurze Trefferpause,
    // ein härterer Treffer in der Pause zählt nur mit dem Überschuss
    if (car.hurtCd > 0) {
      if (amount <= car.lastHurt) return
      const extra = amount - car.lastHurt
      car.lastHurt = amount
      amount = extra
    } else car.lastHurt = amount
    car.hurtCd = HURT_PAUSE
    car.hp = Math.max(0, car.hp - amount)
    if (car === player) chaseGame.hit++
    if (car.hp <= 0) wreck(car, cx, cz)
  }

  function wreck(car, cx, cz) {
    car.wreckT = 0.001
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 4 + Math.random() * 12
      fx.emit(cx, 0.8, cz, Math.cos(a) * sp, 2 + Math.random() * 9, Math.sin(a) * sp, i % 3 ? SPARK : SPARK_HOT, 0.25 + Math.random() * 0.3, 0.6 + Math.random() * 0.8, 9)
    }
    for (let i = 0; i < 24; i++) smoke.emit(cx + (Math.random() - 0.5) * 2, 1, cz + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3, i % 2 ? SMOKE : SMOKE_FIRE, 1.6, 1.6 + Math.random(), -0.6, 1.8)
    if (car === player) {
      onHit?.(1)
      finishChaseGame()
    } else {
      chaseGame.wrecked++
      if (playing()) chaseGame.power = Math.min(100, chaseGame.power + POWER_WRECK)
    }
  }

  function sparksAt(x, z, vx, vz, strength) {
    const n = Math.min(40, Math.round(strength * 2.5))
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 2 + Math.random() * 7
      fx.emit(x, 0.5 + Math.random() * 0.6, z, vx * 0.5 + Math.cos(a) * sp, 1 + Math.random() * 5, vz * 0.5 + Math.sin(a) * sp, Math.random() < 0.3 ? SPARK_HOT : SPARK, 0.12 + Math.random() * 0.18, 0.3 + Math.random() * 0.5, 14)
    }
  }

  // ---------- Kontakt-Bedingungen ----------
  function corners(car, out) {
    const { k, hx, hz } = car
    const a = axes(car)
    let i = 0
    for (const sz of [1, -1])
      for (const sx of [1, -1]) {
        out[i++] = k.x + a.fx * hz * sz + a.lx * hx * sx
        out[i++] = k.z + a.fz * hz * sz + a.lz * hx * sx
      }
    return out
  }
  const ca = new Float32Array(8)
  const cb = new Float32Array(8)

  /** Impuls (jx, jz) am Kontaktpunkt (rx, rz relativ zum Schwerpunkt): lineare und Drehwirkung */
  function applyImpulse(car, vel, jx, jz, rx, rz) {
    vel.x += jx / car.m
    vel.z += jz / car.m
    car.k.yawRate += (rz * jx - rx * jz) / car.I
  }

  function collidePair(A, B) {
    const kA = A.k
    const kB = B.k
    const dx = kB.x - kA.x
    const dz = kB.z - kA.z
    if (dx * dx + dz * dz > 49) return
    const aA = axes(A)
    const aB = axes(B)
    // Separating Axis Test (4 Achsen)
    const list = [[aA.fx, aA.fz, 0], [aA.lx, aA.lz, 0], [aB.fx, aB.fz, 1], [aB.lx, aB.lz, 1]]
    let best = Infinity
    let nx = 0
    let nz = 0
    let ref = 0
    for (const [x, z, owner] of list) {
      const rA = A.hz * Math.abs(aA.fx * x + aA.fz * z) + A.hx * Math.abs(aA.lx * x + aA.lz * z)
      const rB = B.hz * Math.abs(aB.fx * x + aB.fz * z) + B.hx * Math.abs(aB.lx * x + aB.lz * z)
      const d = dx * x + dz * z
      const over = rA + rB - Math.abs(d)
      if (over <= 0) return
      if (over < best) {
        best = over
        nx = d < 0 ? -x : x
        nz = d < 0 ? -z : z
        ref = owner
      }
    }
    // Kontaktpunkt: tiefste Ecke des jeweils anderen Autos
    let px = 0
    let pz = 0
    if (ref === 0) {
      corners(B, cb)
      let m = Infinity
      for (let i = 0; i < 8; i += 2) {
        const p = cb[i] * nx + cb[i + 1] * nz
        if (p < m) {
          m = p
          px = cb[i]
          pz = cb[i + 1]
        }
      }
    } else {
      corners(A, ca)
      let m = -Infinity
      for (let i = 0; i < 8; i += 2) {
        const p = ca[i] * nx + ca[i + 1] * nz
        if (p > m) {
          m = p
          px = ca[i]
          pz = ca[i + 1]
        }
      }
    }
    const rAx = px - kA.x
    const rAz = pz - kA.z
    const rBx = px - kB.x
    const rBz = pz - kB.z
    const vA = worldVel(A)
    const vB = worldVel(B)
    // Geschwindigkeit der Kontaktpunkte (linear + Drehung um die Hochachse)
    const rvx = vB.x + kB.yawRate * rBz - (vA.x + kA.yawRate * rAz)
    const rvz = vB.z - kB.yawRate * rBx - (vA.z - kA.yawRate * rAx)
    const vn = rvx * nx + rvz * nz

    // Lagekorrektur nach Masse
    const invA = 1 / A.m
    const invB = 1 / B.m
    const corr = (Math.max(0, best - 0.01) * 0.8) / (invA + invB)
    kA.x -= nx * corr * invA
    kA.z -= nz * corr * invA
    kB.x += nx * corr * invB
    kB.z += nz * corr * invB
    if (vn >= 0) return

    const cA = rAz * nx - rAx * nz
    const cB = rBz * nx - rBx * nz
    const j = (-(1 + RESTITUTION) * vn) / (invA + invB + (cA * cA) / A.I + (cB * cB) / B.I)
    applyImpulse(A, vA, -nx * j, -nz * j, rAx, rAz)
    applyImpulse(B, vB, nx * j, nz * j, rBx, rBz)
    // Reibung entlang der Berührfläche
    const tx = -nz
    const tz = nx
    const vt = rvx * tx + rvz * tz
    const tA = rAz * tx - rAx * tz
    const tB = rBz * tx - rBx * tz
    const jt = clamp(-vt / (invA + invB + (tA * tA) / A.I + (tB * tB) / B.I), -FRICTION * j, FRICTION * j)
    applyImpulse(A, vA, -tx * jt, -tz * jt, rAx, rAz)
    applyImpulse(B, vB, tx * jt, tz * jt, rBx, rBz)
    setWorldVel(A, vA.x, vA.z)
    setWorldVel(B, vB.x, vB.z)
    // Karosserie wankt beim Einschlag
    const impact = -vn
    kA.wRoll += (rAx * nz - rAz * nx) * 0.05 * Math.min(10, impact)
    kB.wRoll -= (rBx * nz - rBz * nx) * 0.05 * Math.min(10, impact)

    if (impact > 1.5) sparksAt(px, pz, (vA.x + vB.x) / 2, (vA.z + vB.z) / 2, impact)
    if (impact > DAMAGE_FROM) {
      const base = (impact - DAMAGE_FROM) * DAMAGE
      // Rammt ein Auto mit der Front (Kontakt vorn und Front zeigt zum anderen), nimmt es weniger
      const ramA = rAx * aA.fx + rAz * aA.fz > A.hz * 0.5 && aA.fx * nx + aA.fz * nz > 0.5
      const ramB = rBx * aB.fx + rBz * aB.fz > B.hz * 0.5 && -(aB.fx * nx + aB.fz * nz) > 0.5
      const both = A.type === 'police' && B.type === 'police' ? 0.4 : 1
      // Dash: der Spieler trifft härter und steckt weniger ein
      const dashA = A.dashT > 0 ? DASH_GUARD : B.dashT > 0 ? DASH_DAMAGE : 1
      const dashB = B.dashT > 0 ? DASH_GUARD : A.dashT > 0 ? DASH_DAMAGE : 1
      damage(A, base * (ramA ? RAM_FACTOR : 1) * both * dashA, px, pz)
      damage(B, base * (ramB ? RAM_FACTOR : 1) * both * dashB, px, pz)
      if (A === player || B === player) onHit?.(Math.min(1, impact / 18))
    }
  }

  /** Felswand: feste Kontakt-Bedingung (unendliche Masse) für jede Ecke außerhalb */
  function collideWall(car) {
    const { k } = car
    corners(car, ca)
    for (let i = 0; i < 8; i += 2) {
      project(ca[i], ca[i + 1], car.s, pr)
      const over = Math.abs(pr.u) - WALL
      if (over <= 0) continue
      const d = pathSlope(pr.s)
      const L = Math.sqrt(1 + d * d)
      const sgn = -Math.sign(pr.u)
      const nx = sgn / L // Normale zur Fahrbahn hin
      const nz = (sgn * d) / L
      k.x += nx * over
      k.z += nz * over
      const rx = ca[i] - k.x
      const rz = ca[i + 1] - k.z
      const v = worldVel(car)
      const vpx = v.x + k.yawRate * rz
      const vpz = v.z - k.yawRate * rx
      const vn = vpx * nx + vpz * nz
      if (vn >= 0) continue
      const c = rz * nx - rx * nz
      const j = (-(1 + 0.15) * vn) / (1 / car.m + (c * c) / car.I)
      applyImpulse(car, v, nx * j, nz * j, rx, rz)
      const tx = -nz
      const tz = nx
      const vt = vpx * tx + vpz * tz
      const ct = rz * tx - rx * tz
      const jt = clamp(-vt / (1 / car.m + (ct * ct) / car.I), -0.3 * j, 0.3 * j)
      applyImpulse(car, v, tx * jt, tz * jt, rx, rz)
      setWorldVel(car, v.x, v.z)
      if (-vn > 2) sparksAt(ca[i], ca[i + 1], v.x, v.z, -vn * 0.8)
      if (-vn > DAMAGE_FROM) damage(car, (-vn - DAMAGE_FROM) * DAMAGE * WALL_DAMAGE, ca[i], ca[i + 1])
      if (car === player && -vn > 4) onHit?.(Math.min(1, -vn / 20))
    }
  }

  // ---------- KI ----------
  let time = 0

  function pursue(car, targetX, targetZ, gain = 2.4) {
    const yawTarget = Math.atan2(targetX - car.k.x, targetZ - car.k.z)
    return clamp(-wrap(yawTarget - car.k.yaw) * gain, -1, 1)
  }

  /** Vor Kurven quer stellen: voll einlenken + Handbremse + Gas, dann übernehmen Lenkung und Fahrhilfen */
  function cornerDrift(car, laneU, dt) {
    const { k } = car
    car.driftCd -= dt
    const curve = Math.abs(pathCurvature(car.s + 16 + k.v * 0.3))
    if (car.driftT <= 0 && car.driftCd <= 0 && curve > 0.005 && k.v > 28) {
      bend(laneU, 0, car.s + 32 + k.v * 0.3, pt)
      car.driftDir = wrap(Math.atan2(pt.x - k.x, pt.z - k.z) - k.yaw) > 0 ? -1 : 1
      car.driftT = 0.32 + Math.random() * 0.2
      car.driftCd = 1.3 + Math.random() * 1.3
    }
  }

  function driveLane(car, laneU, vTarget, dt) {
    const { k } = car
    bend(laneU, 0, car.s + 9 + Math.abs(k.v) * 0.42, pt)
    let steer = pursue(car, pt.x, pt.z)
    cornerDrift(car, laneU, dt)
    let btn = 0
    if (car.driftT > 0) {
      car.driftT -= dt
      btn |= BTN.drift | BTN.throttle
      steer = car.driftDir
    } else if (k.v < vTarget - 0.5) btn |= BTN.throttle
    else if (k.v > vTarget + 5) btn |= BTN.brake
    return { btn, steer }
  }

  function aiGangster(car, dt) {
    const laneU = clamp(6.5 * Math.sin(time * 0.37 + 0.6) + 2.5 * Math.sin(time * 0.91), -LANE, LANE)
    return driveLane(car, laneU, 41 + 4 * Math.sin(time * 0.23), dt)
  }

  function aiPolice(car, dt) {
    const { k } = car
    if (!playing() || player.wreckT > 0) {
      // Show: hinter dem Gangster bleiben, versetzt, ab und zu seitlich aufschließen
      const push = Math.max(0, Math.sin(time * 0.29 + car.phase)) * 0.6
      const gap = car.gap * (1 - push)
      const laneU = clamp(player.u + car.side * (2.8 + 1.5 * Math.sin(time * 0.5 + car.phase)), -LANE, LANE)
      return driveLane(car, laneU, player.k.v + clamp((player.s - gap - car.s) * 0.9, -8, 9), dt)
    }
    // Rammen: auf die vorausberechnete Lage des Spielers zielen und mit Überschuss anfahren
    const pv = worldVel(player)
    const dist = Math.hypot(player.k.x - k.x, player.k.z - k.z)
    const lead = clamp(dist / Math.max(8, k.v - player.k.v + 10), 0, 1.1)
    let tx = player.k.x + pv.x * lead
    let tz = player.k.z + pv.z * lead
    if (dist > 9) {
      // seitlich versetzt anfahren – Treffer am Heck oder an der Seite drehen den Spieler weg
      const a = axes(player)
      tx += a.lx * car.side * 1.6
      tz += a.lz * car.side * 1.6
    }
    project(tx, tz, car.s, pr)
    if (Math.abs(pr.u) > WALL - 2.5) {
      bend(clamp(pr.u, -(WALL - 2.5), WALL - 2.5), 0, pr.s, pt)
      tx = pt.x
      tz = pt.z
    }
    if (dist < 5) {
      // ganz nah: Ziel etwas voraus auf der Strecke, sonst schlingert die Lenkung
      bend(player.u, 0, player.s + 6, pt)
      tx = (tx + pt.x) / 2
      tz = (tz + pt.z) / 2
    }
    const steer = pursue(car, tx, tz, 2.8)
    const behind = player.s - car.s
    car.ramCd -= dt
    // erst langsam warm werden, dann mit der Zeit aggressiver
    const aggro = Math.min(1, chaseGame.time / RAMP_UP) * (1 + Math.min(1, chaseGame.time / 120) * 0.5)
    let vTarget = player.k.v + clamp(behind * 0.6, -6, 14 * aggro)
    if (car.ramCd > 0) vTarget = player.k.v - 3 // nach einem Treffer kurz zurückfallen
    if (dist < 4.5 && car.ramCd <= 0) car.ramCd = 1.1 + Math.random() * 0.6
    if (behind > 35 && k.boostT <= 0) applyBoost(k, 0.25, 1.2) // weit zurück: Nachbrenner
    let btn = 0
    if (k.v < vTarget - 0.5) btn |= BTN.throttle
    else if (k.v > vTarget + 6) btn |= BTN.brake
    return { btn, steer }
  }

  function respawnPolice(car) {
    car.stuckT = 0
    car.wreckT = 0
    car.hp = car.hpMax
    car.ramCd = 0
    placeCar(car, player.s - 45 - Math.random() * 20, clamp(player.u + car.side * 4, -LANE, LANE), Math.max(20, player.k.v))
  }

  /** Wracks und Ausreißer hinter dem Spieler (außer Sicht) neu einsetzen */
  function maintainPolice(car, dt) {
    const { k } = car
    if (car.wreckT > 0) {
      car.wreckT += dt
      if (car.wreckT > 7 || (car.wreckT > 2.5 && player.s - car.s > 25)) respawnPolice(car)
      return
    }
    const lost = Math.abs(car.u) > WALL + 1 || k.v < 4 || Math.abs(wrap(k.yaw - pathYaw(car.s))) > 2.4 || player.s - car.s > 140
    car.stuckT = lost ? car.stuckT + dt : 0
    if (car.stuckT > 1.6) respawnPolice(car)
  }

  /** Anzahl der Streifenwagen: im Spiel mit der Zeit mehr, sonst zwei */
  function syncPolice() {
    const police = cars.filter((c) => c.type === 'police')
    let want = 2
    if (playing()) for (const [t, c] of POLICE_STEPS) if (chaseGame.time >= t) want = c
    if (police.length < want) respawnPolice(makeCar('police', 11 + police.length * 10, police.length % 2 ? -1 : 1))
    else if (police.length > want && chaseGame.mode === 'menu') removeCar(police[police.length - 1])
    chaseGame.police = Math.max(want, police.length)
  }

  // ---------- Spieler ----------
  let input = null

  // Dash/Nitro-Taste: Strg oder Shift (eigene Abfrage), Controller X (Taste 2)
  let keyBoost = false
  const BOOST_KEYS = new Set(['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight'])
  const onKeyDown = (e) => {
    if (!BOOST_KEYS.has(e.code)) return
    keyBoost = true
    if (playing()) e.preventDefault()
  }
  const onKeyUp = (e) => {
    if (BOOST_KEYS.has(e.code)) keyBoost = false
  }
  const onBlur = () => (keyBoost = false)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  function padState() {
    let x = false
    let lt = false
    for (const gp of navigator.getGamepads?.() ?? []) {
      if (!gp?.connected) continue
      if (gp.buttons[2]?.pressed) x = true
      if ((gp.buttons[6]?.value ?? 0) > 0.3) lt = true
    }
    return { x, lt }
  }

  let boostHeld = false
  let holdT = 0
  let lastSteer = 0

  function dash(steer) {
    const { k } = player
    if (chaseGame.power < DASH_COST) {
      chaseGame.powerFail++ // HUD: Anzeige blinkt
      return
    }
    chaseGame.power -= DASH_COST
    const dirYaw = k.yaw - steer * DASH_ANGLE // rechts lenken = Gier kleiner
    const v = worldVel(player)
    setWorldVel(player, v.x + Math.sin(dirYaw) * DASH_SPEED, v.z + Math.cos(dirYaw) * DASH_SPEED)
    k.yawRate -= steer * 1.2
    player.dashT = DASH_TIME
    chaseGame.dash++
    onHit?.(0.35)
    // Druckwelle und Streifen
    const a = axes(player)
    for (let i = 0; i < 36; i++) {
      const side = (Math.random() - 0.5) * 2
      fx.emit(k.x + a.lx * side * player.hx - a.fx * player.hz * Math.random(), 0.4 + Math.random() * 0.8, k.z + a.lz * side * player.hx - a.fz * player.hz * Math.random(), -Math.sin(dirYaw) * (6 + Math.random() * 8), Math.random() * 2, -Math.cos(dirYaw) * (6 + Math.random() * 8), i % 3 ? DASH_FX : DASH_HOT, 0.2 + Math.random() * 0.2, 0.35 + Math.random() * 0.3, 0)
    }
  }

  /**
   * Taste: antippen und dabei lenken = Dash in diese Richtung; halten = Nitro (leert die Anzeige, driften geht
   * normal weiter, kein Dash). Power lädt durch Drifts.
   */
  let tapSteer = 0
  function powerTick(dt, pad) {
    const { k } = player
    player.dashT = Math.max(0, player.dashT - dt)
    const held = keyBoost || pad.x
    if (held && !boostHeld) {
      holdT = 0
      tapSteer = 0
    }
    // Lenkrichtung während des Antippens merken (stärkster Einschlag)
    if (held && Math.abs(lastSteer) > Math.abs(tapSteer)) tapSteer = lastSteer
    if (!held && boostHeld && holdT < TAP_TIME && Math.abs(tapSteer) >= DASH_STEER) dash(Math.sign(tapSteer) * Math.min(1, Math.abs(tapSteer) * 1.2))
    boostHeld = held
    let nitro = false
    if (held) {
      holdT += dt
      if (holdT >= TAP_TIME && chaseGame.power > 0) {
        nitro = true
        chaseGame.power = Math.max(0, chaseGame.power - NITRO_DRAIN * dt)
        applyBoost(k, 0.65, 0.15)
        if (k.v > 0) k.v += NITRO_ACCEL * dt
        player.dashT = Math.max(player.dashT, 0.15) // rammt im Nitro wie im Dash
      }
    }
    chaseGame.nitro = nitro
    // Drift lädt Power (Schräglauf der Hinterachse)
    const slip = Math.abs(k.rearSlip)
    if (!nitro && k.v > 12 && slip > 0.12) chaseGame.power = Math.min(100, chaseGame.power + POWER_DRIFT * Math.min(1.6, slip / 0.25) * dt)
    chaseGame.drifting = slip > 0.12 && k.v > 12
  }

  function playerControls(dt) {
    if (player.wreckT > 0 || chaseGame.mode === 'over') {
      chaseGame.nitro = false
      return { btn: BTN.brake | BTN.drift, steer: 0 }
    }
    if (!playing() || !input) return aiGangster(player, dt)
    const sample = input.sample(dt)
    const pad = padState()
    let btn = sample.btn
    const steer = sample.steer
    lastSteer = steer
    // Controller X ist in OMGO RACING "Bremse" – hier Dash/Nitro (LT bremst weiter)
    if (pad.x && !pad.lt) btn &= ~BTN.brake
    powerTick(dt, pad)
    if (chaseGame.nitro) btn = (btn | BTN.throttle) & ~BTN.brake
    // Zurücksetzen (R / L3): in die Spur, Blick nach vorn
    if (btn & BTN.reset && player.resetCd <= 0) {
      player.resetCd = 2
      placeCar(player, player.s, clamp(player.u, -LANE, LANE), Math.max(15, player.k.v * 0.5))
    }
    return { btn: btn & ~BTN.reset & ~BTN.item, steer }
  }

  // Lauf beginnt (Countdown): alle heil, Sammelobjekte vorbereiten
  function beginRun() {
    chaseGame.power = POWER_START
    chaseGame.nitro = false
    boostHeld = false
    for (const c of cars) {
      c.hp = c.hpMax
      c.wreckT = 0
    }
    clearItems()
    spawnS = player.s + 70
    groupNo = 0
  }

  // Zurück ins Menü: Show mit zwei heilen Streifenwagen
  function endRun() {
    clearItems()
    for (const c of cars.filter((c) => c.type === 'police').slice(2)) removeCar(c)
    if (player.wreckT > 0 || Math.abs(player.u) > LANE + 2) placeCar(player, player.s, 0, 38)
    for (const c of cars) {
      if (c !== player && c.wreckT > 0) respawnPolice(c)
      c.hp = c.hpMax
      c.wreckT = 0
    }
  }

  // ---------- Schritt ----------
  let acc = 0
  let lastMode = chaseGame.mode

  function update(dt) {
    time += dt
    const mode = chaseGame.mode
    if (mode !== lastMode) {
      if (mode === 'countdown' || (mode === 'intro' && lastMode !== 'countdown')) beginRun()
      if (mode === 'menu') endRun()
      lastMode = mode
    }
    if (playing()) chaseGame.time += dt
    syncPolice()

    acc = Math.min(acc + dt, TICK * 6)
    while (acc >= TICK) {
      acc -= TICK
      player.resetCd -= TICK
      for (const car of cars) {
        snapPrev(car)
        car.hurtCd -= TICK
        const heavy = car.dashT > 0 ? DASH_MASS : 1
        car.m = car.mass * heavy
        car.I = car.inertia * heavy
      }
      for (const car of cars) {
        project(car.k.x, car.k.z, car.s, pr)
        car.s = pr.s
        car.u = pr.u
        let c
        if (car === player) c = playerControls(TICK)
        else if (car.wreckT > 0) c = { btn: BTN.brake | BTN.drift, steer: 0 }
        else c = aiPolice(car, TICK)
        stepKart(car.k, c.btn, c.steer, flatTrack, { out: car.q })
      }
      for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) collidePair(cars[i], cars[j])
      for (const car of cars) collideWall(car)
      for (const car of [...cars]) if (car.type === 'police') maintainPolice(car, TICK)
    }

    // Sammelobjekte
    if (mode === 'countdown' || mode === 'play') spawnItems()
    const pa = axes(player)
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]
      it.phase += dt
      it.root.rotation.y += dt * (it.type === 'coin' ? 3 : 1.2)
      it.root.position.y = (it.type === 'coin' ? 1.1 : 0.55) + Math.sin(it.phase * 2.5) * 0.12
      const dx = it.root.position.x - player.k.x
      const dz = it.root.position.z - player.k.z
      const zl = dx * pa.fx + dz * pa.fz
      const xl = dx * pa.lx + dz * pa.lz
      const taken = playing() && player.wreckT <= 0 && Math.abs(zl) < player.hz + 0.7 && Math.abs(xl) < player.hx + 0.7
      if (taken) {
        const color = it.type === 'coin' ? GOLD : HEAL
        for (let n = 0; n < 18; n++) {
          const a = Math.random() * Math.PI * 2
          fx.emit(it.root.position.x, it.root.position.y, it.root.position.z, Math.cos(a) * 4, 2 + Math.random() * 4, Math.sin(a) * 4, color, 0.2, 0.6, 4)
        }
        if (it.type === 'coin') chaseGame.coins++
        else player.hp = Math.min(player.hpMax, player.hp + HP_PACK)
      }
      if (taken || it.s < player.s - 30) {
        scene.remove(it.root, it.pool)
        items.splice(i, 1)
      }
    }
    chaseGame.hp = Math.round(player.hp)
    chaseGame.hpMax = player.hpMax

    // ---------- Darstellung ----------
    fx.update(dt)
    smoke.update(dt)
    const flash = Math.floor(time * 7.5) % 2
    const strobe = Math.floor(time * 15) % 4 === 0 ? 1 : 0.55
    // Physik läuft in festen Ticks, gezeichnet wird jedes Bild: zwischen letztem und aktuellem Tick interpolieren,
    // sonst rucken die Autos, sobald Bildrate und Tickrate nicht zusammenpassen
    const alpha = acc / TICK
    for (const car of cars) {
      const { k, prev } = car
      car.rx = prev.x + (k.x - prev.x) * alpha
      car.ry = prev.y + (k.y - prev.y) * alpha
      car.rz = prev.z + (k.z - prev.z) * alpha
      car.ryaw = prev.yaw + wrap(k.yaw - prev.yaw) * alpha
      car.root.position.set(car.rx, car.ry, car.rz)
      car.root.rotation.y = car.ryaw
      car.chassis.rotation.x = damp(car.chassis.rotation.x, k.pitch * 1.6, 8, dt)
      car.chassis.rotation.z = damp(car.chassis.rotation.z, k.roll * 1.6, 14, dt)
      car.wheelAngle += (k.v / car.wr) * dt
      const wheelYaw = Math.abs(k.slip) > 0.02 ? clamp(k.slip * 0.85, -0.6, 0.6) - k.steer * 0.1 : -k.steer * 0.45
      for (const w of car.wheels) {
        w.spin.rotation.x = car.wheelAngle
        if (w.front) w.pivot.rotation.y = damp(w.pivot.rotation.y, wheelYaw, 18, dt)
      }
      const broken = car.wreckT > 0
      const health = car.hp / car.hpMax
      car.bodyMat.uniforms.uDamage.value = broken ? 1 : (1 - health) * 0.6
      car.glowMat.uniforms.uIntensity.value = broken ? 0.05 : 1
      car.headPool.visible = !broken
      if (car.red) {
        car.red.uniforms.uIntensity.value = broken ? 0 : flash ? strobe : 0.05
        car.blue.uniforms.uIntensity.value = broken ? 0 : flash ? 0.05 : strobe
        car.flashPool.visible = !broken
        car.flashPool.material.uniforms.uColor.value.set(flash ? '#ff1838' : '#2050ff')
        car.flashPool.material.uniforms.uIntensity.value = 0.5 * strobe
      }
      // Nitro: Flammen aus dem Auspuff
      if (car === player && chaseGame.nitro) {
        const a = axes(car)
        for (const side of [-0.55, 0.55])
          for (let n = 0; n < 2; n++)
            fx.emit(k.x - a.fx * (car.hz + 0.1) + a.lx * side, 0.3, k.z - a.fz * (car.hz + 0.1) + a.lz * side, -a.fx * (8 + Math.random() * 6) + (Math.random() - 0.5) * 2, Math.random(), -a.fz * (8 + Math.random() * 6) + (Math.random() - 0.5) * 2, Math.random() < 0.5 ? DASH_FX : SPARK_HOT, 0.18 + Math.random() * 0.15, 0.18 + Math.random() * 0.15, 0)
      }
      // Rauch aus der Motorhaube bei starkem Schaden, Feuer im Wrack
      if ((health < 0.4 || broken) && Math.random() < dt * (broken ? 22 : 10 * (1 - health))) {
        const a = axes(car)
        smoke.emit(k.x + a.fx * car.hz * 0.7, 1.1, k.z + a.fz * car.hz * 0.7, (Math.random() - 0.5) * 1.5, 1.5 + Math.random(), (Math.random() - 0.5) * 1.5, broken && Math.random() < 0.4 ? SMOKE_FIRE : SMOKE, 0.8, 1.4 + Math.random(), -0.4, 1.6)
      }
    }
  }

  /** Lage der Jagd für die Drohne */
  function focus(out = {}) {
    let u = 0
    for (const c of cars) u += c.u
    out.sLead = player.prev.s + (player.s - player.prev.s) * (acc / TICK)
    out.uLead = player.u
    out.u = u / cars.length
    out.v = player.k.v
    out.yaw = player.k.yaw
    return out
  }

  function shift(ds) {
    for (const c of cars) {
      c.k.z -= ds
      c.s += ds
      c.prev.z -= ds
      c.prev.s += ds
      c.rz -= ds
    }
    for (const it of items) {
      it.s += ds
      it.root.position.z -= ds
      it.pool.position.z -= ds
    }
    spawnS += ds
    fx.shift(-ds)
    smoke.shift(-ds)
  }

  function setInput(i, hit) {
    input = i
    onHit = hit
  }

  function setPixelScale(s) {
    fx.setScale(s)
    smoke.setScale(s)
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', onBlur)
    for (const c of [...cars]) removeCar(c)
    clearItems()
    scene.remove(fx.points, smoke.points)
    fx.dispose()
    smoke.dispose()
    for (const d of disposables) d.dispose()
  }

  return { update, focus, shift, dispose, setInput, setPixelScale, cars, player, period: PERIOD }
}
