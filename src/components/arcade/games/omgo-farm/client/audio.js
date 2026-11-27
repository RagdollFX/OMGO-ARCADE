// Klangwelt von OMGO FARM – komplett per WebAudio synthetisiert (keine Audiodateien):
//   Effekte   Schritte, Hacke, Gießen, Pflanzen, Ernte, Axt, Spitzhacke, Tiere, UI
//   Ambiente  Wind (gefiltertes Rauschen), Regen, Vogelgezwitscher am Tag, Grillen in der Nacht
//   Musik     ruhige, generative Pentatonik-Melodie mit weichem Echo
// Der AudioContext entsteht erst bei der ersten Benutzeraktion; dispose() schließt ihn wieder.

import { menuMusic } from '../../../core/menuMusic.js'

const PENTA = [0, 2, 4, 7, 9]

export function createAudio() {
  let ctx = null
  let master, sfx, amb, music, echo, echoGain
  let noiseBuf = null
  const loops = {}
  const vol = { master: 0.8, sfx: 0.8, ambient: 0.7, music: 0.45 }
  let musicTimer = 0
  let chord = 0
  let birdTimer = 2
  let cricketTimer = 0
  let disposed = false

  function ensure() {
    if (ctx || disposed) return ctx
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    master = ctx.createGain()
    master.connect(ctx.destination)
    sfx = ctx.createGain()
    amb = ctx.createGain()
    music = ctx.createGain()
    sfx.connect(master)
    amb.connect(master)
    // Musik mit Echo
    echo = ctx.createDelay(1.5)
    echo.delayTime.value = 0.42
    echoGain = ctx.createGain()
    echoGain.gain.value = 0.38
    const echoLp = ctx.createBiquadFilter()
    echoLp.type = 'lowpass'
    echoLp.frequency.value = 1800
    music.connect(master)
    music.connect(echo)
    echo.connect(echoLp).connect(echoGain).connect(echo)
    echoGain.connect(master)
    const len = ctx.sampleRate * 2
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    let b = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      b = 0.97 * b + 0.03 * w // leicht rosa
      d[i] = w * 0.5 + b * 2.5
    }
    applyVolumes()
    startLoops()
    return ctx
  }

  function applyVolumes() {
    if (!ctx) return
    master.gain.value = vol.master
    sfx.gain.value = vol.sfx
    amb.gain.value = vol.ambient
    music.gain.value = vol.music * 0.5
  }

  function resume() {
    if (!ensure()) return
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  }

  // ---------- Bausteine ----------
  function tone({
    f0,
    f1 = f0,
    dur = 0.15,
    type = 'sine',
    vol: v = 0.2,
    delay = 0,
    attack = 0.01,
    out = sfx,
    filter = 0,
    vibrato = 0,
  }) {
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
    if (vibrato) {
      const l = ctx.createOscillator()
      const lg = ctx.createGain()
      l.frequency.value = 7
      lg.gain.value = vibrato
      l.connect(lg).connect(o.frequency)
      l.start(t)
      l.stop(t + dur + 0.05)
    }
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(v, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    let node = o
    if (filter) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = filter
      node = node.connect(f)
    }
    node.connect(g).connect(out)
    o.start(t)
    o.stop(t + dur + 0.05)
  }

  function noise({
    dur = 0.1,
    vol: v = 0.2,
    delay = 0,
    freq = 1200,
    q = 1,
    type = 'bandpass',
    out = sfx,
    sweep = 0,
  }) {
    const t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = noiseBuf
    src.playbackRate.value = 0.9 + Math.random() * 0.2
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(freq, t)
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur)
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(v, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(out)
    src.start(t, Math.random() * 1.5)
    src.stop(t + dur + 0.05)
  }

  // ---------- Effekte ----------
  const SOUNDS = {
    step: ({ surface = 'grass' } = {}) => {
      if (surface === 'path') noise({ dur: 0.07, vol: 0.12, freq: 2400, q: 1.4 })
      else noise({ dur: 0.09, vol: 0.09, freq: 900 + Math.random() * 300, q: 0.8, type: 'lowpass' })
    },
    hoe: () => {
      noise({ dur: 0.16, vol: 0.35, freq: 500, q: 0.9, type: 'lowpass' })
      tone({ f0: 140, f1: 70, dur: 0.12, type: 'triangle', vol: 0.25 })
      noise({ dur: 0.2, vol: 0.12, freq: 2600, q: 0.6, delay: 0.03 })
    },
    water: () => {
      noise({ dur: 0.55, vol: 0.14, freq: 3000, q: 0.5, type: 'highpass' })
      for (let k = 0; k < 5; k++)
        tone({
          f0: 500 + Math.random() * 600,
          f1: 900 + Math.random() * 700,
          dur: 0.06,
          vol: 0.06,
          delay: 0.05 + k * 0.08,
        })
    },
    refill: () => {
      for (let k = 0; k < 8; k++)
        tone({ f0: 300 + k * 60, f1: 500 + k * 80, dur: 0.08, vol: 0.08, delay: k * 0.06 })
      noise({ dur: 0.6, vol: 0.1, freq: 1500, q: 0.6 })
    },
    plant: () => {
      noise({ dur: 0.12, vol: 0.18, freq: 700, type: 'lowpass' })
      tone({ f0: 660, f1: 990, dur: 0.12, vol: 0.08, delay: 0.08 })
    },
    harvest: () => {
      tone({ f0: 300, f1: 180, dur: 0.08, type: 'triangle', vol: 0.18 })
      tone({ f0: 880, dur: 0.1, vol: 0.1, delay: 0.08 })
      tone({ f0: 1320, dur: 0.16, vol: 0.09, delay: 0.15 })
    },
    chop: () => {
      tone({ f0: 220, f1: 120, dur: 0.1, type: 'square', vol: 0.12, filter: 900 })
      noise({ dur: 0.12, vol: 0.3, freq: 1100, q: 2 })
    },
    fell: () => {
      noise({ dur: 0.7, vol: 0.25, freq: 600, q: 0.5, type: 'lowpass', sweep: 0.3 })
      tone({ f0: 90, f1: 45, dur: 0.5, type: 'triangle', vol: 0.3, delay: 0.15 })
      noise({ dur: 1, vol: 0.12, freq: 3000, q: 0.5, delay: 0.1 })
    },
    mine: () => {
      tone({ f0: 1800, f1: 1500, dur: 0.12, type: 'triangle', vol: 0.12 })
      tone({ f0: 2700, dur: 0.08, vol: 0.06 })
      noise({ dur: 0.08, vol: 0.25, freq: 3500, q: 3 })
    },
    break: () => {
      for (let k = 0; k < 4; k++)
        noise({ dur: 0.1, vol: 0.2, freq: 1500 + k * 500, q: 2, delay: k * 0.04 })
      tone({ f0: 160, f1: 80, dur: 0.2, type: 'triangle', vol: 0.2 })
    },
    clear: () => noise({ dur: 0.18, vol: 0.16, freq: 1800, q: 0.7, sweep: 0.5 }),
    pickup: () => {
      tone({ f0: 660, f1: 880, dur: 0.08, vol: 0.1 })
      tone({ f0: 990, dur: 0.1, vol: 0.08, delay: 0.07 })
    },
    place: () => {
      tone({ f0: 180, f1: 120, dur: 0.1, type: 'triangle', vol: 0.2 })
      noise({ dur: 0.1, vol: 0.12, freq: 900, type: 'lowpass' })
    },
    coin: () => {
      tone({ f0: 1320, dur: 0.08, vol: 0.12, type: 'square', filter: 3500 })
      tone({ f0: 1760, dur: 0.18, vol: 0.1, type: 'square', filter: 3500, delay: 0.07 })
    },
    ui: () => tone({ f0: 760, f1: 900, dur: 0.06, vol: 0.06 }),
    denied: () => tone({ f0: 240, f1: 180, dur: 0.14, type: 'triangle', vol: 0.12 }),
    task: () =>
      [0, 4, 7, 12].forEach((n, k) =>
        tone({ f0: 523 * 2 ** (n / 12), dur: 0.22, vol: 0.1, delay: k * 0.09, type: 'triangle' }),
      ),
    build: () => {
      for (let k = 0; k < 3; k++) {
        tone({ f0: 160, f1: 110, dur: 0.1, type: 'triangle', vol: 0.22, delay: k * 0.14 })
        noise({ dur: 0.08, vol: 0.15, freq: 1200, q: 2, delay: k * 0.14 })
      }
      ;[0, 4, 7, 12].forEach((n, k) =>
        tone({ f0: 392 * 2 ** (n / 12), dur: 0.25, vol: 0.08, delay: 0.45 + k * 0.08 }),
      )
    },
    cluck: () => {
      tone({ f0: 620, f1: 480, dur: 0.07, type: 'square', vol: 0.06, filter: 2000 })
      tone({ f0: 700, f1: 520, dur: 0.09, type: 'square', vol: 0.06, filter: 2000, delay: 0.1 })
    },
    moo: () =>
      tone({
        f0: 160,
        f1: 120,
        dur: 0.9,
        type: 'sawtooth',
        vol: 0.12,
        filter: 700,
        attack: 0.12,
        vibrato: 3,
      }),
    baa: () =>
      tone({
        f0: 420,
        f1: 360,
        dur: 0.55,
        type: 'sawtooth',
        vol: 0.08,
        filter: 1600,
        attack: 0.05,
        vibrato: 18,
      }),
    pet: () =>
      [0, 7].forEach((n, k) =>
        tone({ f0: 880 * 2 ** (n / 12), dur: 0.14, vol: 0.07, delay: k * 0.1 }),
      ),
    sleep: () =>
      [12, 7, 4, 0].forEach((n, k) =>
        tone({ f0: 392 * 2 ** (n / 12), dur: 0.5, vol: 0.08, delay: k * 0.22, type: 'triangle' }),
      ),
    morning: () =>
      [0, 4, 7, 11, 14].forEach((n, k) =>
        tone({ f0: 392 * 2 ** (n / 12), dur: 0.5, vol: 0.07, delay: k * 0.12 }),
      ),
  }

  function play(kind, opts) {
    if (!ctx || disposed || ctx.state !== 'running') return
    SOUNDS[kind]?.(opts)
  }

  // ---------- Ambiente ----------
  function startLoops() {
    const make = (freq, type, q) => {
      const src = ctx.createBufferSource()
      src.buffer = noiseBuf
      src.loop = true
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      const g = ctx.createGain()
      g.gain.value = 0
      src.connect(f).connect(g).connect(amb)
      src.start()
      return { src, f, g }
    }
    loops.wind = make(420, 'bandpass', 0.6)
    loops.rain = make(2400, 'highpass', 0.3)
    loops.rainLow = make(500, 'lowpass', 0.5)
  }

  function chirp(delay = 0) {
    const base = 2600 + Math.random() * 1600
    const n = 2 + Math.floor(Math.random() * 4)
    for (let k = 0; k < n; k++)
      tone({
        f0: base,
        f1: base * (1.2 + Math.random() * 0.4),
        dur: 0.06 + Math.random() * 0.05,
        vol: 0.035,
        delay: delay + k * 0.09,
        out: amb,
      })
  }

  function cricket() {
    const f = 4200 + Math.random() * 400
    for (let k = 0; k < 3; k++)
      tone({ f0: f, dur: 0.03, vol: 0.018, delay: k * 0.05, out: amb, type: 'triangle' })
  }

  function musicNote() {
    const roots = [0, -3, 5, 7] // I – vi – IV – V
    const root = roots[chord % 4]
    const n =
      PENTA[Math.floor(Math.random() * PENTA.length)] + root + (Math.random() < 0.3 ? 12 : 0)
    const f = 392 * 2 ** (n / 12)
    tone({ f0: f, dur: 1.4, vol: 0.06, attack: 0.03, out: music, type: 'triangle' })
    if (Math.random() < 0.25) tone({ f0: f * 1.5, dur: 1.2, vol: 0.025, delay: 0.25, out: music })
  }
  function musicBass() {
    const roots = [0, -3, 5, 7]
    const f = 98 * 2 ** (roots[chord % 4] / 12)
    tone({ f0: f, dur: 3.2, vol: 0.05, attack: 0.25, out: music, filter: 600, type: 'triangle' })
    tone({ f0: f * 1.5, dur: 3, vol: 0.025, attack: 0.4, out: music, filter: 800 })
  }

  let beat = 0
  /** Einmal pro Frame: Ambiente an Tageszeit/Wetter anpassen, Musik weiterspielen */
  function update(dt, { night = 0, rain = 0, wind = 1, paused = false, nearWater = 0 }) {
    if (!ctx || disposed || ctx.state !== 'running') return
    const t = ctx.currentTime
    loops.wind.g.gain.setTargetAtTime(0.05 + 0.05 * wind + rain * 0.04, t, 0.8)
    loops.wind.f.frequency.setTargetAtTime(350 + Math.sin(t * 0.13) * 140 + wind * 60, t, 0.5)
    loops.rain.g.gain.setTargetAtTime(rain * 0.11, t, 1.2)
    loops.rainLow.g.gain.setTargetAtTime(rain * 0.16 + nearWater * 0.015, t, 1.2)
    if (!paused) {
      birdTimer -= dt
      if (birdTimer <= 0) {
        birdTimer = 1.5 + Math.random() * 4
        if (night < 0.4 && rain < 0.4) chirp()
      }
      cricketTimer -= dt
      if (cricketTimer <= 0) {
        cricketTimer = 0.4 + Math.random() * 0.6
        if (night > 0.6 && rain < 0.3) cricket()
      }
    }
    // Musik: alle 0,55 s eine mögliche Note, alle 8 Schläge Akkordwechsel
    // Läuft die Hintergrundmusik der Spielhalle, schweigt die eigene Farm-Musik
    if (vol.music > 0.001 && !menuMusic.playing) {
      musicTimer -= dt
      if (musicTimer <= 0) {
        musicTimer = 0.55
        if (beat % 8 === 0) {
          chord++
          musicBass()
        }
        if (Math.random() < (night > 0.5 ? 0.35 : 0.55)) musicNote()
        beat++
      }
    }
  }

  function setVolumes(v) {
    Object.assign(vol, v)
    applyVolumes()
  }

  function dispose() {
    disposed = true
    if (ctx) {
      for (const l of Object.values(loops)) l.src.stop()
      ctx.close().catch(() => {})
    }
    ctx = null
  }

  return { resume, play, update, setVolumes, dispose }
}
