// Sound von OMGO UNDERWORLD – mit WebAudio synthetisiert (wie die übrigen Arcade-Spiele, keine fremden Dateien).
//
//   Ambiente  Stadtrauschen (tiefes Rauschen + ferner Verkehr), nachts leiser und dunkler, Wind
//   Schritte  kurze gefilterte Rauschimpulse, Untergrund färbt den Klang
//   Motor     zwei Oszillatoren + Filter, Drehzahl mit simulierten Gängen (wie OMGO RACING)
//   Effekte   Tür, Aufprall, Ausweichen, Oberfläche
//   Kampf     Schüsse je Waffe (Knall + Hall, entfernte Schüsse leiser/dumpfer), Nachladen, Schläge
//   Polizei   Sirene (zwei Töne im Wechsel, Lautstärke nach Abstand des nächsten Streifenwagens), Alarmanlage
//   Stimmung  gedämpfte Club-Bässe nachts in der Neon Mile, Herzschlag bei wenig Gesundheit
// Busse: master → sfx / ambient (je eigene Lautstärke). Weitere Klänge (auch aus eigenen Dateien) kommen als
// Einträge in SOUNDS dazu – die Spiellogik ruft nur play(name) auf.
export function createAudio() {
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext
  const ctx = Ctx ? new Ctx() : null
  const noop = () => {}
  if (!ctx)
    return { play: noop, update: noop, setVolumes: noop, resume: noop, dispose: noop, step: noop }
  const master = ctx.createGain()
  const sfx = ctx.createGain()
  const amb = ctx.createGain()
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -14
  comp.ratio.value = 3.5
  sfx.connect(master)
  amb.connect(master)
  master.connect(comp).connect(ctx.destination)

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  {
    const d = noise.getChannelData(0)
    let b = 0
    for (let i = 0; i < d.length; i++) {
      // leicht rosa gefärbtes Rauschen
      b = 0.97 * b + (Math.random() * 2 - 1) * 0.3
      d[i] = b
    }
  }

  // ---------- Ambiente ----------
  const city = ctx.createBufferSource()
  city.buffer = noise
  city.loop = true
  const cityLP = ctx.createBiquadFilter()
  cityLP.type = 'lowpass'
  cityLP.frequency.value = 380
  const cityG = ctx.createGain()
  cityG.gain.value = 0
  city.connect(cityLP).connect(cityG).connect(amb)
  const hiss = ctx.createBufferSource()
  hiss.buffer = noise
  hiss.loop = true
  hiss.playbackRate.value = 1.7
  const hissBP = ctx.createBiquadFilter()
  hissBP.type = 'bandpass'
  hissBP.frequency.value = 1400
  hissBP.Q.value = 0.6
  const hissG = ctx.createGain()
  hissG.gain.value = 0
  hiss.connect(hissBP).connect(hissG).connect(amb)
  city.start()
  hiss.start()

  // ---------- Motor ----------
  const engLP = ctx.createBiquadFilter()
  engLP.type = 'lowpass'
  const engG = ctx.createGain()
  engG.gain.value = 0
  const o1 = ctx.createOscillator()
  o1.type = 'sawtooth'
  const o2 = ctx.createOscillator()
  o2.type = 'square'
  const o2g = ctx.createGain()
  o2g.gain.value = 0.3
  o1.connect(engLP)
  o2.connect(o2g).connect(engLP)
  engLP.connect(engG).connect(sfx)
  o1.start()
  o2.start()

  // ---------- Sirene ----------
  const sir = ctx.createOscillator()
  sir.type = 'triangle'
  const sirG = ctx.createGain()
  sirG.gain.value = 0
  const sirLP = ctx.createBiquadFilter()
  sirLP.type = 'lowpass'
  sirLP.frequency.value = 2400
  sir.connect(sirLP).connect(sirG).connect(sfx)
  sir.start()

  function burst({
    dur = 0.08,
    freq = 800,
    q = 1,
    type = 'bandpass',
    gain = 0.3,
    rate = 1,
    at = 0,
  }) {
    const t = ctx.currentTime + at
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = rate
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(sfx)
    src.start(t, Math.random() * 1.5)
    src.stop(t + dur + 0.02)
  }
  function tone({ freq = 220, dur = 0.1, type = 'sine', gain = 0.1, slide = 0, at = 0 }) {
    const t = ctx.currentTime + at
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(sfx)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  /** Abstand zum Hörer → Lautstärke (at = { x, z } oder nichts = direkt am Spieler) */
  const near = (at, range = 90) =>
    at?.x !== undefined
      ? Math.max(0, 1 - Math.hypot(at.x - listener.x, at.z - listener.z) / range)
      : 1
  function gunshot(at, { gain = 0.5, freq = 1800, dur = 0.12, low = 120, tail = 0.35 }) {
    const k = near(at, 140)
    if (k <= 0) return
    const far = 1 - k
    burst({ dur, freq: freq * (1 - far * 0.6), q: 0.7, gain: gain * k, type: 'bandpass' })
    burst({
      dur: dur * 2.2,
      freq: 900 * (1 - far * 0.5),
      q: 0.4,
      gain: gain * 0.6 * k,
      type: 'lowpass',
    })
    tone({ freq: low, dur: 0.12, type: 'sine', gain: gain * 0.5 * k, slide: 0.5 })
    // Hall der Häuserschluchten
    burst({ dur: tail, freq: 700, q: 0.3, gain: gain * 0.12 * k, type: 'lowpass', at: 0.05 })
  }

  const SOUNDS = {
    pistol: (at) => gunshot(at, { gain: 0.45 }),
    smg: (at) => gunshot(at, { gain: 0.32, dur: 0.07, freq: 2200, tail: 0.18 }),
    shotgun: (at) => gunshot(at, { gain: 0.65, dur: 0.2, freq: 1100, low: 80, tail: 0.6 }),
    empty: () => tone({ freq: 1800, dur: 0.03, type: 'square', gain: 0.03 }),
    reload: () => {
      burst({ dur: 0.04, freq: 3000, q: 4, gain: 0.08 })
      burst({ dur: 0.05, freq: 2200, q: 4, gain: 0.07, at: 0.35 })
    },
    reloadEnd: () => burst({ dur: 0.05, freq: 2600, q: 5, gain: 0.09 }),
    equip: () => burst({ dur: 0.05, freq: 2400, q: 3, gain: 0.05 }),
    swing: () => burst({ dur: 0.14, freq: 900, q: 0.5, gain: 0.05, type: 'bandpass', rate: 1.6 }),
    punch: () => {
      burst({ dur: 0.08, freq: 300, q: 0.8, gain: 0.22, type: 'lowpass' })
      tone({ freq: 110, dur: 0.07, type: 'sine', gain: 0.12 })
    },
    batHit: () => {
      burst({ dur: 0.1, freq: 1200, q: 1.2, gain: 0.2 })
      tone({ freq: 160, dur: 0.1, type: 'triangle', gain: 0.12 })
    },
    breakin: () => {
      for (let n = 0; n < 4; n++) burst({ dur: 0.03, freq: 3400, q: 6, gain: 0.05, at: n * 0.32 })
    },
    alarm: () => {
      for (let n = 0; n < 10; n++)
        tone({ freq: n % 2 ? 960 : 1320, dur: 0.18, type: 'square', gain: 0.03, at: n * 0.2 })
    },
    cash: () => {
      tone({ freq: 1568, dur: 0.06, type: 'triangle', gain: 0.05 })
      tone({ freq: 2093, dur: 0.14, type: 'triangle', gain: 0.05, at: 0.06 })
      burst({ dur: 0.08, freq: 5000, q: 2, gain: 0.03, at: 0.02 })
    },
    phone: () => {
      tone({ freq: 1046, dur: 0.07, type: 'sine', gain: 0.05 })
      tone({ freq: 1318, dur: 0.07, type: 'sine', gain: 0.05, at: 0.09 })
    },
    missionDone: () => {
      for (const [n, f0] of [523, 659, 784, 1046].entries())
        tone({ freq: f0, dur: 0.18, type: 'triangle', gain: 0.06, at: n * 0.09 })
    },
    missionFail: () => {
      for (const [n, f0] of [392, 330, 262].entries())
        tone({ freq: f0, dur: 0.22, type: 'sawtooth', gain: 0.035, at: n * 0.14 })
    },
    busted: () => {
      tone({ freq: 220, dur: 0.6, type: 'sawtooth', gain: 0.05, slide: 0.5 })
      burst({ dur: 0.2, freq: 300, q: 0.6, gain: 0.2, type: 'lowpass' })
    },
    evaded: () => {
      tone({ freq: 660, dur: 0.12, type: 'triangle', gain: 0.05 })
      tone({ freq: 880, dur: 0.2, type: 'triangle', gain: 0.05, at: 0.12 })
    },
    spray: () => burst({ dur: 1.2, freq: 5000, q: 0.4, gain: 0.08, type: 'highpass' }),
    mix: () => {
      for (let n = 0; n < 6; n++)
        burst({ dur: 0.12, freq: 600 + n * 60, q: 1, gain: 0.05, at: n * 0.12 })
    },
    step: (k = 1) =>
      burst({ dur: 0.05, freq: 900 + Math.random() * 500, q: 0.9, gain: 0.05 * k, rate: 0.8 }),
    stepGrass: (k = 1) =>
      burst({ dur: 0.07, freq: 2400, q: 0.5, gain: 0.03 * k, type: 'highpass' }),
    dodge: () => burst({ dur: 0.22, freq: 600, q: 0.6, gain: 0.08, type: 'lowpass' }),
    doorOpen: () => {
      burst({ dur: 0.06, freq: 2600, q: 3, gain: 0.08 })
      tone({ freq: 180, dur: 0.08, type: 'triangle', gain: 0.05, at: 0.02 })
    },
    doorClose: () => {
      burst({ dur: 0.12, freq: 260, q: 0.8, gain: 0.25, type: 'lowpass' })
      tone({ freq: 90, dur: 0.12, type: 'sine', gain: 0.15 })
    },
    crash: (k = 1) => {
      burst({
        dur: 0.25 + k * 0.2,
        freq: 400,
        q: 0.5,
        gain: Math.min(0.5, 0.12 + k * 0.3),
        type: 'lowpass',
      })
      burst({ dur: 0.18, freq: 3200, q: 1.5, gain: Math.min(0.25, k * 0.15), at: 0.02 })
    },
    ui: () => tone({ freq: 880, dur: 0.05, type: 'triangle', gain: 0.04 }),
    uiBack: () => tone({ freq: 520, dur: 0.06, type: 'triangle', gain: 0.04 }),
    save: () => {
      tone({ freq: 660, dur: 0.08, type: 'triangle', gain: 0.05 })
      tone({ freq: 990, dur: 0.12, type: 'triangle', gain: 0.05, at: 0.08 })
    },
    // Hupe: zwei verstimmte Rechtecktöne; at = { x, z } → leiser mit Abstand zum Hörer
    honk: (at) => {
      const d = at?.x !== undefined ? Math.hypot(at.x - listener.x, at.z - listener.z) : 0
      const k = Math.max(0, 1 - d / 70)
      if (k <= 0) return
      for (const f of [392, 466]) tone({ freq: f, dur: 0.32, type: 'square', gain: 0.035 * k })
    },
    thud: (k = 1) => {
      burst({ dur: 0.18, freq: 180, q: 0.7, gain: 0.25 * k, type: 'lowpass' })
      tone({ freq: 70, dur: 0.15, type: 'sine', gain: 0.2 * k })
    },
    hurt: () => {
      tone({ freq: 220, dur: 0.18, type: 'sawtooth', gain: 0.05, slide: 0.6 })
      burst({ dur: 0.12, freq: 500, q: 0.6, gain: 0.12, type: 'lowpass' })
    },
    // Donner: langes, tiefes Grollen, Filter schließt sich
    thunder: (k = 1) => {
      const t = ctx.currentTime
      const src = ctx.createBufferSource()
      src.buffer = noise
      src.playbackRate.value = 0.35
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.setValueAtTime(900, t)
      f.frequency.exponentialRampToValueAtTime(90, t + 3)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.5 * k, t + 0.08)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6)
      src.connect(f).connect(g).connect(amb)
      src.start(t, Math.random())
      src.stop(t + 3.7)
    },
    register: () => {
      tone({ freq: 1320, dur: 0.06, type: 'triangle', gain: 0.05 })
      tone({ freq: 1760, dur: 0.12, type: 'triangle', gain: 0.05, at: 0.07 })
    },
    door: () => burst({ dur: 0.1, freq: 400, q: 1, gain: 0.15, type: 'lowpass' }),
  }

  const listener = { x: 0, z: 0 }

  function play(name, ...args) {
    if (ctx.state !== 'running') return
    SOUNDS[name]?.(...args)
  }

  // Takte für Club-Bässe (128 BPM) und Herzschlag
  let beatT = 0
  let heartT = 0
  function clubKick(k) {
    const t = ctx.currentTime
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(110, t)
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 180
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.16 * k, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28)
    o.connect(lp).connect(g).connect(amb)
    o.start(t)
    o.stop(t + 0.3)
  }

  /** Pro Bild: Zustand der Szene */
  function update(dt, s) {
    const now = ctx.currentTime
    if (!s.paused && (s.club ?? 0) > 0.02) {
      beatT -= dt
      if (beatT <= 0) {
        beatT += 60 / 128
        clubKick(s.club)
      }
    }
    if (!s.paused && (s.heart ?? 0) > 0.02) {
      heartT -= dt
      if (heartT <= 0) {
        heartT = 0.95 - s.heart * 0.35
        tone({ freq: 62, dur: 0.12, type: 'sine', gain: 0.12 * s.heart })
        tone({ freq: 55, dur: 0.14, type: 'sine', gain: 0.09 * s.heart, at: 0.2 })
      }
    }
    const quiet = s.paused ? 0.35 : 1
    cityG.gain.setTargetAtTime((0.16 - s.night * 0.07) * quiet, now, 0.4)
    cityLP.frequency.setTargetAtTime(320 + (1 - s.night) * 220, now, 0.5)
    hissG.gain.setTargetAtTime((0.025 + s.rain * 0.12) * quiet, now, 0.4)
    // Motor
    if (s.engine) {
      const sp = Math.max(0, s.speed) / 50
      const gear = Math.min(4, Math.floor(sp * 4))
      const inGear = sp * 4 - gear
      const f = 42 + gear * 11 + inGear * 44 + (s.throttle ? 8 : 0)
      o1.frequency.setTargetAtTime(f, now, 0.05)
      o2.frequency.setTargetAtTime(f * 1.5, now, 0.05)
      engLP.frequency.setTargetAtTime(420 + sp * 1400 + (s.throttle ? 500 : 0), now, 0.08)
      engG.gain.setTargetAtTime((0.05 + sp * 0.06 + (s.throttle ? 0.03 : 0)) * quiet, now, 0.06)
    } else engG.gain.setTargetAtTime(0, now, 0.08)
    // Sirene: Wechsel zwischen zwei Tönen (wie ein Martinshorn), lauter je näher
    const sirenK = Math.max(0, s.siren ?? 0)
    if (sirenK > 0.01) {
      const hi = Math.floor(now * 1.6) % 2 === 0
      sir.frequency.setTargetAtTime(hi ? 760 : 570, now, 0.02)
    }
    sirG.gain.setTargetAtTime(sirenK * sirenK * 0.07 * quiet, now, 0.15)
  }

  function setVolumes({ master: m = 0.8, sfx: e = 0.8, ambient: a = 0.7 }) {
    master.gain.value = m
    sfx.gain.value = e
    amb.gain.value = a
  }

  return {
    play,
    update,
    setVolumes,
    setListener(x, z) {
      listener.x = x
      listener.z = z
    },
    resume() {
      if (ctx.state === 'suspended') ctx.resume()
    },
    dispose() {
      for (const n of [city, hiss, o1, o2, sir]) {
        try {
          n.stop()
        } catch {
          // bereits gestoppt
        }
      }
      ctx.close()
    },
  }
}
