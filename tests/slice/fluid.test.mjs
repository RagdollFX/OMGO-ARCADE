// Tests für die Saftspritzer (Position Based Fluids, fluid.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFluid, surfaceHit, HIT, createHitInfo } from '../../src/components/arcade/games/omgo-slice/fluid.js'

// Würfel aus Partikeln im Ruheabstand
function blob(f, n, cx = 0, cy = 0, cz = 0, v = [0, 0, 0]) {
  const s = f.spacing
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++) f.emit(cx + (i - n / 2) * s, cy + (j - n / 2) * s, cz + (k - n / 2) * s, ...v, 1, 0, 0, 100)
}

function extent(f) {
  const c = [0, 0, 0]
  for (let i = 0; i < f.count; i++) for (let a = 0; a < 3; a++) c[a] += f.x[i * 3 + a] / f.count
  let r = 0
  for (let i = 0; i < f.count; i++) r = Math.max(r, Math.hypot(f.x[i * 3] - c[0], f.x[i * 3 + 1] - c[1], f.x[i * 3 + 2] - c[2]))
  return r
}

const finite = (f) => f.x.subarray(0, f.count * 3).every(Number.isFinite)

// Tropfen = zusammenhängende Gruppen (Abstand < Kernradius)
function clusters(f) {
  const n = f.count
  const parent = Int32Array.from({ length: n }, (_, i) => i)
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(f.x[i * 3] - f.x[j * 3], f.x[i * 3 + 1] - f.x[j * 3 + 1], f.x[i * 3 + 2] - f.x[j * 3 + 2])
      if (d < f.h) parent[find(i)] = find(j)
    }
  return new Set(Array.from({ length: n }, (_, i) => find(i))).size
}

test('Ruhender Safttropfen bleibt kompakt: kein Zerplatzen, kein Zusammenfallen', () => {
  const f = createFluid({ gravity: 0 })
  blob(f, 6)
  const r0 = extent(f)
  for (let s = 0; s < 120; s++) f.step(1 / 60)
  const { density } = f.measure()
  assert.equal(f.count, 216)
  assert.ok(finite(f))
  assert.ok(extent(f) < r0 * 1.6, `Ausdehnung ${extent(f).toFixed(3)} (Start ${r0.toFixed(3)})`)
  assert.ok(density > 0.6 && density < 1.3, `Dichte ${density.toFixed(2)} × Ruhedichte`)
  assert.equal(clusters(f), 1, 'bleibt ein Tropfen')
})

test('Saftstrahl schnürt sich ein und zerfällt in mehrere Tropfen', () => {
  const f = createFluid({ gravity: 9.5 })
  // Faden entlang x, vorne schneller als hinten (wie beim Schnitt) – er wird gedehnt
  for (let i = 0; i < 60; i++) {
    const t = i / 59
    f.emit(i * f.spacing * 0.9, 0, (i % 3) * 0.005, 3 + t * 4, 3, 0, 1, 0, 0, 100)
  }
  let fastest = 0
  for (let s = 0; s < 30; s++) {
    f.step(1 / 60)
    for (let i = 0; i < f.count; i++) fastest = Math.max(fastest, Math.hypot(f.v[i * 3], f.v[i * 3 + 1], f.v[i * 3 + 2]))
  }
  const n = clusters(f)
  assert.ok(finite(f))
  assert.ok(n >= 3 && n <= 40, `${n} Tropfen`)
  assert.ok(fastest < 12, `schnellstes Partikel ${fastest.toFixed(1)} m/s (Start höchstens 7.6)`)
})

test('Einzelnes Partikel fliegt ballistisch', () => {
  const f = createFluid({ gravity: 9.5 })
  f.emit(0, 0, 0, 2, 5, 0, 1, 1, 1, 100)
  for (let s = 0; s < 30; s++) f.step(1 / 60)
  const t = 0.5
  assert.ok(Math.abs(f.x[0] - 2 * t) < 0.01)
  assert.ok(Math.abs(f.x[1] - (5 * t - 0.5 * 9.5 * t * t)) < 0.05)
})

test('Kollisionsrückruf entfernt Partikel (Fleck)', () => {
  const f = createFluid({ gravity: 0 })
  f.emit(0, 0, 0, 0, 0, -5, 1, 0, 0, 100)
  f.emit(1, 0, 0, 0, 0, 0, 1, 0, 0, 100)
  const hits = []
  for (let s = 0; s < 20; s++) f.step(1 / 60, (x, y, z, vx, vy, vz, size, color) => (z < -0.5 ? hits.push({ x, color: { ...color } }) > 0 : false))
  assert.equal(hits.length, 1)
  assert.equal(f.count, 1)
  assert.equal(hits[0].color.r, 1)
})

test('Schlimmster Fall: Spielbudget voll, alles dicht gepackt – bleibt im Rahmen', () => {
  // 7 kompakte Tropfen à 216 Partikel ≈ Spielmaximum (FLUID_MAX = 1600), jeder mit über 30 Nachbarn
  const f = createFluid({ max: 1600, gravity: 9.5 })
  for (let b = 0; b < 7; b++) blob(f, 6, (b % 4) * 0.8, Math.floor(b / 4) * 0.8, 0, [0, 4, 0])
  assert.ok(f.count >= 1500)
  for (let s = 0; s < 5; s++) f.step(1 / 60)
  const t0 = performance.now()
  for (let s = 0; s < 20; s++) f.step(1 / 60)
  const ms = (performance.now() - t0) / 20
  // läuft im Web Worker – großzügige Grenze (Testrechner ist parallel ausgelastet)
  assert.ok(ms < 25, `${ms.toFixed(1)} ms pro Frame bei ${f.count} Partikeln`)
  console.log(`PBF: ${ms.toFixed(2)} ms pro Frame bei ${f.count} Partikeln`)
})

