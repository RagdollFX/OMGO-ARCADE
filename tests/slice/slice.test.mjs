import { test } from 'node:test'
import assert from 'node:assert/strict'
import { voxelMesh, splitMask, maskStats, KIND } from '../../src/components/arcade/games/omgo-slice/voxels.js'
import { fruitModel, FRUITS } from '../../src/components/arcade/games/omgo-slice/fruits.js'
import {
  planWave, createRng, launchFor, comboBonus, difficulty, SCORE,
} from '../../src/components/arcade/games/omgo-slice/rules.js'

// Jede Kante eines geschlossenen Netzes kommt gleich oft in beiden Richtungen vor
function openEdges(mesh) {
  const P = mesh.position
  const key = (o) => `${P[o].toFixed(5)},${P[o + 1].toFixed(5)},${P[o + 2].toFixed(5)}`
  const edges = new Map()
  for (let o = 0; o < P.length; o += 9) {
    const k = [key(o), key(o + 3), key(o + 6)]
    for (let i = 0; i < 3; i++) {
      const a = k[i]
      const b = k[(i + 1) % 3]
      edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1)
    }
  }
  let open = 0
  for (const [e, n] of edges) {
    const [a, b] = e.split('|')
    if ((edges.get(`${b}|${a}`) ?? 0) !== n) open++
  }
  return open
}

// Volumen über Tetraeder zum Ursprung (Netz muss geschlossen und richtig orientiert sein)
function volume(mesh) {
  const P = mesh.position
  let v = 0
  for (let o = 0; o < P.length; o += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = P.subarray(o, o + 9)
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
  }
  return v
}

const count = (mask) => mask.reduce((s, v) => s + v, 0)

for (const id of Object.keys(FRUITS)) {
  test(`${id}: Voxelfrucht ist geschlossen, gefüllt und so groß wie die Form`, () => {
    const model = fruitModel(id)
    const mesh = voxelMesh(model, model.base)
    assert.equal(openEdges(mesh), 0)
    const stats = maskStats(model, model.base)
    // Netzvolumen = Voxel × Voxelvolumen (gefüllter Körper, Normalen nach außen)
    assert.ok(Math.abs(volume(mesh) - stats.volume) / stats.volume < 1e-4, `${volume(mesh)} vs ${stats.volume}`)
    const [a, b, c] = FRUITS[id].radii
    const ellipsoid = (4 / 3) * Math.PI * a * b * c
    assert.ok(stats.volume > ellipsoid * 0.75 && stats.volume < ellipsoid * 1.3, 'Volumen passt zur Fruchtform')
    // ≈ 8–11 Voxel über die längste Achse (grob wie im Werbebanner)
    const across = (2 * Math.max(a, b, c)) / model.size
    assert.ok(across >= 8 && across <= 11.5, `${across.toFixed(1)} Voxel quer`)
    // Schale außen, darunter weitere Lagen
    // (Schale, Rand, Fruchtfleisch – bei groben Voxeln und kleinen Früchten genau drei Lagen)
    assert.ok(Math.max(...model.depth.filter((d, i) => model.base[i] && d !== 255)) >= 2)
    // nur Schalenflächen, keine Schnittflächen
    assert.ok(mesh.inner.every((t) => t !== 1))
  })
}

test('Apfel hat Stiel und Blatt aus Voxeln', () => {
  const model = fruitModel('apple')
  assert.ok(model.kind.some((k) => k === KIND.STEM))
  assert.ok(model.kind.some((k) => k === KIND.LEAF))
})

