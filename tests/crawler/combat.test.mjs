// Tests für das Kampfsystem von OMGO CRAWLER (Fenster, Muster, Haltung, Ausdauer)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ATTACKS, attackPose, buildAttack, COMBAT, interrupts, isParryable, isUnblockable, nextAttack, PATTERNS, postureDamage, postureFor, regenStamina, resolveHit, swingCost,
} from '../../src/components/arcade/games/omgo-crawler/combat.js'
import { ENEMIES } from '../../src/components/arcade/games/omgo-crawler/config.js'

const claw = buildAttack('ghoul', 'claw')
const hit = claw.hits[0]
const base = { now: 10, dodgeT: -1, blocking: false, blockStart: -99, lastBlockRelease: null, stamina: 100, facingCos: 1, twoHanded: false }

test('jeder Gegnertyp hat Muster und lesbare Ausholzeiten', () => {
  for (const type of Object.keys(ENEMIES)) {
    assert.ok(ATTACKS[type] && PATTERNS[type], type)
    for (const id of [...PATTERNS[type].seq, ...(PATTERNS[type].seq2 ?? []), ...PATTERNS[type].special]) assert.ok(ATTACKS[type][id], `${type}.${id}`)
    for (const a of Object.values(ATTACKS[type])) {
      if (!a.hits.length) continue
      assert.ok(a.hits[0].t >= 0.45, `${type}.${a.id}: erstes Ausholen ${a.hits[0].t} s ist zu kurz`)
      assert.ok(a.end > a.hits[a.hits.length - 1].t + 0.4, `${type}.${a.id}: Erholung zu kurz zum Bestrafen`)
      for (let i = 1; i < a.hits.length; i++) assert.ok(a.hits[i].t > a.hits[i - 1].t, 'Treffer in Reihenfolge')
    }
  }
  // unblockbare Angriffe holen besonders lang aus
  for (const a of Object.values(ATTACKS).flatMap((l) => Object.values(l))) if (!a.block) assert.ok(a.hits[0].t >= 0.9, a.id)
})

test('Ausweichen: unverwundbar nur im Fenster', () => {
  const at = (t) => resolveHit({ ...base, dodgeT: t }, claw, hit).result
  assert.equal(at(0.02), 'hit')
  assert.equal(at(0.06), 'dodge')
  assert.equal(at(0.32), 'dodge')
  assert.equal(at(0.36), 'hit')
  assert.equal(resolveHit({ ...base, dodgeT: 0.1 }, claw, hit).close, true)
})

test('Parade: 0,20 s vor dem Treffer, bei Spam nur 0,12 s', () => {
  const p = (pressedBefore, release = null) => resolveHit({ ...base, blocking: true, blockStart: base.now - pressedBefore, lastBlockRelease: release }, claw, hit).result
  assert.equal(p(0.05), 'parry')
  assert.equal(p(0.19), 'parry')
  assert.equal(p(0.25), 'block')
  // Spam: kurz vorher losgelassen
  assert.equal(p(0.1, base.now - 0.1 - 0.2), 'parry')
  assert.equal(p(0.15, base.now - 0.15 - 0.2), 'block')
  // ohne Spam ist 0,15 s eine Parade
  assert.equal(p(0.15, base.now - 0.15 - 1), 'parry')
})

