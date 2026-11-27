// Tanz-Analyse für Musik: Tempo (BPM), Taktschlag, Energie und Tanzstil aus dem Rohspektrum.
// Reine Rechenlogik ohne Browser-Abhängigkeiten (läuft auch in Node für Tests); eingebunden über musicGroove.js.
//
// Ablauf je Messung (RATE Mal pro Sekunde):
//   1. Onset-Hüllkurve: positive Änderung des Spektrums (Spectral Flux) – Bässe und Rest getrennt.
//   2. Tempo: Kamm-Autokorrelation der letzten 8 s über 60–200 BPM, mit Vorliebe für ~120 BPM.
//      Wechsel nur mit Hysterese (kein Springen zwischen halbem und doppeltem Tempo).
//   3. Taktschlag: Phase des Kamms, der am besten auf die Hüllkurve passt; eine weich nachgeführte Beat-Uhr.
//   4. Energie & Klangfarbe: Dichte der Onsets, Bass- und Höhenanteil (geglättet), Drops nach ruhigen Passagen.
//   5. Stil: sway (ruhig/Ballade/Ambient) · bob (Hip-Hop/Lo-Fi/R&B) · groove (Pop/Funk/Disco)
//            · rave (EDM/House/Techno) · headbang (Rock/Metal) · hyper (Drum & Bass/Punk).
//
// Die Schwellen unten sind an echten Songs abgestimmt (Werte über analyzeDebug() ablesbar).

export const GROOVE_RATE = 50 // Messungen pro Sekunde
const WIN_SEC = 8 // Länge der Onset-Historie
const MIN_BPM = 60
const MAX_BPM = 200
const PRIOR_BPM = 120 // bevorzugtes Tempo bei Mehrdeutigkeit (halb/doppelt)
const PRIOR_OCT = 0.9 // Breite der Vorliebe in Oktaven

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const wrapHalf = (x) => x - Math.round(x) // -0.5 … 0.5

