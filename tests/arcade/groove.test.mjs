// Tests für die Tanz-Analyse der Arcade-Musik (core/grooveAnalyzer.js): Tempo, Taktschlag, Energie, Stil.
// Die Spektren werden direkt erzeugt (wie getByteFrequencyData: 512 Werte, 0…255).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGrooveAnalyzer, GROOVE_RATE } from '../../src/components/arcade/core/grooveAnalyzer.js'

const SR = 44100
const HZ = SR / 1024 // Hz pro Wert

/** Spektrum eines Schlagzeug-Patterns: Kick auf jedem Schlag, Hi-Hat auf Achteln, Snare auf 2 und 4. */
function drums(bpm, t, { level = 1 } = {}) {
  const bins = new Uint8Array(512)
  const beat = (t * bpm) / 60
  const sinceBeat = ((beat % 1) * 60) / bpm
  const sinceEighth = (((beat * 2) % 1) * 30) / bpm
  const snare = Math.floor(beat) % 2 === 1 ? Math.exp(-sinceBeat * 14) : 0
  const kick = Math.exp(-sinceBeat * 9)
  const hat = Math.exp(-sinceEighth * 40)
  for (let i = 1; i < 512; i++) {
    const f = i * HZ
    let v = 110 + 20 * Math.sin(i * 0.37) // Grundrauschen der Instrumente
    if (f < 160) v += 110 * kick
    if (f > 160 && f < 5000) v += 70 * snare
    if (f > 5000) v += 80 * hat
    bins[i] = Math.max(0, Math.min(255, v * level))
  }
  return bins
}

/** Ruhiger Klangteppich ohne Schlagzeug. */
function pad(t) {
  const bins = new Uint8Array(512)
  for (let i = 1; i < 512; i++) {
    const v = 90 + 25 * Math.sin(t * 0.5 + i * 0.05) - i * 0.12
    bins[i] = Math.max(0, Math.min(255, v))
  }
  return bins
}

function run(analyzer, gen, seconds) {
  for (let k = 0; k < seconds * GROOVE_RATE; k++) {
    // kleines Timer-Zittern wie im Browser
    const t = k / GROOVE_RATE + (((k * 7919) % 13) - 6) * 0.0004
    analyzer.push(gen(t), SR, t)
  }
  return analyzer.read(seconds)
}

for (const bpm of [90, 124, 140]) {
  test(`Tempo ${bpm} BPM wird erkannt und der Takt sitzt`, () => {
    const g = createGrooveAnalyzer()
    const r = run(g, (t) => drums(bpm, t), 20)
    assert.ok(r.ready, 'Analyse bereit')
    assert.ok(Math.abs(r.bpm - bpm) < 2, `erkannt: ${r.bpm.toFixed(1)} BPM`)
    // Phase: Schläge liegen bei t = k * 60 / bpm (Toleranz 80 ms)
    const truth = (20 * bpm) / 60
    const d = r.beat - truth
    const err = Math.abs(d - Math.round(d)) * (60 / bpm)
    assert.ok(err < 0.08, `Phasenfehler ${Math.round(err * 1000)} ms`)
    assert.notEqual(r.style, 'sway', 'Schlagzeug-Musik wird nicht nur geschunkelt')
    // (das künstliche Schlagzeug ist dünner als echte Songs – die liegen bei 0,8…1)
    assert.ok(r.energy > 0.3, `Energie ${r.energy.toFixed(2)}`)
  })
}

test('Ruhige Musik ohne Schlagzeug: sanftes Wiegen mit wenig Energie', () => {
  const g = createGrooveAnalyzer()
  const r = run(g, pad, 20)
  assert.equal(r.style, 'sway')
  assert.ok(r.energy < 0.3, `Energie ${r.energy.toFixed(2)}`)
})

test('Schnelle, laute Musik hat mehr Energie als dieselbe leise und langsame', () => {
  const fast = run(createGrooveAnalyzer(), (t) => drums(140, t), 20)
  const slow = run(createGrooveAnalyzer(), (t) => drums(80, t, { level: 0.75 }), 20)
  assert.ok(fast.energy > slow.energy + 0.1, `schnell ${fast.energy.toFixed(2)} / langsam ${slow.energy.toFixed(2)}`)
})

test('Drop: nach einer ruhigen Passage setzt das Schlagzeug wieder ein', () => {
  const g = createGrooveAnalyzer()
  const gen = (t) => (t < 14 || t > 22 ? drums(128, t) : pad(t))
  const r = run(g, gen, 30)
  assert.ok(r.drops >= 1, `Drops: ${r.drops}`)
})

test('Lücke in den Messungen (Tab im Hintergrund) setzt die Analyse zurück', () => {
  const g = createGrooveAnalyzer()
  run(g, (t) => drums(120, t), 10)
  g.push(drums(120, 12), SR, 12) // 2 s später
  assert.equal(g.read(12).ready, false)
})
