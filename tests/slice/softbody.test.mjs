import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Softbody, buildLattice, embed, interpolate, extractRotation, quatToMat,
} from '../../src/shared/softbody/softbody.js'
import { fruitModel, insideFruit, FIRMNESS, FRUITS } from '../../src/components/arcade/games/omgo-slice/fruits.js'
import { voxelMesh } from '../../src/components/arcade/games/omgo-slice/voxels.js'

function makeBody(id) {
  const model = fruitModel(id)
  const mesh = voxelMesh(model, model.base)
  const lattice = buildLattice(mesh.position, insideFruit(id))
  return { model, mesh, lattice, body: new Softbody(lattice, FIRMNESS[id]) }
}

// größte Abweichung der Partikel von der starr bewegten Ruheform
function shapeError(body) {
  body.updateFrame(6)
  let max = 0
  const p = [0, 0, 0]
  for (let i = 0; i < body.count; i++) {
    body.toWorld([body.lattice.rest[i * 3], body.lattice.rest[i * 3 + 1], body.lattice.rest[i * 3 + 2]], p)
    max = Math.max(max, Math.hypot(p[0] - body.x[i * 3], p[1] - body.x[i * 3 + 1], p[2] - body.x[i * 3 + 2]))
  }
  return max
}

const quat = (axis, angle) => {
  const l = Math.hypot(...axis)
  const s = Math.sin(angle / 2) / l
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]
}

test('Drehanteil einer verformten Matrix wird gefunden', () => {
  const q = quat([1, 2, -0.5], 1.1)
  const m = quatToMat(q, new Float64Array(9))
  // A = R · S mit symmetrischer, positiver Streckung S
  const S = [1.3, 0.1, 0, 0.1, 0.8, 0.05, 0, 0.05, 1.1]
  const A = new Float64Array(9)
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++)
      for (let k = 0; k < 3; k++) A[c * 3 + r] += m[k * 3 + r] * S[c * 3 + k]
  const found = extractRotation(A, [0, 0, 0, 1], 40)
  const dot = Math.abs(found[0] * q[0] + found[1] * q[1] + found[2] * q[2] + found[3] * q[3])
  assert.ok(dot > 0.9999, `Quaternion-Übereinstimmung ${dot}`)
})

for (const id of Object.keys(FRUITS)) {
  test(`${id}: Gitter bettet jede Ecke exakt ein`, () => {
    const { mesh, lattice } = makeBody(id)
    const emb = embed(mesh.position, lattice)
    const p = [0, 0, 0]
    let max = 0
    for (let v = 0; v < mesh.position.length / 3; v++) {
      interpolate(lattice.rest, emb, v, p)
      max = Math.max(max, Math.hypot(p[0] - mesh.position[v * 3], p[1] - mesh.position[v * 3 + 1], p[2] - mesh.position[v * 3 + 2]))
      // lokale Koordinaten liegen im Würfel (keine Fortsetzung nötig)
      for (let a = 0; a < 3; a++) {
        const u = emb.local[v * 3 + a]
        assert.ok(u > -1e-4 && u < 1 + 1e-4, `Ecke ${v} liegt außerhalb ihres Würfels (${u})`)
      }
    }
    assert.ok(max < 1e-5, `Abweichung ${max}`)
    assert.ok(lattice.cellKeys.length >= 20 && lattice.cellKeys.length < 400, `${lattice.cellKeys.length} Würfel`)
  })
}

test('Ruhende Frucht bleibt formstabil und driftet nicht', () => {
  const { body } = makeBody('melon')
  const q = quat([0.3, 1, 0.2], 0.8)
  body.place([1, 2, 0], q)
  for (let f = 0; f < 120; f++) body.step(1 / 60, 0)
  assert.ok(shapeError(body) < 1e-3, `Formfehler ${shapeError(body)}`)
  assert.ok(Math.hypot(body.center[0] - 1, body.center[1] - 2, body.center[2]) < 1e-3)
  const dot = Math.abs(body.q[0] * q[0] + body.q[1] * q[1] + body.q[2] * q[2] + body.q[3] * q[3])
  assert.ok(dot > 0.9999)
})

test('Freier Fall folgt der Schwerkraft', () => {
  const { body } = makeBody('orange')
  body.place([0, 0, 0], [0, 0, 0, 1], [1, 5, 0])
  const g = 9.5
  for (let f = 0; f < 60; f++) body.step(1 / 60, g)
  // PBD mit Teilschritten: sehr nah an der analytischen Lösung
  assert.ok(Math.abs(body.center[0] - 1) < 0.02)
  assert.ok(Math.abs(body.center[1] - (5 - g / 2)) < 0.05, `y = ${body.center[1]}`)
})

