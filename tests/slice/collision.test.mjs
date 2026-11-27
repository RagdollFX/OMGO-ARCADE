import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makePiece, simulate, penetration, deformation } from './helpers.mjs'
import { embed } from '../../src/shared/softbody/softbody.js'
import { createCollider, pieceDistance } from '../../src/components/arcade/games/omgo-slice/collisions.js'
import { planWave, createRng, MIN_LAUNCH_GAP } from '../../src/components/arcade/games/omgo-slice/rules.js'

const finite = (...ps) => ps.every((p) => p.body.x.every(Number.isFinite))

for (const [a, b, speed] of [['orange', 'orange', 4], ['melon', 'apple', 6], ['peach', 'kiwi', 5]]) {
  test(`Frontalaufprall ${a}/${b}: kein Ineinandergleiten, beide prallen ab und verformen sich`, () => {
    const A = makePiece(a, [-1.2, 0, 0], { velocity: [speed, 0, 0] })
    const B = makePiece(b, [1.2, 0.1, 0], { velocity: [-speed, 0, 0] })
    let worst = 0
    let squash = 0
    let gapAt60 = 0
    // weiche Früchte prallen nur wenig elastisch ab (die Dehnungsgrenze erzeugt keinen Schwung mehr) – sie
    // trennen sich langsam, deshalb 90 Frames
    simulate([A, B], 90, {
      onFrame: (f) => {
        worst = Math.max(worst, penetration(A, B), penetration(B, A))
        squash = Math.max(squash, deformation(A.body), deformation(B.body))
        if (f === 59) gapAt60 = B.center[0] - A.center[0]
      },
    })
    assert.ok(worst < 0.04, `Durchdringung ${worst.toFixed(3)}`)
    assert.ok(squash > 0.05, `verformt sich beim Aufprall sichtbar (${squash.toFixed(3)})`)
    // sie kleben nicht aneinander: bewegen sich auseinander und sind am Ende getrennt
    assert.ok(B.center[0] - A.center[0] > gapAt60 + 0.05, 'bewegen sich auseinander')
    assert.ok(B.center[0] - A.center[0] > A.radius + B.radius, 'fliegen wieder auseinander')
    assert.ok(finite(A, B))
  })
}

test('Tief ineinander gestartete Stücke werden sauber getrennt', () => {
  const A = makePiece('orange', [-0.1, 0, 0])
  const B = makePiece('apple', [0.12, 0.05, 0])
  simulate([A, B], 40)
  assert.ok(penetration(A, B) < 0.01 && penetration(B, A) < 0.01, 'am Ende getrennt')
  assert.ok(finite(A, B))
})

test('Hälften einer geschnittenen Frucht gleiten nicht ineinander', () => {
  const whole = makePiece('orange', [0, 0, 0])
  const n = [0.8, 0.6, 0]
  const { front, back } = whole.body.splitCells(n, 0)
  const halves = [[front, 1], [back, -1]].map(([cells, sign]) => {
    const { body } = whole.body.extract(cells)
    const collider = createCollider('orange', [{ n, d: 0, sign }], whole.collider.samples)
    // jede Hälfte drückt gegen die andere (wie bei einer Kollision kurz nach dem Schnitt)
    for (let i = 0; i < body.count; i++) {
      body.v[i * 3] -= sign * n[0] * 2
      body.v[i * 3 + 1] -= sign * n[1] * 2
    }
    return { id: 'orange', body, collider, emb: embed(collider.samples, body.lattice), mass: 0.15, restCenter: [sign * 0.15 * n[0], sign * 0.15 * n[1], 0], radius: 0.42, center: [0, 0, 0], moving: 0 }
  })
  // Kollisionsform enthält nur die eigene Seite
  for (const [h, sign] of [[halves[0], 1], [halves[1], -1]]) {
    assert.ok(pieceDistance(h.collider, sign * 0.2 * n[0], sign * 0.2 * n[1], 0) < 0)
    assert.ok(pieceDistance(h.collider, -sign * 0.2 * n[0], -sign * 0.2 * n[1], 0) > 0)
  }
  let worst = 0
  simulate(halves, 45, { onFrame: () => { worst = Math.max(worst, penetration(halves[0], halves[1]), penetration(halves[1], halves[0])) } })
  assert.ok(worst < 0.03, `Durchdringung ${worst.toFixed(3)}`)
  assert.ok(finite(...halves))
})

test('Geschnittene Hälfte wabbelt sichtbar nach und beruhigt sich', () => {
  const p = makePiece('orange', [0, 0, 0])
  const { body } = p.body.extract(p.body.splitCells([1, 0, 0], 0).front)
  const h = body.lattice.h
  for (let i = 0; i < body.count; i++) {
    const near = Math.exp(-((body.lattice.rest[i * 3] / h) ** 2) * 1.5)
    body.v[i * 3] += 1.3 + 1.4 * near
    body.v[i * 3 + 1] += 0.7 + 2.2 * near
  }
  const series = []
  for (let f = 0; f < 420; f++) {
    body.step(1 / 60, 9.5)
    series.push(deformation(body))
  }
  const early = Math.max(...series.slice(0, 40))
  const late = Math.max(...series.slice(390))
  // Schwingung: Verformung geht mehrmals hoch und runter
  let turns = 0
  for (let i = 2; i < 90; i++) if ((series[i] - series[i - 1]) * (series[i - 1] - series[i - 2]) < 0) turns++
  // weich wie Wackelpudding: mindestens 20 % der Größe (Radius ≈ 0.42)
  assert.ok(early > 0.08, `Ausschlag ${early.toFixed(3)} (mind. 20 % der Größe)`)
  assert.ok(turns >= 4, `wabbelt hin und her (${turns} Umkehrpunkte)`)
  assert.ok(late < 0.03, `beruhigt sich nach 7 s (${late.toFixed(3)})`)
})

