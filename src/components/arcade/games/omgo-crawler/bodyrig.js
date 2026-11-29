// OMGO CRAWLER: unsichtbarer Körper des Spielers – liefert die Kopfbewegung für die Kamera.
// Ohne three.js, in Node testbar.
//
// Statt einzelne Wackel-Effekte zu addieren, wird ein einfacher Körper simuliert:
//   Schritte   Kadenz und Schrittlänge aus dem Tempo (Gehen ~2 Schritte/s, Rennen ~3)
//   Becken     hebt/senkt sich je Schritt (Gehen: oben in der Standphase, Rennen: unten beim Aufsetzen, dazu die
//              Flugphase), schwankt seitlich zum Standbein
//   Fuß        jeder Aufsatz gibt einen weichen Stoß in eine gedämpfte Feder (Knie/Wirbelsäule federn ab)
//   Rumpf      neigt sich beim Beschleunigen vor, beim Bremsen zurück, in Kurven zur Seite
//   Kopf       hängt als Masse am Hals: folgt dem Rumpf gedämpft und schwingt leicht nach
// Ergebnis: Versatz und Drehung des Kopfes relativ zur Blickrichtung (Meter, Radiant).

const TAU = Math.PI * 2
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** gedämpfte Feder, analytisch-stabil durch Unterschritte (auch bei niedriger Bildrate) */
function spring(s, target, w, z, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.008))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * h
    s.x += s.v * h
  }
  return s.x
}

/** Feder unter Beschleunigung der Aufhängung (Trägheit): Auslenkung in m */
function inertia(s, a, w, z, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.008))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    s.v += (-w * w * s.x - 2 * z * w * s.v - a) * h
    s.x += s.v * h
  }
}

export const RIG = {
  /** Schritte pro Sekunde aus dem Tempo (m/s) */
  cadence: (speed) => clamp(1.55 + 0.28 * speed, 1.55, 3.3),
  bob: { walk: 0.016, run: 0.034, sprint: 0.012 }, // Höhe der Beckenbewegung (m)
  sway: { walk: 0.02, run: 0.011 }, // seitliches Schwanken (m)
  impact: { walk: 0.1, run: 0.26 }, // Stoß beim Fußaufsatz (m/s in die Feder)
  head: { w: 15, z: 0.32, mass: 0.35 }, // Kopf am Hals: schwingt der Körperbewegung leicht nach (Trägheit)
  knee: { w: 13, z: 0.5 }, // Federung beim Aufsetzen
  lean: { w: 5, z: 0.75, accel: 0.012, max: 0.07, sprint: 0.035 },
}