export function createGrooveAnalyzer(rate = GROOVE_RATE) {
  const N = Math.round(WIN_SEC * rate)
  const env = new Float32Array(N) // Onset-Hüllkurve (Ringpuffer)
  const lin = new Float32Array(N) // linearisiert, mittelwertfrei
  let prev = null
  let w = 0 // Schreibposition
  let count = 0 // Messungen seit dem letzten Reset
  let sinceTempo = 0

  // Tempo & Beat-Uhr
  let bpm = 0
  let conf = 0
  let challenger = 0 // anderes Tempo, das gerade besser passt
  let challengerHits = 0
  let beatPos = 0 // fortlaufende Schläge
  let lastT = 0 // Zeit der letzten Messung (s)
  let phaseMiss = 0

  // Merkmale (geglättet)
  const f = { onset: 0, onsetFast: 0, bassFlux: 0, bass: 0, mid: 0, high: 0, loud: 0, kick: 0, kickMax: 0.05 }
  let energy = 0
  let intensity = 0
  let calmFor = 0
  let calmBefore = 0 // Intensität vor der ruhigen Passage
  let drops = 0
  let longIntensity = 0

  // Stil mit Hysterese
  let style = 'sway'
  let styleCand = 'sway'
  let styleHold = 0

  function reset() {
    env.fill(0)
    prev = null
    w = count = sinceTempo = 0
    bpm = conf = challenger = challengerHits = 0
    beatPos = 0
    phaseMiss = 0
    for (const k of Object.keys(f)) f[k] = 0
    f.kickMax = 0.05
    energy = intensity = calmFor = calmBefore = longIntensity = 0
    style = styleCand = 'sway'
    styleHold = 0
  }

  // ---------- 1. Onsets ----------
  function measure(bins, sampleRate) {
    const n = bins.length
    const hz = sampleRate / (n * 2)
    const i0 = Math.max(1, Math.round(35 / hz))
    const iBass = Math.max(i0 + 2, Math.round(160 / hz))
    const iMid = Math.round(2000 / hz)
    const iEnd = Math.min(n - 1, Math.round(11000 / hz))
    if (!prev || prev.length !== n) prev = new Float32Array(n)
    let fluxBass = 0
    let fluxRest = 0
    let bass = 0
    let mid = 0
    let high = 0
    for (let i = i0; i <= iEnd; i++) {
      const v = bins[i] / 255
      const d = v - prev[i]
      prev[i] = v
      if (i < iBass) {
        bass += v
        if (d > 0) fluxBass += d
      } else {
        if (d > 0) fluxRest += d
        if (i < iMid) mid += v
        else high += v
      }
    }
    fluxBass /= iBass - i0
    fluxRest /= iEnd - iBass + 1
    return {
      onset: fluxBass * 0.5 + fluxRest,
      fluxBass,
      bass: bass / (iBass - i0),
      mid: mid / (iMid - iBass),
      high: high / (iEnd - iMid + 1),
    }
  }

  // ---------- 2. Tempo ----------
  function linearize() {
    const len = Math.min(count, N)
    let mean = 0
    for (let i = 0; i < len; i++) {
      const v = env[(w - len + i + N) % N]
      lin[i] = v
      mean += v
    }
    mean /= len
    for (let i = 0; i < len; i++) lin[i] -= mean
    return len
  }

  // Autokorrelation bei gebrochenem Abstand (lineare Interpolation), normiert auf die Anzahl der Paare
  function ac(len, lag) {
    const li = Math.floor(lag)
    const fr = lag - li
    if (li + 1 >= len) return 0
    let s = 0
    for (let i = li + 1; i < len; i++) s += lin[i] * (lin[i - li] * (1 - fr) + lin[i - li - 1] * fr)
    return s / (len - li - 1)
  }

  function comb(len, period) {
    // Kamm über 4 Vielfache: das echte Tempo trifft alle, das doppelte nur jeden zweiten
    let s = 0
    let wsum = 0
    for (let k = 1; k <= 4; k++) {
      const lag = period * k
      if (lag >= len - rate) break
      const wk = 1 / (1 + 0.25 * (k - 1))
      s += ac(len, lag) * wk
      wsum += wk
    }
    return wsum ? s / wsum : 0
  }

  const prior = (b) => Math.exp(-0.5 * Math.pow(Math.log2(b / PRIOR_BPM) / PRIOR_OCT, 2))

  function estimateTempo() {
    const len = linearize()
    const ac0 = ac(len, 0) || 1e-9
    let best = 0
    let bestScore = -Infinity
    let bestRaw = 0
    for (let b = MIN_BPM; b <= MAX_BPM; b += 1) {
      const raw = comb(len, (60 * rate) / b)
      const score = raw * prior(b)
      if (score > bestScore) (bestScore = score), (best = b), (bestRaw = raw)
    }
    // Verfeinern (0,1 BPM)
    for (let b = best - 1; b <= best + 1; b += 0.1) {
      const raw = comb(len, (60 * rate) / b)
      const score = raw * prior(b)
      if (score > bestScore) (bestScore = score), (best = b), (bestRaw = raw)
    }
    const c = clamp01(bestRaw / ac0)

    if (!bpm) {
      bpm = best
      beatPos = 0
      phaseMiss = 99 // Phase sofort setzen
    } else if (Math.abs(best - bpm) > 1.5) {
      // Wechsel nur, wenn das neue Tempo mehrfach hintereinander deutlich besser passt
      const cur = comb(len, (60 * rate) / bpm) * prior(bpm)
      const ratio = best / bpm
      const octave = Math.abs(ratio - 2) < 0.08 || Math.abs(ratio - 0.5) < 0.04 || Math.abs(ratio - 1.5) < 0.06 || Math.abs(ratio - 2 / 3) < 0.04
      const margin = octave ? 1.35 : 1.1
      if (bestScore > cur * margin) {
        challengerHits = Math.abs(best - challenger) < 2 ? challengerHits + 1 : 1
        challenger = best
        if (challengerHits >= (octave ? 6 : 3)) {
          bpm = best
          challengerHits = 0
          phaseMiss = 99
        }
      } else challengerHits = 0
    } else bpm += (best - bpm) * 0.3 // kleine Korrekturen weich übernehmen
    conf += (c - conf) * 0.35
    estimatePhase(len)
  }

  // ---------- 3. Taktschlag ----------
  function estimatePhase(len) {
    const P = (60 * rate) / bpm
    let bestOff = 0
    let bestS = -Infinity
    for (let off = 0; off < P; off += 0.5) {
      let s = 0
      let wk = 1
      for (let pos = len - 1 - off; pos >= 1; pos -= P) {
        const i = Math.floor(pos)
        const fr = pos - i
        s += (lin[i] * (1 - fr) + lin[i + 1 < len ? i + 1 : i] * fr) * wk
        wk *= 0.88 // jüngere Schläge zählen mehr
      }
      if (s > bestS) (bestS = s), (bestOff = off)
    }
    // bestOff Messungen ist der letzte Schlag her → Anteil des laufenden Schlags
    const measured = bestOff / P
    const err = wrapHalf(measured - (beatPos - Math.floor(beatPos)))
    if (Math.abs(err) > 0.25) phaseMiss++
    else phaseMiss = 0
    if (phaseMiss >= 4) {
      beatPos = Math.floor(beatPos) + measured
      phaseMiss = 0
    } else beatPos += err * 0.18
  }

  // ---------- 4./5. Energie & Stil ----------
  function updateFeatures(m, dt) {
    const k = 1 - Math.exp(-dt / 2.5)
    const kf = 1 - Math.exp(-dt / 0.6)
    f.onset += (m.onset - f.onset) * k
    f.onsetFast += (m.onset - f.onsetFast) * kf
    f.bassFlux += (m.fluxBass - f.bassFlux) * k
    f.bass += (m.bass - f.bass) * k
    f.mid += (m.mid - f.mid) * k
    f.high += (m.high - f.high) * k
    f.loud += ((m.bass + m.mid + m.high) / 3 - f.loud) * k
    // Kick: Bass-Flux relativ zu seiner jüngsten Spitze (für kleine Akzente direkt auf dem Schlag)
    f.kickMax = Math.max(f.kickMax * Math.exp(-dt / 4), m.fluxBass, 0.02)
    f.kick = Math.max(m.fluxBass / f.kickMax, f.kick * Math.exp(-dt / 0.12))

    // Energie: Onset-Dichte (Schlagzeug, schnelle Noten), Höhen (Hi-Hats, verzerrte Gitarren), Lautheit
    // (Lautheit zählt wenig: auch Balladen sind heute laut gemastert)
    const rhythm = smoothstep(0.016, 0.05, f.onset)
    const bright = smoothstep(0.15, 0.45, f.high)
    const loud = smoothstep(0.35, 0.62, f.loud)
    const pulse = conf > 0 ? smoothstep(0.04, 0.22, conf) : 0
    const target = clamp01(rhythm * 0.6 + bright * 0.2 + loud * 0.1 + pulse * 0.1)
    energy += (target - energy) * (1 - Math.exp(-dt / 1.5))
    const inst = clamp01(smoothstep(0.016, 0.05, f.onsetFast) * 0.75 + loud * 0.25)
    intensity += (inst - intensity) * (1 - Math.exp(-dt / 0.35))

    // Drop: nach mindestens 3 s deutlich ruhigerer Passage wieder (fast) so stark wie davor
    longIntensity += (intensity - longIntensity) * (1 - Math.exp(-dt / 10))
    if (!calmFor) {
      if (intensity < longIntensity * 0.55 && longIntensity > 0.12) {
        calmFor = dt
        calmBefore = longIntensity
      }
    } else {
      calmFor += dt
      if (intensity > calmBefore * 0.8) {
        if (calmFor > 3 && count > rate * 10) drops++
        calmFor = 0
      } else if (calmFor > 40) calmFor = 0 // der Song ist einfach ruhig geworden
    }
  }

  function classify() {
    const b = bpm
    const e = energy
    const bassy = f.bass - f.mid // Bass deutlich über den Mitten → Club-Musik
    const bright = f.high - f.mid * 0.6 // viel Höhenanteil → Rock/Metal (Becken, verzerrte Gitarren)
    const s = style // der aktuelle Stil bekommt etwas Spielraum (kein Flackern an den Grenzen)
    if (conf < 0.05 || e < 0.3 || count < rate * 3) return 'sway'
    // Sehr schnell (Drum & Bass wird oft als halbes Tempo erkannt – dann tanzt das Tier ein wildes "bob" im Half-Time)
    if (e > 0.6 && b >= 150) return 'hyper'
    if (e < 0.5) return b < 98 || b > 150 ? 'bob' : 'groove'
    if (e > 0.62 && bassy < (s === 'headbang' ? 0.11 : 0.08) && bright > (s === 'headbang' ? 0.02 : 0.04)) return 'headbang'
    if (e > 0.6 && b >= 112 && bassy > (s === 'rave' ? 0.08 : 0.12)) return 'rave'
    if (b < 98) return 'bob'
    return 'groove'
  }

  function updateStyle(dt) {
    const cand = classify()
    if (cand === styleCand) styleHold += dt
    else (styleCand = cand), (styleHold = 0)
    // Erste Einordnung schnell, danach nur noch nach einigen Sekunden (ein Song wechselt selten den Charakter)
    const need = style === 'sway' && count < rate * 8 ? 1 : 5
    if (styleCand !== style && styleHold >= need) style = styleCand
  }

  /**
   * Eine Messung verarbeiten.
   * @param bins       Uint8Array (getByteFrequencyData, z. B. 512 Werte)
   * @param sampleRate Abtastrate des Analysers
   * @param t          Zeit in Sekunden
   */
  function push(bins, sampleRate, t) {
    const dt = count ? Math.min(0.25, Math.max(0.001, t - lastT)) : 1 / rate
    // Lücke (z. B. Tab im Hintergrund): Historie passt nicht mehr – neu beginnen
    if (count && t - lastT > 0.6) reset()
    const m = measure(bins, sampleRate)
    // Fehlende Messungen (Timer-Ruckler) mit dem aktuellen Wert auffüllen, damit das Raster gleichmäßig bleibt
    const steps = count ? Math.max(1, Math.min(10, Math.round((t - lastT) * rate))) : 1
    for (let s = 0; s < steps; s++) {
      env[w] = m.onset
      w = (w + 1) % N
      count++
    }
    if (bpm) beatPos += dt * (bpm / 60)
    lastT = t
    updateFeatures(m, dt)
    sinceTempo += steps
    if (count >= rate * 3 && sinceTempo >= rate / 4) {
      sinceTempo = 0
      estimateTempo()
    }
    updateStyle(dt)
  }

  /** Zustand zum Zeitpunkt t (s); die Beat-Uhr wird bis dahin hochgerechnet. */
  function read(t) {
    const ready = bpm > 0 && count >= rate * 3
    return {
      ready,
      bpm: ready ? bpm : 0,
      conf: ready ? conf : 0,
      beat: ready ? beatPos + Math.max(0, Math.min(0.5, t - lastT)) * (bpm / 60) : 0,
      energy,
      intensity,
      kick: f.kick,
      bass: f.bass,
      high: f.high,
      style: ready ? style : 'sway',
      drops,
    }
  }

  function debug() {
    return { bpm, conf, energy, intensity, style, cand: styleCand, ...f, bassy: f.bass - f.mid, bright: f.high - f.mid * 0.6, drops }
  }

  return { push, read, reset, debug }
}
