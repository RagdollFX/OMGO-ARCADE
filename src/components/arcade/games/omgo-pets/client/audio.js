// Niedliche Laute für OMGO PETS – komplett per WebAudio synthetisiert (keine Audiodateien, kein Download).
// Klang je Tierart über species.sound ({ pitch, voice }). Der AudioContext entsteht erst beim ersten Laut
// (nach einer Benutzeraktion), und es wird nichts abgespielt, solange der Ton ausgeschaltet ist.
let ctx = null
let master = null

function ensure() {
  if (ctx) return ctx
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext
  if (!AC) return null
  ctx = new AC()
  master = ctx.createGain()
  master.gain.value = 0.5
  master.connect(ctx.destination)
  return ctx
}

const VOICES = { squeak: 'sine', mew: 'triangle', chirp: 'square', yip: 'sawtooth' }

function tone({ f0, f1 = f0, dur = 0.15, type = 'sine', vol = 0.2, delay = 0, vibrato = 0, filter = 2400 }) {
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = filter
  o.type = type
  o.frequency.setValueAtTime(f0, t)
  o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur)
  if (vibrato) {
    const lfo = ctx.createOscillator()
    const lg = ctx.createGain()
    lfo.frequency.value = 18
    lg.gain.value = vibrato
    lfo.connect(lg).connect(o.frequency)
    lfo.start(t)
    lfo.stop(t + dur)
  }
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(lp).connect(g).connect(master)
  o.start(t)
  o.stop(t + dur + 0.02)
}

function noise({ dur = 0.06, vol = 0.12, delay = 0, freq = 1800 }) {
  const t = ctx.currentTime + delay
  const len = Math.floor(ctx.sampleRate * dur)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
  const src = ctx.createBufferSource()
  src.buffer = buf
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = freq
  const g = ctx.createGain()
  g.gain.value = vol
  src.connect(bp).connect(g).connect(master)
  src.start(t)
}

/**
 * Laut abspielen.
 * @param kind   happy | purr | munch | pounce | yawn | beg | greet | jump | pop | buy | tick | reveal | coin
 * @param sound  species.sound ({ pitch, voice })
 * @param volume 0…1
 */
export function playSound(kind, sound = {}, volume = 0.6, extra = 0) {
  if (volume <= 0 || !ensure()) return
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  master.gain.value = volume * 0.6
  const p = sound.pitch ?? 1
  const type = VOICES[sound.voice] ?? 'sine'
  const filt = type === 'sine' ? 4000 : 1800
  switch (kind) {
    case 'happy':
      tone({ f0: 700 * p, f1: 1100 * p, dur: 0.12, type, filter: filt })
      tone({ f0: 900 * p, f1: 1400 * p, dur: 0.14, type, delay: 0.11, filter: filt })
      break
    case 'purr':
      for (let i = 0; i < 4; i++) tone({ f0: 120 * p, f1: 105 * p, dur: 0.16, type: 'triangle', vol: 0.08, delay: i * 0.17, filter: 500 })
      break
    case 'munch':
      noise({ dur: 0.05, vol: 0.09, freq: 1400 + Math.random() * 600 })
      break
    case 'pounce':
      tone({ f0: 500 * p, f1: 1300 * p, dur: 0.09, type, vol: 0.15, filter: filt })
      break
    case 'jump':
      tone({ f0: 300 * p, f1: 900 * p, dur: 0.18, type: 'sine', vol: 0.15 })
      break
    case 'yawn':
      tone({ f0: 620 * p, f1: 260 * p, dur: 0.7, type, vol: 0.1, vibrato: 6, filter: 1200 })
      break
    case 'beg':
      tone({ f0: 800 * p, f1: 650 * p, dur: 0.3, type, vol: 0.12, vibrato: 12, filter: filt })
      break
    case 'greet':
      ;[0, 1, 2].forEach((i) => tone({ f0: (650 + i * 180) * p, f1: (900 + i * 200) * p, dur: 0.1, type, delay: i * 0.09, filter: filt }))
      break
    case 'caught':
      tone({ f0: 1000 * p, f1: 1600 * p, dur: 0.1, type })
      tone({ f0: 1300 * p, f1: 2000 * p, dur: 0.1, type, delay: 0.08 })
      break
    case 'pop':
      tone({ f0: 900, f1: 500, dur: 0.06, type: 'sine', vol: 0.12 })
      break
    case 'buy':
      tone({ f0: 520, f1: 780, dur: 0.1, type: 'triangle', vol: 0.15 })
      tone({ f0: 780, f1: 1040, dur: 0.14, type: 'triangle', vol: 0.15, delay: 0.09 })
      break
    case 'tick':
      tone({ f0: 1800, f1: 1500, dur: 0.025, type: 'square', vol: 0.05, filter: 3000 })
      break
    case 'reveal': {
      const notes = [523, 659, 784, 1047, 1319].slice(0, 2 + extra)
      notes.forEach((f, i) => tone({ f0: f, f1: f * 1.01, dur: 0.22, type: 'triangle', vol: 0.15, delay: i * 0.09 }))
      break
    }
    case 'coin':
      tone({ f0: 988, f1: 988, dur: 0.07, type: 'square', vol: 0.08, filter: 3000 })
      tone({ f0: 1319, f1: 1319, dur: 0.16, type: 'square', vol: 0.08, delay: 0.07, filter: 3000 })
      break
    default:
      break
  }
}

export function disposeAudio() {
  ctx?.close?.()
  ctx = null
  master = null
}
