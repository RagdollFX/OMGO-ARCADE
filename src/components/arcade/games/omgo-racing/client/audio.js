// Sound von OMGO RACING – vollständig mit WebAudio synthetisiert (keine Audiodateien, keine fremden Assets).
//   Motor: zwei Oszillatoren + Filter, Tonhöhe folgt Tempo und Gas (dynamisch)
//   Driften: gefiltertes Rauschen, Tonhöhe je Mini-Turbo-Stufe
//   Einmalige Effekte: Boost, Items, Treffer, Kollision, Countdown, Ziel, Case-Opening
//   Musik: kleiner Sequencer (Bass + Arpeggio), eigene Lautstärke
import { settings } from '../meta/settings.js'
import { menuMusic } from '../../../core/menuMusic.js'

let shared = null
export function getAudio() {
  if (!shared) shared = createAudio()
  return shared
}

function createAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext
  const ctx = Ctx ? new Ctx() : null
  if (!ctx) {
    const noop = () => {}
    return { play: noop, engine: () => ({ update: noop, stop: noop }), music: { start: noop, stop: noop }, resume: noop, applyVolumes: noop, setListener: noop }
  }
  const master = ctx.createGain()
  const sfx = ctx.createGain()
  const musicBus = ctx.createGain()
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -12
  comp.ratio.value = 4
  sfx.connect(master)
  musicBus.connect(master)
  master.connect(comp).connect(ctx.destination)

  function applyVolumes() {
    master.gain.value = settings.audio.master
    sfx.gain.value = settings.audio.sfx
    musicBus.gain.value = settings.audio.music * 0.5
  }
  applyVolumes()

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const nd = noise.getChannelData(0)
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1

  const listener = { x: 0, y: 0, z: 0, yaw: 0 }
  function out(pos, gain) {
    const g = ctx.createGain()
    g.gain.value = gain
    if (!pos) {
      g.connect(sfx)
      return g
    }
    const dx = pos.x - listener.x
    const dz = pos.z - listener.z
    const dist = Math.hypot(dx, pos.y - listener.y, dz)
    if (dist > 120) return null
    g.gain.value = gain / (1 + dist * 0.06) ** 1.3
    const pan = ctx.createStereoPanner()
    const right = (dx * -Math.cos(listener.yaw) + dz * Math.sin(listener.yaw)) / Math.max(1, dist)
    pan.pan.value = Math.max(-0.8, Math.min(0.8, right))
    g.connect(pan).connect(sfx)
    return g
  }

  function tone(dest, { t = 0, freq = 440, to = null, dur = 0.15, type = 'square', gain = 0.3, attack = 0.005 }) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const t0 = ctx.currentTime + t
    o.type = type
    o.frequency.setValueAtTime(freq, t0)
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur)
    g.gain.setValueAtTime(0, t0)
    g.gain.linearRampToValueAtTime(gain, t0 + attack)
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur)
    o.connect(g).connect(dest)
    o.start(t0)
    o.stop(t0 + dur + 0.05)
  }

  function burst(dest, { t = 0, dur = 0.2, freq = 1000, to = null, q = 1, type = 'bandpass', gain = 0.4 }) {
    const s = ctx.createBufferSource()
    s.buffer = noise
    const f = ctx.createBiquadFilter()
    f.type = type
    f.Q.value = q
    const t0 = ctx.currentTime + t
    f.frequency.setValueAtTime(freq, t0)
    if (to) f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t0 + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, t0)
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur)
    s.connect(f).connect(g).connect(dest)
    s.start(t0, Math.random())
    s.stop(t0 + dur + 0.05)
  }

  const SOUNDS = {
    count: (d) => tone(d, { freq: 520, dur: 0.28, type: 'square', gain: 0.22 }),
    go: (d) => {
      tone(d, { freq: 1040, dur: 0.6, type: 'square', gain: 0.22 })
      tone(d, { freq: 1560, dur: 0.6, type: 'triangle', gain: 0.12 })
    },
    boost: (d, lvl = 1) => {
      burst(d, { dur: 0.45 + lvl * 0.15, freq: 400, to: 2800, q: 0.8, gain: 0.35 })
      tone(d, { freq: 180, to: 520 + lvl * 120, dur: 0.35, type: 'sawtooth', gain: 0.08 })
    },
    miniTurbo: (d, tier = 1) => {
      tone(d, { freq: 420 + tier * 140, to: 1300 + tier * 300, dur: 0.22, type: 'square', gain: 0.12 })
      burst(d, { dur: 0.5 + tier * 0.2, freq: 600, to: 3200, q: 0.7, gain: 0.32 })
    },
    pad: (d) => {
      tone(d, { freq: 300, to: 1200, dur: 0.25, type: 'sawtooth', gain: 0.1 })
      burst(d, { dur: 0.6, freq: 800, to: 3000, q: 0.6, gain: 0.3 })
    },
    pickup: (d) => [660, 880, 1320].forEach((f, i) => tone(d, { t: i * 0.05, freq: f, dur: 0.12, type: 'triangle', gain: 0.18 })),
    roulette: (d) => tone(d, { freq: 1200 + Math.random() * 300, dur: 0.04, type: 'square', gain: 0.05 }),
    item: (d) => [988, 1318].forEach((f, i) => tone(d, { t: i * 0.07, freq: f, dur: 0.14, type: 'square', gain: 0.12 })),
    use: (d) => tone(d, { freq: 500, to: 900, dur: 0.12, type: 'triangle', gain: 0.18 }),
    rocket: (d) => burst(d, { dur: 0.6, freq: 300, to: 1600, q: 1.5, gain: 0.35 }),
    drop: (d) => tone(d, { freq: 300, to: 160, dur: 0.15, type: 'square', gain: 0.18 }),
    shield: (d) => tone(d, { freq: 300, to: 900, dur: 0.5, type: 'sine', gain: 0.25 }),
    shieldBreak: (d) => {
      tone(d, { freq: 1400, to: 300, dur: 0.3, type: 'triangle', gain: 0.2 })
      burst(d, { dur: 0.3, freq: 4000, q: 2, gain: 0.25 })
    },
    emp: (d) => {
      tone(d, { freq: 90, to: 40, dur: 0.7, type: 'sawtooth', gain: 0.3 })
      burst(d, { dur: 0.5, freq: 2500, to: 300, q: 3, gain: 0.3 })
    },
    wave: (d) => {
      tone(d, { freq: 120, to: 50, dur: 0.5, type: 'sine', gain: 0.5 })
      burst(d, { dur: 0.4, freq: 600, to: 120, type: 'lowpass', gain: 0.5 })
    },
    explosion: (d) => {
      burst(d, { dur: 0.8, freq: 900, to: 80, type: 'lowpass', q: 0.7, gain: 0.9 })
      tone(d, { freq: 110, to: 35, dur: 0.6, type: 'sine', gain: 0.5 })
    },
    hit: (d) => {
      tone(d, { freq: 700, to: 140, dur: 0.4, type: 'square', gain: 0.18 })
      burst(d, { dur: 0.25, freq: 1500, q: 1, gain: 0.3 })
    },
    bump: (d, f = 1) => burst(d, { dur: 0.12, freq: 220, type: 'lowpass', gain: 0.25 * f }),
    wall: (d, f = 1) => {
      burst(d, { dur: 0.16, freq: 300, type: 'lowpass', gain: 0.35 * f })
      tone(d, { freq: 90, to: 60, dur: 0.12, type: 'square', gain: 0.1 * f })
    },
    land: (d, f = 1) => burst(d, { dur: 0.14, freq: 180, type: 'lowpass', gain: 0.3 * f }),
    hop: (d) => tone(d, { freq: 300, to: 520, dur: 0.08, type: 'triangle', gain: 0.08 }),
    trick: (d) => [784, 1046, 1318].forEach((f, i) => tone(d, { t: i * 0.04, freq: f, dur: 0.1, type: 'square', gain: 0.1 })),
    lap: (d) => [784, 988].forEach((f, i) => tone(d, { t: i * 0.1, freq: f, dur: 0.2, type: 'square', gain: 0.15 })),
    finalLap: (d) => [523, 659, 784, 1046].forEach((f, i) => tone(d, { t: i * 0.1, freq: f, dur: 0.22, type: 'square', gain: 0.15 })),
    finish: (d) => {
      const notes = [523, 659, 784, 1046, 784, 1046, 1318]
      notes.forEach((f, i) => tone(d, { t: i * 0.11, freq: f, dur: 0.25, type: 'square', gain: 0.14 }))
    },
    fall: (d) => tone(d, { freq: 900, to: 120, dur: 0.9, type: 'triangle', gain: 0.15 }),
    tick: (d) => tone(d, { freq: 1800, dur: 0.025, type: 'square', gain: 0.06 }),
    reveal: (d, rarity = 0) => {
      const base = [392, 440, 523, 659, 784][rarity] ?? 392
      ;[1, 1.25, 1.5, 2].forEach((m, i) => tone(d, { t: i * 0.09, freq: base * m, dur: 0.3 + rarity * 0.08, type: rarity >= 3 ? 'sawtooth' : 'triangle', gain: 0.13 }))
      if (rarity >= 3) burst(d, { t: 0.3, dur: 1.2, freq: 3000, to: 8000, q: 0.5, gain: 0.2 })
    },
    click: (d) => tone(d, { freq: 900, dur: 0.04, type: 'square', gain: 0.06 }),
    buy: (d) => [880, 1175].forEach((f, i) => tone(d, { t: i * 0.06, freq: f, dur: 0.1, type: 'triangle', gain: 0.12 })),
  }

  function play(name, pos = null, gain = 1, arg) {
    if (ctx.state === 'suspended') return
    const d = out(pos, gain)
    if (!d) return
    SOUNDS[name]?.(d, arg)
  }

  /** Dauerhafter Motorklang je Kart (lokaler Spieler laut, andere leiser/räumlich). */
  function engine(local = true) {
    const g = ctx.createGain()
    g.gain.value = 0
    const pan = ctx.createStereoPanner()
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    const o1 = ctx.createOscillator()
    o1.type = 'sawtooth'
    const o2 = ctx.createOscillator()
    o2.type = 'square'
    const g2 = ctx.createGain()
    g2.gain.value = 0.35
    o1.connect(lp)
    o2.connect(g2).connect(lp)
    lp.connect(g).connect(pan).connect(sfx)
    // Driftquietschen
    const ds = ctx.createBufferSource()
    ds.buffer = noise
    ds.loop = true
    const df = ctx.createBiquadFilter()
    df.type = 'bandpass'
    df.Q.value = 6
    df.frequency.value = 1800
    const dg = ctx.createGain()
    dg.gain.value = 0
    ds.connect(df).connect(dg).connect(pan)
    o1.start()
    o2.start()
    ds.start()
    let stopped = false
    return {
      update({ speed, throttle, drift, tier, boost, pos, air }) {
        if (stopped) return
        const now = ctx.currentTime
        const sp = Math.max(0, speed) / 68 // Höchsttempo (KART.maxSpeed)
        // Gänge: Tonhöhe steigt und fällt in Stufen
        const gear = Math.min(3, Math.floor(sp * 3.2))
        const inGear = sp * 3.2 - gear
        const f = 55 + gear * 14 + inGear * 55 + (throttle ? 10 : 0) + (boost ? 25 : 0) + (air ? 15 : 0)
        o1.frequency.setTargetAtTime(f, now, 0.05)
        o2.frequency.setTargetAtTime(f * 1.5, now, 0.05)
        lp.frequency.setTargetAtTime(600 + sp * 1600 + (throttle ? 600 : 0) + (boost ? 1200 : 0), now, 0.08)
        let vol = (local ? 0.16 : 0.12) * (0.4 + sp * 0.6 + (throttle ? 0.2 : 0))
        if (pos && !local) {
          const dist = Math.hypot(pos.x - listener.x, pos.z - listener.z)
          vol /= 1 + dist * 0.12
          const right = ((pos.x - listener.x) * -Math.cos(listener.yaw) + (pos.z - listener.z) * Math.sin(listener.yaw)) / Math.max(1, dist)
          pan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, right)), now, 0.1)
        }
        g.gain.setTargetAtTime(vol, now, 0.06)
        dg.gain.setTargetAtTime(drift ? (local ? 0.05 : 0.02) * (1 + tier * 0.3) : 0, now, 0.05)
        df.frequency.setTargetAtTime(1500 + tier * 500, now, 0.1)
      },
      stop() {
        if (stopped) return
        stopped = true
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
        dg.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
        setTimeout(() => {
          for (const n of [o1, o2, ds]) n.stop()
          pan.disconnect()
        }, 300)
      },
    }
  }

  // ---------- Musik ----------
  const music = (() => {
    let timer = null
    let step = 0
    let style = 'valley'
    const STYLES = {
      valley: { bass: [0, 0, 5, 5, 7, 7, 5, 3], arp: [0, 4, 7, 12], root: 196, bpm: 132, wave: 'square' },
      menu: { bass: [0, 0, 7, 7, 5, 5, 4, 4], arp: [0, 4, 7, 11], root: 220, bpm: 108, wave: 'triangle' },
    }
    function tick() {
      const s = STYLES[style]
      const st = 60 / s.bpm / 2
      const t0 = ctx.currentTime + 0.05
      const bar = Math.floor(step / 8) % s.bass.length
      if (step % 2 === 0) tone(musicBus, { t: 0.05, freq: (s.root / 2) * 2 ** (s.bass[bar] / 12), dur: st * 1.8, type: s.wave, gain: 0.16 })
      const n = s.arp[step % s.arp.length] + s.bass[bar]
      tone(musicBus, { t: 0.05, freq: s.root * 2 * 2 ** (n / 12), dur: st * 0.9, type: 'square', gain: 0.045 })
      if (step % 4 === 0) burst(musicBus, { t: 0.05, dur: 0.12, freq: 120, type: 'lowpass', gain: 0.4 })
      if (step % 4 === 2) burst(musicBus, { t: 0.05, dur: 0.08, freq: 6000, type: 'highpass', gain: 0.12 })
      step++
      void t0
    }
    return {
      start(name = 'menu') {
        style = STYLES[name] ? name : 'menu'
        if (timer) clearInterval(timer)
        step = 0
        timer = setInterval(() => {
          // Läuft die Hintergrundmusik der Spielhalle, schweigt die eigene Rennmusik
          if (ctx.state === 'running' && !menuMusic.playing) tick()
        }, (60 / STYLES[style].bpm / 2) * 1000)
      },
      stop() {
        if (timer) clearInterval(timer)
        timer = null
      },
    }
  })()

  return {
    ctx,
    play,
    engine,
    music,
    applyVolumes,
    resume() {
      if (ctx.state === 'suspended') ctx.resume()
    },
    setListener(x, y, z, yaw) {
      listener.x = x
      listener.y = y
      listener.z = z
      listener.yaw = yaw
    },
  }
}