test('Drehimpuls bleibt erhalten, nur Verformung wird gedämpft', () => {
  const { body } = makeBody('apple')
  body.place([0, 0, 0], [0, 0, 0, 1], [0, 0, 0], [0, 0, 4])
  const L0 = body.momentum().L[2]
  for (let f = 0; f < 120; f++) body.step(1 / 60, 0)
  const L1 = body.momentum().L[2]
  // ein weicher Körper dehnt sich beim Drehen etwas (Fliehkraft) – Drehimpuls bleibt, Form bleibt nah dran
  assert.ok(Math.abs(L1 / L0 - 1) < 0.02, `Drehimpuls ${(L1 / L0).toFixed(3)}`)
  // weich: dehnt sich beim Drehen sichtbar, aber bleibt eine Frucht
  assert.ok(shapeError(body) < 0.14, `Formfehler ${shapeError(body)}`)
})

test('Eingedrückte Frucht federt zurück in ihre Form', () => {
  const { body } = makeBody('peach')
  body.place([0, 0, 0], [0, 0, 0, 1])
  // eine Seite eindrücken und anstoßen
  for (let i = 0; i < body.count; i++) {
    if (body.x[i * 3] > 0.15) {
      body.x[i * 3] -= 0.12
      body.v[i * 3 + 1] += 2
    }
  }
  const before = shapeError(body)
  assert.ok(before > 0.05)
  let peak = 0
  for (let f = 0; f < 600; f++) {
    body.step(1 / 60, 0)
    if (f < 30) peak = Math.max(peak, shapeError(body))
  }
  const after = shapeError(body)
  // weiche Früchte kriechen langsam zurück; nach 10 s höchstens 5 % der Größe Restverformung
  assert.ok(after < body.restRadius * 0.05, `bleibt verformt: ${after}`)
  assert.ok(peak > 0.005, 'bewegt sich sichtbar (wackelt) bevor es sich beruhigt')
})

test('Teilen: Würfel auf der Ebene gehören zu beiden Hälften, Zustand wird übernommen', () => {
  const { body } = makeBody('melon')
  body.place([0, 1, 0], quat([0, 0, 1], 0.4), [2, 3, 0])
  for (let f = 0; f < 10; f++) body.step(1 / 60, 9.5)
  const { front, back } = body.splitCells([1, 0, 0], -0.05)
  const all = body.lattice.cellKeys.length
  const both = front.filter((c) => back.includes(c))
  assert.equal(new Set([...front, ...back]).size, all, 'jeder Würfel gehört zu einer Hälfte')
  assert.ok(both.length > 0, 'Würfel auf der Ebene sind doppelt')
  const a = body.extract(front)
  for (let i = 0; i < a.body.count; i++) {
    const o = a.map[i] * 3
    assert.equal(a.body.x[i * 3], body.x[o])
    assert.equal(a.body.v[i * 3 + 1], body.v[o + 1])
  }
  // Hälfte simuliert stabil weiter
  for (let f = 0; f < 60; f++) a.body.step(1 / 60, 9.5)
  assert.ok(shapeError(a.body) < 0.02)
  assert.ok(a.body.x.every(Number.isFinite))
})

test('Schnitt-Service: Hälften sind exakt in die geteilten Gitter eingebettet', async () => {
  const { createCutHandler, describeMask } = await import('../../src/components/arcade/games/omgo-slice/cutService.js')
  const { model, lattice, body } = makeBody('orange')
  const handle = createCutHandler()
  handle({ type: 'model', fruit: 'orange', model })
  const n = [0.6, 0.8, 0]
  const d = -0.03
  const split = body.splitCells(n, d, model.size * 0.9)
  const front = body.extract(split.front)
  const back = body.extract(split.back)
  const out = handle({
    type: 'cut', reqId: 1, fruit: 'orange', mask: model.base, n, d,
    front: { lattice: front.body.latticeInfo() },
    back: { lattice: back.body.latticeInfo() },
  })
  assert.ok(out.ok)
  assert.equal(out.pieces.length, 2)
  assert.ok(out.points.length > 10)
  for (const piece of out.pieces) {
    const sub = piece.side === 'front' ? front.body : back.body
    const p = [0, 0, 0]
    let max = 0
    for (let v = 0; v < piece.mesh.position.length / 3; v++) {
      interpolate(sub.lattice.rest, piece.embed, v, p)
      max = Math.max(max, Math.hypot(p[0] - piece.mesh.position[v * 3], p[1] - piece.mesh.position[v * 3 + 1], p[2] - piece.mesh.position[v * 3 + 2]))
    }
    // treppige Schnittkante liegt dank Rand vollständig im Gitter der Hälfte
    assert.ok(max < 1e-5, `${piece.side}: Einbettung weicht um ${max} ab`)
    assert.ok(piece.radius > 0.1 && piece.volume > 0)
  }
  // Stück lässt sich erneut teilen
  const again = handle({
    type: 'cut', reqId: 2, fruit: 'orange', mask: out.pieces[0].mask, n: [0, 0, 1], d: 0,
    front: { lattice: front.body.latticeInfo() },
    back: { lattice: front.body.latticeInfo() },
  })
  assert.ok(again.ok)
  // Ebene neben der Frucht → kein Schnitt
  assert.equal(handle({ type: 'cut', reqId: 3, fruit: 'orange', mask: model.base, n: [1, 0, 0], d: 5, front: { lattice }, back: { lattice } }).ok, false)
  assert.ok(describeMask(model, model.base, lattice).radius > 0.3)
})