test('Blocken: Schaden und Ausdauer, Blockbruch, nur nach vorn, unblockbar', () => {
  const blk = { ...base, blocking: true, blockStart: base.now - 1 }
  const r = resolveHit(blk, claw, hit)
  assert.equal(r.result, 'block')
  assert.equal(r.dmg, Math.round(10 * (1 - COMBAT.block.absorb)))
  assert.equal(r.stamina, 100 - 10 * COMBAT.block.cost)
  assert.equal(resolveHit({ ...blk, stamina: 5 }, claw, hit).result, 'guardbreak')
  assert.equal(resolveHit({ ...blk, facingCos: 0 }, claw, hit).result, 'hit', 'von hinten nicht geblockt')
  const stomp = buildAttack('brute', 'stomp')
  assert.ok(isUnblockable(stomp, stomp.hits[0]))
  assert.equal(resolveHit({ ...blk, blockStart: base.now - 0.05 }, stomp, stomp.hits[0]).result, 'hit')
  assert.equal(resolveHit({ ...base, dodgeT: 0.2 }, stomp, stomp.hits[0]).result, 'dodge')
  const spit = buildAttack('spitter', 'spit')
  assert.ok(!isParryable(spit, spit.hits[0]))
  assert.equal(resolveHit({ ...blk, blockStart: base.now - 0.05 }, spit, spit.hits[0]).result, 'block')
  // letzter Hieb der 5er-Kombo ist unblockbar
  const c5 = buildAttack('butcher', 'combo5')
  assert.ok(isUnblockable(c5, c5.hits[4]) && !isUnblockable(c5, c5.hits[0]))
})

test('Elite: ein Hieb mehr bei Kombos, schneller; Phase 2 schneller', () => {
  const d = buildAttack('ghoul', 'double')
  const e = buildAttack('ghoul', 'double', { elite: true })
  assert.equal(e.hits.length, d.hits.length + 1)
  assert.ok(e.hits[0].t < d.hits[0].t)
  assert.equal(buildAttack('ghoul', 'claw', { elite: true }).hits.length, 1)
  assert.ok(buildAttack('butcher', 'split', { phase2: true }).hits[0].t < buildAttack('butcher', 'split').hits[0].t)
})

test('Muster: feste Reihenfolge, Sonderangriffe nach Abstand mit Abklingzeit', () => {
  const s = { idx: 0 }
  assert.deepEqual([nextAttack('ghoul', s, 1.5, 0), nextAttack('ghoul', s, 1.5, 1), nextAttack('ghoul', s, 1.5, 2), nextAttack('ghoul', s, 1.5, 3)], ['claw', 'claw', 'double', 'claw'])
  assert.equal(nextAttack('ghoul', s, 2.5, 4), null, 'zu weit: weiter annähern')
  assert.equal(nextAttack('ghoul', s, 4, 5), 'leap')
  assert.equal(nextAttack('ghoul', s, 4, 6), null, 'Sprung hat Abklingzeit')
  assert.equal(nextAttack('ghoul', s, 4, 9.5), 'leap')
  // Brutalo: Stampfer nur nah, Ansturm aus der Ferne
  const b = { idx: 2 }
  assert.equal(nextAttack('brute', b, 2.0, 0), 'stomp')
  assert.equal(nextAttack('brute', { idx: 0 }, 7, 0), 'charge')
  // Schlächter: Haken-Wurf nur aus der Ferne, sonst übersprungen
  const sb = { idx: 2 }
  assert.equal(nextAttack('butcher', sb, 2.5, 0), 'stomp')
  assert.equal(nextAttack('butcher', { idx: 2 }, 6, 0), 'hook')
  assert.equal(nextAttack('butcher', { idx: 0, phase2: true }, 2, 0), 'combo5')
})

test('Pose: Ausholen steigt bis zum Treffer, unblockbar leuchtet', () => {
  const o = buildAttack('brute', 'overhead')
  assert.equal(attackPose(o, 0).wind, 0)
  assert.ok(attackPose(o, 0.6).wind > 0.5)
  assert.equal(attackPose(o, 0.95).strike, 1)
  assert.ok(attackPose(o, 2.1).strike < 0.1)
  assert.equal(attackPose(buildAttack('brute', 'stomp'), 0.5).danger, true)
  assert.equal(attackPose(o, 0.5).danger, false)
})

test('Parade gilt auch nach frühem Loslassen (im Fenster), Block nicht', () => {
  const latched = (pressedBefore) => resolveHit({ ...base, latched: true, blockStart: base.now - pressedBefore }, claw, hit).result
  assert.equal(latched(0.15), 'parry', 'angetippt und losgelassen, Treffer noch im Fenster')
  assert.equal(latched(0.3), 'hit', 'Fenster vorbei: losgelassen schützt nicht')
  const spit = buildAttack('spitter', 'spit')
  assert.equal(resolveHit({ ...base, latched: true, blockStart: base.now - 0.1 }, spit, spit.hits[0]).result, 'hit', 'nicht parierbar: losgelassen kein Block')
})

