// OMGO CRAWLER: alle Geräusche werden mit WebAudio erzeugt (keine Audiodateien).
export function createAudio() {
  let ctx = null
  let master = null
  let noise = null

  function ensure() {
    if (ctx) return ctx.state === 'suspended' ? (ctx.resume(), ctx) : ctx
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = 0.45
    master.connect(ctx.destination)
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    return ctx
  }

  function burst({ duration = 0.2, volume = 0.5, type = 'lowpass', freq = 1200, endFreq = freq, q = 0.7, delay = 0, pan = 0 }) {
    if (!ensure()) return
    const t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true
    src.playbackRate.value = 0.8 + Math.random() * 0.4
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.setValueAtTime(freq, t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t + duration)
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(volume, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration)
    let out = gain
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = Math.max(-1, Math.min(1, pan))
      gain.connect(p)
      out = p
    }
    src.connect(filter).connect(gain)
    out.connect(master)
    src.start(t, Math.random() * 0.5, duration + 0.05)
  }

  function tone({ freq = 200, endFreq = freq, duration = 0.2, volume = 0.3, type = 'sine', delay = 0 }) {
    if (!ensure()) return
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(volume, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration)
    osc.connect(gain).connect(master)
    osc.start(t)
    osc.stop(t + duration + 0.05)
  }

  return {
    unlock: () => ensure(),
    shotgun() {
      burst({ duration: 0.35, volume: 0.9, freq: 2600, endFreq: 300 })
      tone({ freq: 120, endFreq: 40, duration: 0.25, volume: 0.6, type: 'triangle' })
      burst({ duration: 0.12, volume: 0.25, type: 'highpass', freq: 3000, delay: 0.42 })
      burst({ duration: 0.1, volume: 0.25, type: 'highpass', freq: 2200, delay: 0.55 })
    },
    nail() {
      burst({ duration: 0.06, volume: 0.35, type: 'bandpass', freq: 2500, q: 2 })
      tone({ freq: 900, endFreq: 300, duration: 0.05, volume: 0.12, type: 'square' })
    },
    swing() {
      burst({ duration: 0.22, volume: 0.35, type: 'bandpass', freq: 500, endFreq: 1800, q: 1.4 })
    },
    chop() {
      tone({ freq: 140, endFreq: 50, duration: 0.18, volume: 0.6, type: 'triangle' })
      burst({ duration: 0.25, volume: 0.6, freq: 900, endFreq: 150 })
    },
    /** Luftzug eines Nahkampfschlags – schwere Waffen tiefer und länger */
    whoosh(weight = 1, power = false) {
      const w = Math.min(2.5, weight) * (power ? 1.3 : 1)
      burst({ duration: 0.18 + w * 0.08, volume: 0.3 + w * 0.12, type: 'bandpass', freq: 1300 / (0.6 + w * 0.5), endFreq: 300 / (0.6 + w * 0.4), q: 1.2 })
      burst({ duration: 0.12, volume: 0.15, type: 'highpass', freq: 2600, delay: 0.03 })
    },
    /** Ausholen mit Anspannung (aufgeladener Schlag): ansteigendes Brummen */
    charge(k = 1) {
      tone({ freq: 70 + k * 40, endFreq: 110 + k * 90, duration: 0.25, volume: 0.08 + k * 0.08, type: 'sawtooth' })
    },
    /** Einschlag mit Wucht: kind cut | blunt | pierce, weight ~0.7…2.3 */
    impact(kind = 'cut', weight = 1, kill = false) {
      const w = Math.min(2.5, weight)
      // dumpfer Körperschlag (für alle)
      tone({ freq: 95 / (0.7 + w * 0.3), endFreq: 32, duration: 0.18 + w * 0.08, volume: 0.55 + w * 0.15, type: 'sine' })
      burst({ duration: 0.12 + w * 0.05, volume: 0.5, freq: 600, endFreq: 90, q: 2 })
      if (kind === 'cut') {
        burst({ duration: 0.09, volume: 0.45, type: 'highpass', freq: 3200 }) // Klinge
        burst({ duration: 0.28, volume: 0.5, type: 'bandpass', freq: 900, endFreq: 260, q: 5, delay: 0.02 }) // nasses Reißen
      } else if (kind === 'blunt') {
        // Knochen knacken: kurze, harte Klicks
        for (let i = 0; i < 3 + Math.round(w); i++) burst({ duration: 0.03, volume: 0.45, type: 'bandpass', freq: 1800 + Math.random() * 1400, q: 7, delay: 0.01 + i * 0.022 })
        tone({ freq: 55, endFreq: 28, duration: 0.3, volume: 0.5, type: 'triangle' })
      } else {
        burst({ duration: 0.2, volume: 0.5, type: 'bandpass', freq: 500, endFreq: 1400, q: 6 }) // Stich, Schmatzen
      }
      if (kill) burst({ duration: 0.45, volume: 0.4, freq: 700, endFreq: 120, q: 3, delay: 0.05 })
    },
    splat(volume = 0.5) {
      burst({ duration: 0.18 + Math.random() * 0.15, volume, freq: 700 + Math.random() * 500, endFreq: 120, q: 3 })
    },
    sever() {
      burst({ duration: 0.3, volume: 0.6, type: 'bandpass', freq: 400, endFreq: 120, q: 4 })
      tone({ freq: 90, endFreq: 40, duration: 0.2, volume: 0.4, type: 'sawtooth' })
      burst({ duration: 0.4, volume: 0.35, freq: 1200, endFreq: 200, delay: 0.05 })
    },
    explode() {
      burst({ duration: 0.6, volume: 0.9, freq: 900, endFreq: 60, q: 2 })
      tone({ freq: 80, endFreq: 25, duration: 0.5, volume: 0.7, type: 'triangle' })
      for (let i = 0; i < 4; i++) burst({ duration: 0.15, volume: 0.35, freq: 600 + i * 200, endFreq: 100, q: 4, delay: 0.1 + i * 0.07 })
    },
    wall() {
      burst({ duration: 0.05, volume: 0.15, type: 'highpass', freq: 1800 })
    },
    growl(pan = 0, pitch = 1) {
      if (!ensure()) return
      const t = ctx.currentTime
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(70 * pitch, t)
      osc.frequency.linearRampToValueAtTime(48 * pitch, t + 0.6)
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 22
      const lfoGain = ctx.createGain()
      lfoGain.gain.value = 18
      lfo.connect(lfoGain).connect(osc.frequency)
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 600
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.08)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65)
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null
      osc.connect(filter).connect(gain)
      if (p) {
        p.pan.value = Math.max(-1, Math.min(1, pan))
        gain.connect(p).connect(master)
      } else gain.connect(master)
      osc.start(t)
      lfo.start(t)
      osc.stop(t + 0.7)
      lfo.stop(t + 0.7)
    },
    spit() {
      burst({ duration: 0.25, volume: 0.35, type: 'bandpass', freq: 300, endFreq: 900, q: 6 })
    },
    /** Treffer am Spieler: dumpfer Körpertreffer, je mehr Schaden, desto tiefer und lauter */
    hurt(dmg = 10) {
      const k = Math.min(1.6, 0.6 + dmg / 25)
      tone({ freq: 95, endFreq: 38, duration: 0.32, volume: 0.55 * k, type: 'sine' })
      burst({ duration: 0.12, volume: 0.5 * k, freq: 420, endFreq: 90 })
      tone({ freq: 180, endFreq: 70, duration: 0.22, volume: 0.3, type: 'square' })
      burst({ duration: 0.18, volume: 0.25, type: 'bandpass', freq: 1500, endFreq: 500, q: 1.5, delay: 0.02 })
    },
    pickup() {
      tone({ freq: 520, endFreq: 880, duration: 0.12, volume: 0.2, type: 'square' })
      tone({ freq: 880, endFreq: 1320, duration: 0.1, volume: 0.15, type: 'square', delay: 0.08 })
    },
    glob() {
      tone({ freq: 300, endFreq: 600, duration: 0.1, volume: 0.18, type: 'sine' })
      burst({ duration: 0.08, volume: 0.15, freq: 900, endFreq: 300, q: 4 })
    },
    empty() {
      tone({ freq: 1400, endFreq: 1200, duration: 0.03, volume: 0.15, type: 'square' })
    },
    dash() {
      burst({ duration: 0.25, volume: 0.3, type: 'bandpass', freq: 300, endFreq: 1400, q: 1 })
    },
    portal() {
      tone({ freq: 60, endFreq: 240, duration: 1.2, volume: 0.4, type: 'sawtooth' })
      burst({ duration: 1.2, volume: 0.4, freq: 200, endFreq: 3000, q: 1 })
    },
    open() {
      tone({ freq: 110, endFreq: 55, duration: 0.9, volume: 0.35, type: 'sawtooth' })
      tone({ freq: 165, endFreq: 82, duration: 0.9, volume: 0.25, type: 'sawtooth' })
    },
    death() {
      tone({ freq: 200, endFreq: 30, duration: 1.4, volume: 0.5, type: 'sawtooth' })
      burst({ duration: 0.8, volume: 0.5, freq: 600, endFreq: 60 })
    },
    // ---------- Itemsystem ----------
    /** Item aufgehoben: düsterer Akkord, der aufsteigt */
    item(quality = 1) {
      const base = 110 + quality * 18
      for (const [i, m] of [1, 1.2, 1.5, 2].entries()) tone({ freq: base * m, endFreq: base * m * 1.01, duration: 0.9 - i * 0.1, volume: 0.13, type: 'sawtooth', delay: i * 0.07 })
      tone({ freq: base * 4, endFreq: base * 4, duration: 0.6, volume: 0.06, type: 'sine', delay: 0.3 })
      burst({ duration: 0.9, volume: 0.18, type: 'bandpass', freq: 400, endFreq: 2400, q: 1.2 })
    },
    /** Zahn: hohles Klackern */
    tooth() {
      burst({ duration: 0.04, volume: 0.3, type: 'bandpass', freq: 3200, q: 8 })
      burst({ duration: 0.04, volume: 0.22, type: 'bandpass', freq: 2600, q: 8, delay: 0.06 })
    },
    key() {
      tone({ freq: 1500, endFreq: 1500, duration: 0.08, volume: 0.1, type: 'triangle' })
      tone({ freq: 2000, endFreq: 2000, duration: 0.12, volume: 0.08, type: 'triangle', delay: 0.07 })
    },
    /** Gitter/Tor rasselt */
    gate(open = true) {
      for (let i = 0; i < 6; i++) burst({ duration: 0.05, volume: 0.25, type: 'bandpass', freq: 1200 + Math.random() * 900, q: 9, delay: i * 0.05 })
      tone({ freq: open ? 90 : 140, endFreq: open ? 150 : 60, duration: 0.5, volume: 0.25, type: 'sawtooth' })
    },
    /** Mauer bricht */
    crumble() {
      burst({ duration: 0.9, volume: 0.8, freq: 500, endFreq: 50, q: 1 })
      for (let i = 0; i < 7; i++) burst({ duration: 0.08, volume: 0.3, type: 'bandpass', freq: 500 + Math.random() * 800, q: 5, delay: 0.05 + i * 0.08 })
      tone({ freq: 60, endFreq: 30, duration: 0.7, volume: 0.6, type: 'triangle' })
    },
    zap() {
      burst({ duration: 0.18, volume: 0.45, type: 'highpass', freq: 2500 })
      tone({ freq: 1800, endFreq: 200, duration: 0.15, volume: 0.15, type: 'square' })
    },
    drink() {
      for (let i = 0; i < 3; i++) tone({ freq: 260 + i * 30, endFreq: 180, duration: 0.09, volume: 0.15, type: 'sine', delay: i * 0.12 })
    },
    buy() {
      tone({ freq: 700, endFreq: 700, duration: 0.07, volume: 0.12, type: 'square' })
      tone({ freq: 1050, endFreq: 1050, duration: 0.12, volume: 0.12, type: 'square', delay: 0.07 })
    },
    deny() {
      tone({ freq: 160, endFreq: 130, duration: 0.18, volume: 0.2, type: 'square' })
    },
    /** aktives Item ausgelöst */
    active() {
      tone({ freq: 90, endFreq: 380, duration: 0.35, volume: 0.3, type: 'sawtooth' })
      burst({ duration: 0.4, volume: 0.3, type: 'bandpass', freq: 300, endFreq: 1800, q: 2 })
    },
    /** Ladung des aktiven Items voll */
    charged() {
      tone({ freq: 660, endFreq: 660, duration: 0.08, volume: 0.1, type: 'triangle' })
      tone({ freq: 990, endFreq: 990, duration: 0.14, volume: 0.1, type: 'triangle', delay: 0.08 })
    },
    /** Wandlung: tiefes Grollen und ein Schrei */
    transform() {
      tone({ freq: 45, endFreq: 30, duration: 1.6, volume: 0.6, type: 'sawtooth' })
      tone({ freq: 220, endFreq: 660, duration: 1.2, volume: 0.15, type: 'sawtooth', delay: 0.2 })
      burst({ duration: 1.5, volume: 0.35, freq: 300, endFreq: 3000, q: 1 })
    },
    // ---------- Kampfsystem ----------
    /** Parade: helles Klirren mit Nachklang */
    parry() {
      tone({ freq: 2400, endFreq: 2200, duration: 0.5, volume: 0.22, type: 'triangle' })
      tone({ freq: 3600, endFreq: 3300, duration: 0.35, volume: 0.12, type: 'sine' })
      burst({ duration: 0.08, volume: 0.6, type: 'highpass', freq: 3500 })
      tone({ freq: 160, endFreq: 80, duration: 0.2, volume: 0.35, type: 'triangle' })
    },
    /** Block: dumpfer, metallischer Schlag */
    /** Schlag prallt auf die Deckung: metallischer Klang + dumpfer Stoß in den Armen (weight ≈ 0,5…1,8) */
    block(weight = 1) {
      burst({ duration: 0.1, volume: 0.5, type: 'bandpass', freq: 1400, q: 3 })
      tone({ freq: 220, endFreq: 120, duration: 0.18, volume: 0.35, type: 'square' })
      tone({ freq: 80, endFreq: 40, duration: 0.2 + 0.08 * weight, volume: 0.3 * weight, type: 'sine' })
      tone({ freq: 1900, endFreq: 1750, duration: 0.25, volume: 0.06 * weight, type: 'triangle', delay: 0.01 })
    },
    /** Deckung gebrochen */
    guardBreak() {
      burst({ duration: 0.35, volume: 0.7, type: 'bandpass', freq: 900, endFreq: 200, q: 2 })
      tone({ freq: 300, endFreq: 60, duration: 0.5, volume: 0.4, type: 'sawtooth' })
    },
    /** Warnung vor unblockbarem Angriff: tiefer, schneidender Ton */
    warn() {
      tone({ freq: 70, endFreq: 70, duration: 0.45, volume: 0.35, type: 'sawtooth' })
      tone({ freq: 1400, endFreq: 1900, duration: 0.3, volume: 0.12, type: 'square' })
    },
    /** Haltung des Gegners gebrochen */
    postureBreak() {
      tone({ freq: 500, endFreq: 1000, duration: 0.3, volume: 0.25, type: 'triangle' })
      tone({ freq: 750, endFreq: 1500, duration: 0.3, volume: 0.18, type: 'triangle', delay: 0.06 })
      burst({ duration: 0.3, volume: 0.35, type: 'highpass', freq: 2000 })
    },
    /** Todesstoß */
    deathblow() {
      tone({ freq: 90, endFreq: 30, duration: 0.7, volume: 0.7, type: 'sawtooth' })
      burst({ duration: 0.6, volume: 0.6, freq: 1200, endFreq: 80, q: 2 })
    },
    /** Wutschrei (Schlächter Phase 2) */
    roar() {
      tone({ freq: 55, endFreq: 38, duration: 1.4, volume: 0.6, type: 'sawtooth' })
      tone({ freq: 110, endFreq: 70, duration: 1.3, volume: 0.35, type: 'sawtooth' })
      burst({ duration: 1.4, volume: 0.45, type: 'bandpass', freq: 400, endFreq: 200, q: 1 })
    },
    /** Bell (Kreischglocke) */
    bell() {
      for (const m of [1, 2.76, 5.4]) tone({ freq: 420 * m, endFreq: 410 * m, duration: 1.4 / m, volume: 0.2 / m, type: 'sine' })
      burst({ duration: 0.6, volume: 0.3, type: 'highpass', freq: 3000 })
    },
    dispose() {
      ctx?.close().catch(() => {})
      ctx = null
    },
  }
}