test('Spritzer wie im Spiel (6 Früchte gleichzeitig): schnell genug pro Frame', () => {
  const f = createFluid({ max: 1600, gravity: 9.5 })
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let fruit = 0; fruit < 6; fruit++) {
    const ox = (fruit - 2.5) * 1.6
    for (let j = 0; j < 12; j++) {
      const dir = [(rnd() - 0.5) * 8, 1 + rnd() * 5, (rnd() - 0.7) * 5]
      const l = Math.hypot(...dir)
      const n = 8 + ((rnd() * 16) | 0)
      for (let k = 0; k < n; k++) {
        const t = k / n
        const back = k * f.spacing * 0.9
        f.emit(ox - (dir[0] / l) * back, -(dir[1] / l) * back, -(dir[2] / l) * back,
          dir[0] * (1 - 0.5 * t), dir[1] * (1 - 0.5 * t), dir[2] * (1 - 0.5 * t), 1, 0, 0, 100)
      }
    }
  }
  const n = f.count
  const t0 = performance.now()
  for (let s = 0; s < 40; s++) f.step(1 / 60)
  const ms = (performance.now() - t0) / 40
  console.log(`PBF Spiel: ${ms.toFixed(2)} ms pro Frame bei ${n} Partikeln`)
  assert.ok(n > 800)
  // läuft im Web Worker (fluid.worker.js) – der Hauptthread wartet nicht darauf
  assert.ok(ms < 10, `${ms.toFixed(1)} ms pro Frame`)
})

test('Trefferprüfung: Stoffbanner (auch ausgebeult), Theke, Ferne', () => {
  // Banner 2 × 1 (4 × 2 Felder), Mitte (0, 2), z = -1, Maßstab 1; ein Gitterpunkt ist nach hinten ausgebeult
  const segX = 4, segY = 2
  const pos = new Float32Array((segX + 1) * (segY + 1) * 3)
  pos[(1 * (segX + 1) + 2) * 3 + 2] = -0.3
  const env = { bannerZ: -1, wallZ: -2.4, counterTop: -3, cloth: { px: 0, py: 2, pz: -1, scale: 1, width: 2, height: 1, segX, segY, pos } }
  assert.equal(surfaceHit(env, 0.5, 2.2, -0.99, -3, 0.02), HIT.CLOTH)
  assert.equal(surfaceHit(env, 0, 2, -1.1, -3, 0.02), HIT.NONE, 'Beule: Stoff liegt dort weiter hinten')
  assert.equal(surfaceHit(env, 0, 2, -1.3, -3, 0.02), HIT.CLOTH)
  assert.equal(surfaceHit(env, 0.5, 2.2, -0.99, 3, 0.02), HIT.NONE, 'fliegt vom Stoff weg')
  assert.equal(surfaceHit(env, 3, 2, -0.99, -3, 0.02), HIT.NONE, 'neben dem Banner')
  assert.equal(surfaceHit(env, 0, -3.5, -2.39, -3, 0.02), HIT.COUNTER)
  assert.equal(surfaceHit(env, 0, 0, -2.5, -3, 0.02), HIT.NONE, 'über der Theke fliegt er weiter')
  assert.equal(surfaceHit(env, 0, 0, -9, -3, 0.02), HIT.GONE)
})

test('Trefferprüfung: Thekenplatte (Boden) und Palmen/Büsche mit Haftstelle', () => {
  // Mesh um (10, 0, 0) verschoben: Welt → Raum der Boxen = Verschiebung um −10 in x
  const inv = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -10, 0, 0, 1])
  const boxes = new Float32Array([0, 0, 0, 0.25, 0.25, 0.25]) // ein Würfel, Kante 0.5
  const env = {
    bannerZ: -1, wallZ: -2.4, counterTop: -3, ledgeFrontZ: -1.4, ledgeBackZ: -3.3, cloth: null,
    props: [{ inv, boxes, bound: [0, 0, 0, 0.5] }],
  }
  const info = createHitInfo()
  // Boden: von oben auf die Platte
  assert.equal(surfaceHit(env, 0, -2.99, -2, -1, 0.02, info), HIT.LEDGE)
  assert.deepEqual([info.nx, info.ny, info.nz], [0, 1, 0])
  assert.equal(surfaceHit(env, 0, -2.99, -0.5, -1, 0.02), HIT.NONE, 'vor der Platte fällt er weiter')
  // Würfel von rechts getroffen: Haftstelle auf der rechten Fläche, Normale +x
  assert.equal(surfaceHit(env, 10.26, 0.1, 0.05, 0, 0.02, info), HIT.PROP)
  assert.equal(info.group, 0)
  assert.deepEqual([info.nx, info.ny, info.nz], [1, 0, 0])
  assert.ok(Math.abs(info.lx - 0.25) < 1e-6 && Math.abs(info.ly - 0.1) < 1e-6)
  // von oben
  assert.equal(surfaceHit(env, 10.05, 0.27, 0, -1, 0.03, info), HIT.PROP)
  assert.deepEqual([info.nx, info.ny, info.nz], [0, 1, 0])
  assert.equal(surfaceHit(env, 11, 0, 0, 0, 0.02), HIT.NONE, 'daneben')
})