test('Schnitt teilt Voxel exakt auf, Hälften sind geschlossen und zeigen Fruchtfleisch', () => {
  const model = fruitModel('melon')
  const n = [0.6, 0.8, 0]
  const split = splitMask(model, model.base, n, -0.05)
  assert.ok(split)
  assert.equal(count(split.front) + count(split.back), count(model.base))
  assert.ok(split.points.length > 20, 'Voxel an der Schnittfläche für den Saft')
  for (const [mask, sign] of [[split.front, 1], [split.back, -1]]) {
    const mesh = voxelMesh(model, mask)
    assert.equal(openEdges(mesh), 0)
    assert.ok(mesh.inner.some((t) => t === 1), 'Schnittfläche vorhanden')
    const c = maskStats(model, mask).center
    assert.ok(sign * (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] - 0.05) > 0, 'Schwerpunkt auf der richtigen Seite')
  }
  // Schnittflächen zeigen die Tiefe: äußerste Lage (Schale) und tiefe Lagen (Fruchtfleisch)
  const mesh = voxelMesh(model, split.front)
  const cutDepths = new Set()
  for (let v = 0; v < mesh.inner.length; v++) if (mesh.inner[v] === 1) cutDepths.add(mesh.depth[v])
  assert.ok(cutDepths.has(0) && cutDepths.has(1) && [...cutDepths].some((d) => d >= 3))
})

test('Stücke lassen sich weiter teilen; Ebene neben der Frucht teilt nichts', () => {
  const model = fruitModel('orange')
  const a = splitMask(model, model.base, [1, 0, 0], 0.02)
  const b = splitMask(model, a.back, [0, 1, 0], 0)
  assert.ok(b)
  assert.equal(count(b.front) + count(b.back), count(a.back))
  assert.equal(openEdges(voxelMesh(model, b.front)), 0)
  assert.equal(splitMask(model, model.base, [1, 0, 0], 5), null)
  assert.equal(splitMask(model, model.base, [1, 0, 0], -5), null)
})

test('Wurf erreicht genau die gewünschte Gipfelhöhe', () => {
  const g = 9.5
  const { vx, vy, tPeak } = launchFor(-2, -5, 1, 2, g)
  const peak = -5 + vy * tPeak - 0.5 * g * tPeak * tPeak
  assert.ok(Math.abs(peak - 2) < 1e-9)
  assert.ok(Math.abs(-2 + vx * tPeak - 1) < 1e-9)
})

test('Wellen: Würfe bleiben im Bild, Bomben erst ab Welle 3, Schwierigkeit steigt', () => {
  const bounds = { halfW: 6, halfH: 3.8, g: 9.5 }
  const rng = createRng(42)
  let bombsEarly = 0
  let bombsLate = 0
  let countEarly = 0
  let countLate = 0
  for (let wave = 0; wave < 60; wave++) {
    const { launches, pause } = planWave(wave, bounds, rng)
    assert.ok(launches.length >= 1)
    assert.ok(pause > 0)
    assert.ok(launches.some((l) => l.kind === 'fruit'), 'nie nur Bomben')
    for (const l of launches) {
      const tPeak = l.vy / bounds.g
      const peak = l.y + l.vy * tPeak - 0.5 * bounds.g * tPeak * tPeak
      assert.ok(peak < bounds.halfH, 'Gipfel bleibt im Bild')
      assert.ok(peak > -bounds.halfH * 0.2, 'Gipfel ist sichtbar hoch genug')
      assert.ok(Math.abs(l.x + l.vx * tPeak) < bounds.halfW, 'Gipfel liegt im Bild')
      if (wave < 2) assert.equal(l.kind, 'fruit')
    }
    const bombs = launches.filter((l) => l.kind === 'bomb').length
    if (wave < 10) {
      bombsEarly += bombs
      countEarly += launches.length
    } else if (wave >= 50) {
      bombsLate += bombs
      countLate += launches.length
    }
  }
  assert.ok(countLate / 10 > countEarly / 10, 'mehr Früchte später')
  assert.ok(bombsLate >= bombsEarly)
  assert.ok(difficulty(0) === 0 && difficulty(100) > 0.99)
})

test('Kombo-Bonus erst ab drei Früchten', () => {
  assert.equal(comboBonus(1), 0)
  assert.equal(comboBonus(2), 0)
  assert.equal(comboBonus(3), 3 * SCORE.comboPerFruit)
  assert.equal(comboBonus(5), 5 * SCORE.comboPerFruit)
})
