// Tests für das Kampfsystem von OMGO CRAWLER (Fenster, Muster, Haltung, Ausdauer)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  advanceAttack, AI, apexAt, ATTACKS, attackPose, buildAttack, chooseAttack, COMBAT, createInputBuffer, enemyGuards, GUARD, GUARD_RULES, guardCost, guardMax, interrupts, isParryable, isUnblockable, PATTERNS, planDelay, postureDamage, postureFor, regenGuard, regenStamina, resolveHit, scoreAttack, swingCost,
} from '../../src/components/arcade/games/omgo-crawler/combat.js'
import { ENEMIES } from '../../src/components/arcade/games/omgo-crawler/config.js'

const claw = buildAttack('ghoul', 'claw')
const hit = claw.hits[0]
const base = { now: 10, dodgeT: -1, blocking: false, blockStart: -99, lastBlockRelease: null, stamina: 100, facingCos: 1, twoHanded: false }

test('jeder Gegnertyp hat Muster und lesbare Ausholzeiten', () => {
  for (const type of Object.keys(ENEMIES)) {
    assert.ok(ATTACKS[type] && PATTERNS[type], type)
    for (const id of Object.keys(AI[type])) assert.ok(ATTACKS[type][id], `${type}.${id}`)
    for (const a of Object.values(ATTACKS[type])) if (!a.counter && a.id !== 'roar') assert.ok(AI[type][a.id], `${type}.${a.id}: fehlt in der Angriffswahl`)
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

test('Angriffswahl: Abstand, Abklingzeit, Wiederholung, Phase', () => {
  const sit = (dist, more = {}) => ({ dist, angle: 0, now: 0, ...more })
  // nah: nur Nahkampfangriffe, zu weit: weiter annähern
  for (let i = 0; i < 20; i++) assert.ok(['claw', 'double', 'rend'].includes(chooseAttack('ghoul', {}, sit(1.5), i / 20)))
  assert.equal(chooseAttack('ghoul', {}, sit(2.5), 0.5), null, 'zu weit: weiter annähern')
  // Sprungbiss aus der Ferne, dann Abklingzeit
  const s = {}
  assert.equal(chooseAttack('ghoul', s, sit(4, { now: 5 }), 0.5), 'leap')
  assert.equal(chooseAttack('ghoul', s, sit(4, { now: 6 }), 0.5), null, 'Sprung hat Abklingzeit')
  assert.equal(chooseAttack('ghoul', s, sit(4, { now: 9.5 }), 0.5), 'leap')
  // Wiederholung wird bestraft: zweimal derselbe Angriff ist selten, dreimal fast nie
  const r = scoreAttack('ghoul', 'claw', sit(1.5), {}).score
  assert.ok(scoreAttack('ghoul', 'claw', sit(1.5), { last: 'claw' }).score < r * 0.5)
  assert.ok(scoreAttack('ghoul', 'claw', sit(1.5), { last: 'claw', last2: 'claw' }).score < r * 0.15)
  // Brutalo: Ansturm aus der Ferne, Stampfer nicht aus 5 m
  assert.equal(chooseAttack('brute', {}, sit(7), 0.5), 'charge')
  assert.equal(scoreAttack('brute', 'stomp', sit(5)).score, 0)
  // Schlächter: Haken-Wurf nur aus der Ferne, 5er-Kombo erst in Phase 2
  assert.equal(chooseAttack('butcher', {}, sit(6), 0.5), 'hook')
  assert.equal(scoreAttack('butcher', 'combo5', sit(2)).score, 0)
  assert.ok(scoreAttack('butcher', 'combo5', sit(2, { phase2: true })).score > 0)
  // Verteilung: über viele Würfe kommen alle passenden Angriffe vor
  const seen = new Set()
  const st = {}
  for (let i = 0; i < 200; i++) seen.add(chooseAttack('brute', st, sit(2, { now: i * 10 }), (i * 0.37) % 1))
  assert.deepEqual([...seen].sort(), ['overhead', 'stomp', 'sweep'])
})

test('Angriffswahl: Strafangriffe, Deckungsbrecher, Rundumschläge', () => {
  const base = { dist: 2, angle: 0, now: 0 }
  const s = (id, more) => scoreAttack('brute', id, { ...base, ...more }).score
  assert.ok(s('overhead', { vulnerable: true }) > s('overhead') * 2, 'wehrlos: Strafangriff bevorzugt')
  assert.ok(s('stomp', { guardFor: 2 }) > s('stomp') * 3, 'Dauerblock: Deckungsbrecher')
  assert.equal(s('stomp', { guardFor: 0.5 }), s('stomp'), 'kurzer Block zählt nicht')
  assert.ok(s('sweep', { angle: 1.6 }) > s('sweep') * 1.5, 'seitlich: Rundumschlag')
  // Wer dauerblockt (oder zweimal in Folge blockt), bekommt beim Ghul fast immer Doppelhieb oder Reißhieb
  for (const more of [{ guardFor: 3 }, { blocked: 2 }]) {
    let brk = 0
    for (let i = 0; i < 100; i++) if (['double', 'rend'].includes(chooseAttack('ghoul', {}, { dist: 1.2, angle: 0, now: 0, ...more }, i / 100))) brk++
    assert.ok(brk > 80, `Deckungsbrecher gegen Dauerblock: ${brk} %`)
  }
  // jeder Nahkampf-Gegnertyp hat einen unblockbaren Angriff
  for (const type of ['ghoul', 'spitter', 'brute', 'butcher']) assert.ok(Object.values(ATTACKS[type]).some((a) => !a.block), type)
})

test('Gegnerdeckung: Punkte, Kosten, offen und gebrochen', () => {
  assert.equal(guardMax('ghoul'), GUARD.ghoul.pips)
  assert.equal(guardMax('brute', true), GUARD.brute.pips + GUARD_RULES.elite)
  assert.equal(guardCost({}), 1)
  assert.equal(guardCost({ power: true }), 2)
  assert.equal(guardCost({ weight: 2.3 }), 2, 'schwere Waffe')
  assert.equal(guardCost({ power: true, weight: 2.3 }), 3)
  const st = { pips: 2, aware: true, broken: false, stunned: false, attacking: false, crawling: false, armed: true, openUntil: -9, now: 0, facingCos: 1 }
  assert.ok(enemyGuards(st), 'von vorn: geblockt')
  assert.ok(!enemyGuards({ ...st, facingCos: 0.2 }), 'von der Seite: trifft')
  assert.ok(!enemyGuards({ ...st, facingCos: -1 }), 'von hinten: trifft')
  assert.ok(!enemyGuards({ ...st, attacking: true }), 'während seines Angriffs offen')
  assert.ok(!enemyGuards({ ...st, openUntil: 0.5 }), 'nach Parade/Kette offen')
  assert.ok(!enemyGuards({ ...st, aware: false }), 'überrascht: trifft')
  assert.ok(!enemyGuards({ ...st, pips: 0 }), 'ohne Punkte: gebrochen')
  assert.ok(!enemyGuards({ ...st, armed: false }), 'ohne Arme kein Block')
  assert.ok(!enemyGuards({ ...st, crawling: true }), 'kriechend kein Block')
  // Erholung: 3 s nichts, dann ein Punkt alle 2 s; unter halbem Leben halb so schnell
  assert.equal(regenGuard(0, 3, 2.9), 0)
  assert.equal(regenGuard(0, 3, 5), 1)
  assert.equal(regenGuard(0, 3, 7), 2)
  assert.equal(regenGuard(0, 3, 99), 3)
  assert.equal(regenGuard(0, 3, 7, 0.4), 1)
  // drei schnelle leichte Schläge brechen den Brutalo (3 Punkte), ein Wuchtschlag den Ghul
  let pips = guardMax('brute')
  for (let i = 0; i < 3; i++) pips = regenGuard(pips - guardCost({}), guardMax('brute'), 0.7)
  assert.equal(pips, 0)
  assert.ok(guardMax('ghoul') - guardCost({ power: true }) <= 0)
})

test('Spieler: Schlag bindet, Gegner drehen nach', () => {
  // nach einem Fehlschlag länger gebunden als nach einem Treffer
  assert.ok(COMBAT.commit.whiffGuard > COMBAT.commit.guard && COMBAT.commit.whiffDodge > COMBAT.commit.dodge && COMBAT.commit.whiff > 1)
  assert.ok(COMBAT.move.back < 0.8, 'rückwärts deutlich langsamer')
  // Nahkampfhiebe drehen bis kurz vor dem Treffer nach, Sprung/Ansturm nicht
  const o = buildAttack('brute', 'overhead')
  assert.ok(Math.abs(o.track - (o.hits[0].t - COMBAT.enemyTrack.lead)) < 1e-9)
  const sw = buildAttack('brute', 'sweep')
  assert.ok(sw.track >= sw.hits[1].t - COMBAT.enemyTrack.lead - 1e-9, 'Kombo dreht bis zum letzten Hieb')
  assert.equal(buildAttack('ghoul', 'leap').track, ATTACKS.ghoul.leap.track)
  assert.equal(buildAttack('brute', 'charge').track, ATTACKS.brute.charge.track)
  // Block hält weniger aus als früher (Dauerblocken war zu billig)
  assert.ok(COMBAT.block.absorb <= 0.5 && COMBAT.block.cost >= 1.2)
})

test('Verzögerte Schläge: am Scheitel halten, je verwundeter desto öfter', () => {
  const o = buildAttack('brute', 'overhead')
  assert.equal(planDelay('brute', o, 1, false, [0.5, 0, 0]), null, 'unverletzt: 20 %')
  assert.ok(planDelay('brute', o, 0, false, [0.45, 0, 0]), 'fast tot: 50 %')
  const d = planDelay('ghoul', buildAttack('ghoul', 'claw'), 1, false, [0, 0, 1])
  assert.ok(d && Math.abs(d.len - 0.45) < 1e-9, 'Ghule verzögern auch')
  // nie bei Gegenwehr, Geschossen oder Sprung/Ansturm (Dauer-Hitbox)
  for (const [type, id] of [['ghoul', 'counter'], ['spitter', 'spit'], ['ghoul', 'leap'], ['brute', 'charge']]) assert.equal(planDelay(type, buildAttack(type, id), 0, true, [0, 0, 0]), null, id)
  // die Uhr steht am Haltepunkt, dann geht es normal weiter
  const dl = planDelay('brute', o, 0, false, [0, 0, 0])
  let t = 0
  let held = 0
  while (t < o.hits[0].t) {
    t = advanceAttack(t, 1 / 60, dl)
    if (dl.holding) held += 1 / 60
  }
  assert.ok(Math.abs(held - dl.len) < 0.04, `gehalten ${held.toFixed(2)} s`)
  for (const [type, id] of [['ghoul', 'claw'], ['ghoul', 'double'], ['brute', 'overhead'], ['butcher', 'combo5']]) {
    const a = buildAttack(type, id, { elite: true })
    a.hits.forEach((h, i) => assert.ok(apexAt(a, i) <= h.t - COMBAT.parry.window, `${id}[${i}]: Halten vor dem Parier-Fenster`))
  }
  // das Halten beginnt so früh, dass man es sieht, bevor man im Takt reagieren würde, und die Pose steht oben
  for (const [type, id] of [['ghoul', 'claw'], ['brute', 'overhead'], ['butcher', 'cleaver3']]) {
    const a = buildAttack(type, id)
    const dly = planDelay(type, a, 0, false, [0, 0, 0])
    assert.ok(a.hits[dly.hit].t - dly.at >= 0.38, )
    assert.ok(attackPose(a, dly.at, dly).wind > 0.9, )
  }
  // das Halten beginnt so früh, dass man es sieht, bevor man im Takt reagieren würde, und die Pose steht oben
  for (const [type, id] of [['ghoul', 'claw'], ['brute', 'overhead'], ['butcher', 'cleaver3']]) {
    const a = buildAttack(type, id)
    const dly = planDelay(type, a, 0, false, [0, 0, 0])
    assert.ok(a.hits[dly.hit].t - dly.at >= 0.38, `${id}: Halten zu spät`)
    assert.ok(attackPose(a, dly.at, dly).wind > 0.9, `${id}: Pose beim Halten oben`)
  }
  // Haltepunkt = Scheitel: die Pose ist dort schon fast ganz oben
  assert.ok(attackPose(o, apexAt(o, 0)).wind > 0.9)
})

test('Eingabepuffer: merkt sich die jüngste Eingabe 0,35 s lang', () => {
  const b = createInputBuffer(0.35)
  b.push('attack', 1)
  assert.equal(b.peek(1.2), 'attack')
  b.push('dodge', 1.3)
  assert.equal(b.peek(1.5), 'dodge', 'die jüngste gewinnt')
  assert.equal(b.peek(1.7), null, 'abgelaufen')
  b.push('attack', 2)
  b.clear()
  assert.equal(b.peek(2), null)
})

test('Pose: Ausholen steigt bis zum Treffer, unblockbar leuchtet', () => {
  const o = buildAttack('brute', 'overhead')
  assert.equal(attackPose(o, 0).wind, 0)
  assert.ok(attackPose(o, 0.6).wind > 0.5)
  assert.equal(attackPose(o, 0.95).strike, 1)
  assert.ok(attackPose(o, 2.1).strike < 0.1)
  // Scheitel halten, Durchschwung kurz stehen lassen
  assert.ok(attackPose(o, apexAt(o, 0) + 0.05).wind > 0.94)
  assert.equal(attackPose(o, 1.15).strike, 1, 'Durchschwung hält am Anfang der Erholung')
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
