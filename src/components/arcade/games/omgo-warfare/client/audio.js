// Sounds, live synthetisiert mit WebAudio (keine Audiodateien).
// Räumlich: Lautstärke nach Entfernung, Stereo-Panorama nach Richtung relativ zum Blick.
let shared = null

/** Ein AudioContext für alle Spielteile (Spiel, Case-Opening, Menü). */
export function getAudio() {
  if (!shared) shared = createAudio()
  return shared
}

function createAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext
  const ctx = Ctx ? new Ctx() : null
  let volume = 0.7
  const master = ctx ? ctx.createGain() : null
  if (ctx) {
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 4
    master.connect(comp).connect(ctx.destination)
    master.gain.value = volume
  }
  const listener = { x: 0, y: 0, z: 0, yaw: 0 }

  // Rauschpuffer (2 s) für Schüsse, Schritte, Slides
  let noise = null
  if (ctx) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }

  function out(pos, gainValue) {
    const g = ctx.createGain()
    g.gain.value = gainValue
    if (!pos) {
      g.connect(master)
      return g
    }
    const dx = pos.x - listener.x
    const dz = pos.z - listener.z
    const dist = Math.hypot(dx, pos.y - listener.y, dz)
    g.gain.value = gainValue / (1 + dist * 0.09) ** 1.4
    const pan = ctx.createStereoPanner()
    // rechts = (cos yaw, -sin yaw)
    const right = (dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw)) / Math.max(1, dist)
    pan.pan.value = Math.max(-0.85, Math.min(0.85, right))
    g.connect(pan).connect(master)
    // Entfernte Schüsse klingen dumpfer
    if (dist > 8) {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = Math.max(900, 9000 - dist * 160)
      lp.connect(g)
      return lp
    }
    return g
  }

  function noiseBurst(dest, { t = 0, dur = 0.1, freq = 1200, q = 0.8, type = 'bandpass', gain = 1, sweep = 0 }) {
    const now = ctx.currentTime + t
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = 0.8 + Math.random() * 0.4
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(freq, now)
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), now + dur)
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, now)
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur)
    src.connect(f).connect(g).connect(dest)
    src.start(now, Math.random())
    src.stop(now + dur + 0.05)
  }

  function tone(dest, { t = 0, dur = 0.1, freq = 440, to = null, type = 'sine', gain = 0.5, attack = 0.002 }) {
    const now = ctx.currentTime + t
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, now)
    if (to) o.frequency.exponentialRampToValueAtTime(to, now + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(gain, now + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur)
    o.connect(g).connect(dest)
    o.start(now)
    o.stop(now + dur + 0.05)
  }

  const SHOTS = {
    ar: (d) => {
      noiseBurst(d, { dur: 0.16, freq: 1400, q: 0.7, gain: 1.1, sweep: 0.4 })
      tone(d, { dur: 0.12, freq: 140, to: 50, type: 'triangle', gain: 0.9 })
    },
    smg: (d) => {
      noiseBurst(d, { dur: 0.1, freq: 2200, q: 0.9, gain: 0.9, sweep: 0.5 })
      tone(d, { dur: 0.07, freq: 190, to: 70, type: 'triangle', gain: 0.6 })
    },
    sniper: (d) => {
      noiseBurst(d, { dur: 0.5, freq: 900, q: 0.5, gain: 1.4, sweep: 0.25 })
      tone(d, { dur: 0.35, freq: 90, to: 32, type: 'sawtooth', gain: 0.8 })
      noiseBurst(d, { t: 0.05, dur: 0.9, freq: 400, q: 0.4, type: 'lowpass', gain: 0.35 })
    },
    shotgun: (d) => {
      noiseBurst(d, { dur: 0.35, freq: 700, q: 0.4, gain: 1.4, sweep: 0.3 })
      tone(d, { dur: 0.2, freq: 110, to: 38, type: 'triangle', gain: 1 })
      noiseBurst(d, { t: 0.32, dur: 0.06, freq: 2500, q: 3, gain: 0.35 })
      noiseBurst(d, { t: 0.42, dur: 0.06, freq: 1800, q: 3, gain: 0.35 })
    },
    pistol: (d) => {
      noiseBurst(d, { dur: 0.12, freq: 1800, q: 0.8, gain: 0.9, sweep: 0.45 })
      tone(d, { dur: 0.08, freq: 220, to: 80, type: 'triangle', gain: 0.5 })
    },
  }

  const SOUNDS = {
    reload: (d) => {
      noiseBurst(d, { dur: 0.05, freq: 3000, q: 4, gain: 0.5 })
      noiseBurst(d, { t: 0.45, dur: 0.06, freq: 2400, q: 4, gain: 0.6 })
      tone(d, { t: 0.46, dur: 0.05, freq: 900, type: 'square', gain: 0.05 })
    },
    empty: (d) => noiseBurst(d, { dur: 0.04, freq: 4000, q: 6, gain: 0.4 }),
    switch: (d) => noiseBurst(d, { dur: 0.07, freq: 2600, q: 3, gain: 0.35 }),
    jump: (d) => noiseBurst(d, { dur: 0.08, freq: 500, q: 1, gain: 0.25 }),
    perfectHop: (d) => tone(d, { dur: 0.08, freq: 880, to: 1320, type: 'sine', gain: 0.06 }),
    land: (d, v = 1) => {
      noiseBurst(d, { dur: 0.12, freq: 300, q: 0.8, type: 'lowpass', gain: 0.4 * v })
      tone(d, { dur: 0.1, freq: 90, to: 50, gain: 0.3 * v })
    },
    step: (d) => noiseBurst(d, { dur: 0.06, freq: 650, q: 1.2, gain: 0.18 }),
    slide: (d) => noiseBurst(d, { dur: 0.55, freq: 1400, q: 0.6, gain: 0.35, sweep: 0.35 }),
    hit: (d) => tone(d, { dur: 0.06, freq: 1900, type: 'square', gain: 0.09 }),
    headshot: (d) => {
      tone(d, { dur: 0.12, freq: 2400, type: 'sine', gain: 0.2 })
      tone(d, { t: 0.04, dur: 0.18, freq: 3600, type: 'sine', gain: 0.12 })
    },
    kill: (d) => {
      tone(d, { dur: 0.12, freq: 660, type: 'triangle', gain: 0.25 })
      tone(d, { t: 0.08, dur: 0.22, freq: 990, type: 'triangle', gain: 0.25 })
    },
    hurt: (d) => {
      tone(d, { dur: 0.15, freq: 120, to: 60, type: 'sawtooth', gain: 0.25 })
      noiseBurst(d, { dur: 0.1, freq: 400, q: 1, type: 'lowpass', gain: 0.3 })
    },
    death: (d) => {
      tone(d, { dur: 0.6, freq: 300, to: 60, type: 'sawtooth', gain: 0.25 })
      noiseBurst(d, { dur: 0.4, freq: 800, q: 0.6, gain: 0.4, sweep: 0.2 })
    },
    spawn: (d) => {
      tone(d, { dur: 0.25, freq: 440, to: 880, type: 'sine', gain: 0.12 })
    },
    beep: (d, v = 0) => tone(d, { dur: 0.12, freq: v ? 1320 : 660, type: 'square', gain: 0.08 }),
    tick: (d) => noiseBurst(d, { dur: 0.025, freq: 3500, q: 5, gain: 0.5 }),
    click: (d) => tone(d, { dur: 0.04, freq: 1200, type: 'square', gain: 0.05 }),
    reveal: (d, rarity = 0) => {
      const base = [392, 440, 523, 587, 659][rarity] ?? 440
      ;[0, 4, 7, 12].forEach((s, i) => tone(d, { t: i * 0.07, dur: 0.6 + rarity * 0.15, freq: base * 2 ** (s / 12), type: 'triangle', gain: 0.14 }))
      if (rarity >= 3) noiseBurst(d, { t: 0.05, dur: 1.2, freq: 6000, q: 0.5, type: 'highpass', gain: 0.25 })
    },
    buy: (d) => tone(d, { dur: 0.15, freq: 880, to: 1760, type: 'sine', gain: 0.12 }),
  }

  return {
    get available() {
      return !!ctx
    },
    setVolume(v) {
      volume = v
      if (master) master.gain.value = v
    },
    setListener(x, y, z, yaw) {
      listener.x = x
      listener.y = y
      listener.z = z
      listener.yaw = yaw
    },
    resume() {
      if (ctx && ctx.state === 'suspended') ctx.resume()
    },
    shot(weapon, pos, local) {
      if (!ctx || volume <= 0) return
      ;(SHOTS[weapon] ?? SHOTS.ar)(out(local ? null : pos, local ? 0.55 : 0.9))
    },
    play(name, pos = null, gain = 1, arg) {
      if (!ctx || volume <= 0 || !SOUNDS[name]) return
      SOUNDS[name](out(pos, gain), arg)
    },
  }
}