export function createBodyRig() {
  const st = {
    phase: 0, // 0–2π = ein Doppelschritt (links + rechts)
    gait: 0,
    run: 0,
    knee: { x: 0, v: 0 },
    headY: { x: 0, v: 0 },
    headX: { x: 0, v: 0 },
    headZ: { x: 0, v: 0 },
    lean: { x: 0, v: 0 },
    roll: { x: 0, v: 0 },
    nod: { x: 0, v: 0 },
    lastStep: 0,
    body: { y: 0, x: 0, vy: 0, vx: 0 }, // Rumpfbewegung (für die Trägheit des Kopfes)
  }

  /**
   * @param dt     Sekunden
   * @param input  { speed (m/s über Grund), accel (m/s² nach vorn), lateral (m/s² zur Seite), turn (rad/s),
   *                 sprint 0–1, grounded (false = Slide/Ausweichen: keine Schritte) }
   * @returns { x, y, z, pitch, roll, yaw, phase, gait, step (0 | 1 | -1 = Fußaufsatz links/rechts) }
   */
  function update(dt, { speed = 0, accel = 0, lateral = 0, turn = 0, sprint = 0, grounded = true } = {}) {
    const R = RIG
    const moving = grounded ? smoothstep(0.25, 1.4, speed) : 0
    st.gait += (moving - st.gait) * Math.min(1, dt * 6)
    st.run += (smoothstep(2.6, 4.4, speed) - st.run) * Math.min(1, dt * 3)
    const g = st.gait
    const r = st.run
    // Schrittphase
    let step = 0
    if (grounded && speed > 0.2) {
      const before = Math.floor(st.phase / Math.PI)
      st.phase = (st.phase + Math.PI * R.cadence(speed) * dt) % TAU
      const after = Math.floor(st.phase / Math.PI)
      if (after !== before) {
        step = after % 2 === 0 ? 1 : -1
        // Fußaufsatz: das Knie federt ein
        st.knee.v -= (R.impact.walk + (R.impact.run - R.impact.walk) * r) * g
        st.nod.v += 0.25 * r * g
      }
    }
    const ph = st.phase
    // Becken: Gehen höchster Punkt in der Standphase, Rennen tiefster beim Aufsetzen (−cos), Flugphase oben
    const amp = g * (R.bob.walk + (R.bob.run - R.bob.walk) * r + R.bob.sprint * sprint)
    const pelvisY = amp * (r > 0.5 ? -Math.cos(2 * ph) : Math.cos(2 * ph))
    const pelvisX = g * (R.sway.walk + (R.sway.run - R.sway.walk) * r) * Math.sin(ph)
    spring(st.knee, 0, R.knee.w, R.knee.z, dt)
    // Rumpf: Vorlage beim Beschleunigen, Sprint lehnt dauerhaft etwas vor, in Kurven zur Seite
    const leanT = clamp(accel * R.lean.accel, -R.lean.max, R.lean.max) + R.lean.sprint * sprint * g
    spring(st.lean, leanT, R.lean.w, R.lean.z, dt)
    const rollT = clamp(-lateral * 0.004 - turn * 0.012, -0.05, 0.05) + g * 0.01 * Math.sin(ph)
    spring(st.roll, rollT, 7, 0.6, dt)
    spring(st.nod, 0, 10, 0.5, dt)
    // Kopf am Hals: sitzt auf dem Rumpf und schwingt dessen Beschleunigung träge nach (x'' + 2ζωx' + ω²x = −a·m)
    const H = R.head
    const bodyY = pelvisY + st.knee.x
    const bodyX = pelvisX
    const b = st.body
    const vy = dt > 0 ? (bodyY - b.y) / dt : 0
    const vx = dt > 0 ? (bodyX - b.x) / dt : 0
    const ay = dt > 0 ? clamp((vy - b.vy) / dt, -40, 40) : 0
    const ax = dt > 0 ? clamp((vx - b.vx) / dt, -40, 40) : 0
    Object.assign(b, { y: bodyY, x: bodyX, vy, vx })
    inertia(st.headY, ay * H.mass, H.w, H.z, dt)
    inertia(st.headX, ax * H.mass, H.w, H.z, dt)
    spring(st.headZ, st.lean.x * 0.6 - accel * 0.003, H.w * 0.6, 0.6, dt)
    return {
      x: bodyX + st.headX.x,
      y: bodyY + st.headY.x,
      z: st.headZ.x,
      // Blick bleibt weitgehend ruhig (Augen stabilisieren), nur ein leichtes Nicken mit dem Schritt
      pitch: -st.lean.x * 0.5 - st.nod.x * 0.05 + g * 0.004 * (1 + r) * Math.sin(2 * ph + 0.6),
      roll: st.roll.x,
      yaw: g * 0.005 * Math.sin(ph + 0.4),
      phase: ph,
      gait: g,
      step,
    }
  }

  function reset() {
    for (const k of ['knee', 'headY', 'headX', 'headZ', 'lean', 'roll', 'nod']) st[k].x = st[k].v = 0
    Object.assign(st.body, { y: 0, x: 0, vy: 0, vx: 0 })
    st.gait = st.run = 0
  }

  return { update, reset, state: st }
}