test('Wellen: Startpunkte einer Salve halten Abstand', () => {
  const bounds = { halfW: 7.4, halfH: 3.79, g: 9.5 }
  const rng = createRng(3)
  let close = 0
  let total = 0
  for (let w = 0; w < 80; w++) {
    const { launches } = planWave(w, bounds, rng)
    for (let i = 0; i < launches.length; i++)
      for (let j = i + 1; j < launches.length; j++) {
        total++
        if (Math.abs(launches[i].x - launches[j].x) < MIN_LAUNCH_GAP * 0.99) close++
      }
  }
  // seltene Ausnahmen fängt die Engine beim Starten ab (Ausweichen)
  assert.ok(close / total < 0.03, `${close} von ${total} Paaren zu nah`)
})

test('Kollisionsmasse: Hochfliegendes setzt sich gegen Fallendes und Stücke durch', async () => {
  const { collisionMass } = await import('../../src/components/arcade/games/omgo-slice/collisions.js')
  const v = 0.3
  assert.ok(collisionMass(v, true, true) > collisionMass(v, true, false) * 5)
  assert.ok(collisionMass(v, true, false) > collisionMass(v, false, false))
  // eine kleine hochfliegende Frucht ist schwerer als eine fallende ganze Melone
  assert.ok(collisionMass(0.25, true, true) > collisionMass(1.77, true, false))
})

for (const [label, dropper, whole] of [['fallendes Melonenstück', 'melon', false], ['fallende ganze Melone', 'melon', true], ['fallender Apfel', 'apple', true]]) {
  test(`${label} drückt eine hochfliegende Orange nicht nach unten`, async () => {
    const { velocityY } = await import('./helpers.mjs')
    // Referenz: Orange fliegt allein
    const free = makePiece('orange', [0, -2, 0], { velocity: [0, 9, 0], whole: true })
    simulate([free], 40, { gravity: 9.5 })
    // Mit Zusammenstoß: von oben fällt etwas genau auf sie
    const rising = makePiece('orange', [0, -2, 0], { velocity: [0, 9, 0], whole: true })
    const falling = makePiece(dropper, [0.15, 1.2, 0], { velocity: [0, -6, 0], whole })
    let contact = false
    simulate([rising, falling], 40, {
      gravity: 9.5,
      onFrame: () => { if (penetration(falling, rising) > 0 || Math.hypot(rising.center[0] - falling.center[0], rising.center[1] - falling.center[1]) < rising.radius + falling.radius) contact = true },
    })
    assert.ok(contact, 'die beiden treffen sich tatsächlich')
    const lost = free.center[1] - rising.center[1]
    assert.ok(lost < 0.25, `Orange liegt ${lost.toFixed(2)} tiefer als ohne Zusammenstoß`)
    assert.ok(Math.abs(velocityY(rising.body) - velocityY(free.body)) < 1.2, 'senkrechte Geschwindigkeit fast unverändert')
    assert.ok(finite(rising, falling))
  })
}

// mittlere Geschwindigkeit eines Körpers (Betrag)
function speed(body) {
  const v = [0, 0, 0]
  for (let i = 0; i < body.count; i++) for (let a = 0; a < 3; a++) v[a] += body.v[i * 3 + a] / body.count
  return Math.hypot(...v)
}

for (const [a, b, whole] of [['orange', 'apple', true], ['melon', 'orange', false], ['kiwi', 'lemon', false]]) {
  test(`Tiefe Überlappung ${a}/${b} schießt die Stücke nicht weg`, () => {
    const A = makePiece(a, [-0.05, 0, 0], { whole })
    const B = makePiece(b, [0.1, 0.05, 0.02], { whole: false })
    let fastest = 0
    simulate([A, B], 40, { onFrame: () => (fastest = Math.max(fastest, speed(A.body), speed(B.body))) })
    assert.ok(penetration(A, B) < 0.02 && penetration(B, A) < 0.02, 'am Ende getrennt')
    assert.ok(fastest < 4.5, `höchste Geschwindigkeit ${fastest.toFixed(2)} m/s`)
    assert.ok(finite(A, B))
  })
}

test('Ganze Früchte bleiben beim Wurf formstabil, Stücke wabbeln stärker', async () => {
  const { FIRMNESS, WHOLE_FIRMNESS } = await import('../../src/components/arcade/games/omgo-slice/fruits.js')
  for (const id of Object.keys(FIRMNESS)) {
    const result = {}
    for (const [name, firmness] of [['whole', WHOLE_FIRMNESS[id]], ['piece', FIRMNESS[id]]]) {
      const P = makePiece(id, [0, 0, 0], { velocity: [0, 10, 0], firmness })
      // derselbe Stoß wie beim Wurf in der Engine (untere Hälfte schneller)
      const body = P.body
      for (let k = 0; k < body.count; k++) body.v[k * 3 + 1] -= ((body.x[k * 3 + 1] - body.center[1]) / body.restRadius) * 1.5
      let max = 0
      simulate([P], 45, { gravity: 9.5, onFrame: () => (max = Math.max(max, deformation(body))) })
      result[name] = max
    }
    assert.ok(result.whole < result.piece * 0.6, `${id}: ganz ${result.whole.toFixed(3)} vs. Stück ${result.piece.toFixed(3)}`)
  }
})
