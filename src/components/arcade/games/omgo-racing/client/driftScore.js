// Drift-Wertung für die Anzeige (angelehnt an Drift-Spiele wie CarX: Punkte aus Winkel × Tempo, Combo-Multiplikator,
// Kombination mehrerer Drifts/Richtungswechsel, Wandkontakt kostet die laufende Combo).
//
// Reine Client-Logik: liest nur den Physik-Zustand des eigenen Autos, beeinflusst das Rennen nicht.
//
// Ablauf
//   Driften      |Schwimmwinkel| ≥ minAngle, Tempo ≥ minSpeed, am Boden → Punkte/s = Winkelfaktor × km/h × rate
//   Multiplikator wächst mit der Zeit im Drift (+0,5 je step s, bis max) und bei Richtungswechseln (Übergang)
//   Combo endet  wenn länger als linkTime nicht gedriftet wird → Punkte werden gutgeschrieben (Bewertung)
//   Wand         Kontakt während der Combo → Combo verloren, Multiplikator zurück auf 1

export const DRIFT_SCORE = {
  minAngle: 10, // ab diesem Winkel (Grad) zählt es als Drift
  minSpeed: 10, // m/s
  rate: 10, // Punkte je km/h und s bei vollem Winkelfaktor
  idealAngle: 45, // Winkelfaktor steigt bis hierher …
  overAngle: 75, // … ab hier wieder fallend (Überdrehen)
  linkTime: 1.2, // s ohne Drift, bis die Combo endet
  step: 1.5, // s Drift je +0,5 Multiplikator
  transitionBonus: 0.5, // Multiplikator je Richtungswechsel im Drift
  max: 5,
  grades: [
    [100000, 'LEGENDÄR'],
    [40000, 'WAHNSINN'],
    [15000, 'KRASSER DRIFT'],
    [5000, 'SUPER DRIFT'],
    [1500, 'GUTER DRIFT'],
    [0, 'DRIFT'],
  ],
}

const S = DRIFT_SCORE

/** Winkelfaktor 0 … 1 (bis idealAngle steigend, darüber gehalten, ab overAngle abfallend). */
export function angleFactor(deg) {
  const a = Math.abs(deg)
  if (a < S.minAngle) return 0
  if (a <= S.idealAngle) return 0.25 + (0.75 * (a - S.minAngle)) / (S.idealAngle - S.minAngle)
  if (a <= S.overAngle) return 1
  return Math.max(0, 1 - (a - S.overAngle) / 25)
}

export function gradeOf(points) {
  for (const [min, name] of S.grades) if (points >= min) return name
  return S.grades.at(-1)[1]
}

export function createDriftScore() {
  const st = {
    active: false, // Combo läuft
    drifting: false, // gerade im Drift
    angle: 0, // aktueller Winkel (Grad, Vorzeichen = Richtung)
    combo: 0, // Punkte der laufenden Combo (vor Multiplikator)
    mult: 1,
    total: 0, // gutgeschriebene Punkte der Session
    best: 0, // beste Combo
    idle: 0, // s ohne Drift
    driftTime: 0, // s im Drift (für den Multiplikator)
    dir: 0,
    last: null, // letzte Abrechnung { points, grade, failed, id }
  }

  function bank(failed) {
    const points = Math.round(st.combo * st.mult)
    if (points > 0) {
      if (!failed) {
        st.total += points
        st.best = Math.max(st.best, points)
      }
      st.last = { points, grade: failed ? 'KONTAKT!' : gradeOf(points), failed, mult: st.mult, id: Math.random() }
    }
    st.active = false
    st.combo = 0
    st.mult = 1
    st.driftTime = 0
    st.idle = 0
    st.dir = 0
  }

  /**
   * @param p   Physik-Zustand des eigenen Autos
   * @param dt  vergangene Simulationszeit (s)
   * @param racing  Rennen läuft (Countdown/Ziel: keine Wertung)
   */
  function update(p, dt, racing = true) {
    if (dt <= 0) return st
    const deg = (p.slip ?? 0) * 57.2958
    st.angle += (deg - st.angle) * Math.min(1, dt * 12)
    const speed = Math.abs(p.v ?? 0)
    const ok = racing && p.grounded && p.fallT <= 0 && p.spinT <= 0 && speed >= S.minSpeed && Math.abs(deg) >= S.minAngle && Math.abs(deg) < 100
    st.drifting = ok
    if (st.active && racing && p.wallT > 0.12) {
      bank(true)
      return st
    }
    if (ok) {
      const dir = Math.sign(deg)
      if (st.active && st.dir && dir !== st.dir) st.mult = Math.min(S.max, st.mult + S.transitionBonus) // Übergang
      st.dir = dir
      st.active = true
      st.idle = 0
      st.driftTime += dt
      const grown = 1 + Math.floor(st.driftTime / S.step) * 0.5
      st.mult = Math.min(S.max, Math.max(st.mult, grown))
      st.combo += angleFactor(deg) * speed * 3.6 * S.rate * dt
    } else if (st.active) {
      st.idle += dt
      if (st.idle >= S.linkTime || !racing) bank(false)
    }
    return st
  }

  function reset() {
    st.active = false
    st.combo = 0
    st.mult = 1
    st.total = 0
    st.best = 0
    st.last = null
  }

  return { state: st, update, reset }
}
