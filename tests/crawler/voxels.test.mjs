// Tests für Voxel-Anatomie, Schnitte, Löcher und das Zusammenführen abgetrennter Teile (OMGO CRAWLER)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCharacterModels } from '../../src/components/arcade/games/omgo-crawler/models/characters.js'
import { carveSlit, carveSphere, countVoxels, crop, depthField, mergeModels, split } from '../../src/components/arcade/games/omgo-crawler/voxels.js'

const colorAt = (m, x, y, z) => m.palette[m.get(x, y, z)]?.hex

test('Gliedmaßen haben Haut außen und Knochen mit Mark in der Achse', () => {
  const { armUL: arm } = buildCharacterModels('ghoul')
  const cx = Math.floor(arm.sx / 2)
  const cz = Math.floor(arm.sz / 2)
  const y = Math.floor(arm.sy / 2)
  const depth = depthField(arm)
  const inner = colorAt(arm, cx, y, cz)
  assert.ok(['#ebe3cc', '#cdbf9e', '#8a1f2e'].includes(inner), `Achse: ${inner}`)
  // Oberfläche ist keine Knochenfarbe
  let surface = 0
  for (let i = 0; i < arm.data.length; i++) if (arm.data[i] && depth[i] === 1 && ['#ebe3cc', '#8a1f2e'].includes(arm.palette[arm.data[i]].hex)) surface++
  assert.equal(surface, 0)
})

test('Schnitt teilt die Voxel vollständig; der Gelenk-Teil bleibt, der Querschnitt zeigt Gewebe', () => {
  const { legUL: leg } = buildCharacterModels('brute')
  const total = countVoxels(leg)
  const p = [leg.sx / 2, leg.sy / 2, leg.sz / 2]
  const { near, far } = split(leg, p, [0, 1, 0], leg.origin)
  assert.equal(countVoxels(near) + countVoxels(far), total)
  // Gelenk liegt oben (origin y = sy): near enthält die obere Hälfte
  let nearTop = 0
  for (let x = 0; x < leg.sx; x++) for (let z = 0; z < leg.sz; z++) if (near.get(x, leg.sy - 2, z)) nearTop++
  assert.ok(nearTop > 0)
  // Schnittfläche des abgetrennten Teils: innere Farben (Muskel/Fett/Knochen/Blut) sichtbar
  const y = Math.floor(p[1]) - 1
  const hexes = new Set()
  for (let x = 0; x < far.sx; x++) for (let z = 0; z < far.sz; z++) if (far.get(x, y, z)) hexes.add(colorAt(far, x, y, z))
  assert.ok([...hexes].some((h) => ['#8f1820', '#a62a30', '#7b121a', '#b43a3c', '#ebe3cc', '#8a1f2e'].includes(h)), [...hexes].join(','))
})

test('Schüsse und Axthiebe entfernen Voxel', () => {
  const { chest } = buildCharacterModels('ghoul')
  const before = countVoxels(chest)
  assert.ok(carveSphere(chest, chest.sx / 2, 10, chest.sz - 2, 1.6) > 0)
  assert.ok(carveSlit(chest, [chest.sx / 2, 12, chest.sz - 3], [0.7, 0.7, 0], 5) > 0)
  assert.ok(countVoxels(chest) < before)
})

test('Zusammenführen: Unterarm wird am Ellbogen an den Oberarm gesetzt', () => {
  const m = buildCharacterModels('ghoul')
  const upper = m.armUL
  const lower = m.armLL
  // Unterarm-Ursprung (Ellbogen) liegt 14 Voxel unter dem Schultergelenk
  const matrix = new THREE.Matrix4().makeTranslation(upper.origin[0] - lower.origin[0], upper.origin[1] - 14 - lower.origin[1], upper.origin[2] - lower.origin[2])
  const merged = mergeModels([{ model: upper, matrix: new THREE.Matrix4() }, { model: lower, matrix }])
  const n = countVoxels(merged)
  assert.ok(n >= countVoxels(upper) && n <= countVoxels(upper) + countVoxels(lower))
  assert.ok(merged.sy > upper.sy, 'länger als der Oberarm allein')
  // Ursprung bleibt das Schultergelenk
  assert.ok(merged.get(Math.floor(merged.origin[0]), Math.floor(merged.origin[1]) - 2, Math.floor(merged.origin[2])))
  const c = crop(merged)
  assert.equal(countVoxels(c), n)
})