test('Blocken ist keine Falle: volle Ausdauer hält eine Brutalo-Kombo, Boss-Kombos brechen die Deckung', () => {
  const cost = (type, id) => buildAttack(type, id).hits.reduce((s, h) => s + h.dmg * COMBAT.enemyDamage * COMBAT.block.cost, 0)
  assert.ok(cost('brute', 'sweep') < COMBAT.stamina.max, 'Schwungkombo blockbar')
  assert.ok(cost('brute', 'overhead') < COMBAT.stamina.max * 0.7)
  assert.ok(cost('butcher', 'cleaver3') > COMBAT.stamina.max, 'Beil-Kombo bricht die Deckung')
})

test('Gegner rücken beim Ausholen nach, Gegenwehr gegen Spam', () => {
  for (const [type, list] of Object.entries(ATTACKS)) {
    for (const a of Object.values(list)) {
      const melee = a.hits.length && !a.lunge && a.hits.every((h) => !h.projectile && h.range < 5)
      if (melee) assert.ok(a.steps?.length, `${type}.${a.id} rückt nicht nach`)
    }
    assert.ok(ATTACKS[type][PATTERNS[type].counter]?.counter, `${type}: Gegenwehr fehlt`)
  }
  const b = buildAttack('brute', 'sweep')
  assert.equal(b.steps.length, 2)
  assert.ok(b.steps[0].to <= b.hits[0].t, 'Schritt endet vor dem Treffer')
  assert.equal(buildAttack('brute', 'sweep', { elite: true }).steps.length, 3, 'Elite-Zusatzhieb rückt auch nach')
})

test('Haltung: leichte Schläge brechen sie nicht im Vorbeigehen, Paraden schon', () => {
  const axeHit = 58 * 0.5
  assert.ok(postureDamage(axeHit, 1) * 2 < postureFor('ghoul').max, 'zwei Axthiebe brechen keinen Ghul')
  assert.ok(postureDamage(118 * 0.5, 2.3) * 4 < postureFor('butcher').max, 'vier Hammerschläge brechen keinen Schlächter')
  assert.ok(Math.ceil(1 / COMBAT.parry.posture) <= 3, 'drei Paraden brechen jede Haltung')
  assert.equal(interrupts('late', { winding: true, windK: 0.3 }), true)
  assert.equal(interrupts('late', { winding: true, windK: 0.7 }), false, 'spätes Ausholen nicht unterbrechbar')
})

test('Erholung skalierbar, Bestrafungsfenster bleibt', () => {
  const old = COMBAT.recovery
  COMBAT.recovery = 0.5
  for (const list of Object.values(ATTACKS)) for (const a of Object.values(list)) {
    if (!a.hits.length) continue
    const b = buildAttack(a.type, a.id)
    assert.ok(b.end - Math.max(...b.hits.map((h) => h.until ?? h.t)) >= 0.4, `${a.type}.${a.id}`)
  }
  COMBAT.recovery = old
})

test('Ausdauer, Haltung, Hyper-Armor', () => {
  assert.equal(regenStamina(50, 0.3, 1), 50, 'Pause nach Verbrauch')
  assert.equal(regenStamina(50, 1, 0.5), 50 + COMBAT.stamina.regen * 0.5)
  assert.equal(regenStamina(50, 1, 0.5, { blocking: true }), 50, 'beim Blocken keine Regeneration')
  assert.equal(regenStamina(95, 1, 1), COMBAT.stamina.max)
  assert.ok(swingCost(2.3) > swingCost(1) && swingCost(1) > swingCost(0.7))
  assert.ok(swingCost(1, true) > swingCost(1))
  assert.equal(postureFor('brute', true).max, 140 * 1.6)
  assert.equal(interrupts('none'), true)
  assert.equal(interrupts('windup', { winding: true }), false)
  assert.equal(interrupts('windup', { winding: false }), true)
  assert.equal(interrupts('always'), false)
})
