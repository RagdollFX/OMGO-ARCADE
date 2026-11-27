// Tests für Milestone 4 von OMGO UNDERWORLD: Territorien, Gang-Gründung, Mitarbeiter, Hintergrund-Simulation,
// Einsätze und Kämpfe, KI-Gangs, Diplomatie, Kämpfe zwischen Einheiten, Spielstand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
const G = '../../src/components/arcade/games/omgo-underworld'
const { getCity } = await import(`${G}/shared/cityGen.js`)
const { buildCollision } = await import(`${G}/shared/collision.js`)
const { createGameState, advanceClock } = await import(`${G}/shared/state.js`)
const { serialize, loadSave } = await import(`${G}/shared/save.js`)
const { CITY } = await import(`${G}/shared/config.js`)
const T = await import(`${G}/shared/territories.js`)
const gangs = await import(`${G}/shared/gangs.js`)
const crew = await import(`${G}/shared/crew.js`)
const ops = await import(`${G}/shared/operations.js`)
const { tickEmpire } = await import(`${G}/shared/empire.js`)
const { stepRivals } = await import(`${G}/shared/rivalAi.js`)
const { addItem, countOf } = await import(`${G}/shared/inventory.js`)
const { createForces } = await import(`${G}/shared/police.js`)
const { createWanted } = await import(`${G}/shared/wanted.js`)
const { isHostile } = await import(`${G}/shared/gangUnits.js`)
const { newMilestones } = await import(`${G}/shared/milestones.js`)
const { createRng } = await import('../../src/components/arcade/games/omgo-farm/shared/rng.js')

const city = getCity(CITY.seed)
const fresh = () => createGameState(city, { now: 0 })
const never = () => 0.999 // Zufall, der keine Risiken auslöst
/** Spielstand mit gegründeter Gang */
function withGang() {
  const s = fresh()
  s.player.rep = 30
  s.player.cash = 50000
  assert.ok(gangs.foundGang(s, { name: 'Night Owls', color: '#38e1ff', logo: 'mdi-skull' }).ok)
  return s
}
/** Mitglied direkt anlegen (ohne Bewerber-Zufall) */
function member(s, role, extra = {}) {
  const m = {
    ...crew.makeMember(createRng(s.crew.length + 1), role, `x${s.crew.length}`, 1),
    ...extra,
  }
  s.crew.push(m)
  return m
}

test('Territorien: 25 Gebiete mit Eigenschaften, Lage, Nachbarn, Einfluss und Besitzer', () => {
  assert.equal(T.TERRITORIES.length, 25)
  assert.equal(new Set(T.TERRITORIES.map((t) => t.name)).size, 25)
  for (const t of T.TERRITORIES) {
    assert.ok(t.population > 0 && t.value > 0 && t.security > 0 && t.demand > 0)
    assert.equal(T.territoryAt(t.cx, t.cz).id, t.id)
  }
  assert.equal(T.neighbors('t0-0').length, 2)
  assert.equal(T.neighbors('t2-2').length, 4)
  assert.equal(T.territoryAt(-50, 10), null)
  const s = fresh()
  // KI-Gangs halten zu Beginn ihr Hauptquartier
  for (const r of gangs.RIVALS) assert.equal(T.ownerAt(s, r.hq), r.id)
  assert.equal(T.ownedBy(s, 'player').length, 0)
  // Einfluss: Summe ≤ 100, Besitz ab 50 und vorn
  T.addInfluence(s, 't2-2', 'player', 45)
  assert.equal(T.ownerAt(s, 't2-2'), null)
  T.addInfluence(s, 't2-2', 'vipers', 80)
  const inf = T.terrState(s, 't2-2').inf
  assert.ok(Object.values(inf).reduce((a, b) => a + b, 0) <= 100.001)
  assert.equal(T.ownerAt(s, 't2-2'), 'vipers')
  const r = T.addInfluence(s, 't2-2', 'player', 70)
  assert.equal(r.after, 'player')
  assert.ok(T.territoryIncome(s, 't2-2', 'player') > 0)
  assert.equal(T.territoryIncome(s, 't2-2', 'vipers'), 0)
})

test('Gang gründen: Ruf und Gebühr nötig, Name bereinigt, Hauptquartier-Gebiet beansprucht', () => {
  const s = fresh()
  s.player.cash = 100000
  assert.match(gangs.foundGang(s, { name: 'Test' }).error, /Ruf/)
  s.player.rep = gangs.FOUND_REP
  assert.match(gangs.foundGang(s, { name: '<>' }).error, /3 Zeichen/)
  const ok = gangs.foundGang(s, { name: '  Iron <Owls>  ', color: '#bad', logo: 'evil' })
  assert.ok(ok.ok)
  assert.equal(s.gang.name, 'Iron Owls')
  assert.equal(s.gang.color, gangs.GANG_COLORS[0])
  assert.equal(s.player.cash, 100000 - gangs.FOUND_COST)
  assert.ok(T.influence(s, s.gang.hqTerritory, 'player') > 0)
  assert.equal(gangs.foundGang(s, { name: 'Again' }).ok, false)
  assert.ok(newMilestones(s).some((m) => m.id === 'gang-founded'))
})

test('Mitarbeiter: Bewerber, Einstellen mit Handgeld und Platzgrenze, Aufgaben, Ausrüstung, Beförderung', () => {
  const s = withGang()
  const c1 = crew.candidates(s)
  assert.deepEqual(
    crew.candidates(s).map((c) => c.id),
    c1.map((c) => c.id),
  ) // gleicher Tag → gleiche Bewerber
  const cash = s.player.cash
  const first = c1[0]
  assert.ok(crew.hire(s, first.id).ok)
  assert.equal(s.player.cash, cash - crew.signingFee(first))
  assert.equal(crew.hire(s, first.id).ok, false)
  while (s.crew.length < crew.crewCapacity(s)) member(s, 'enforcer')
  assert.match(crew.hire(s, c1[1].id).error, /Platz/)
  const d = member(s, 'dealer')
  assert.match(crew.assign(s, d.id, 'guard', 't0-2').error, /Rolle/)
  assert.match(crew.assign(s, d.id, 'deal').error, /Gebiet/)
  assert.ok(crew.assign(s, d.id, 'deal', 't0-2').ok)
  const es = s.crew.filter((m) => m.role === 'enforcer')
  for (const m of es.slice(0, crew.MAX_ESCORT)) assert.ok(crew.assign(s, m.id, 'escort').ok)
  assert.match(crew.assign(s, es[crew.MAX_ESCORT].id, 'escort').error, /Höchstens/)
  // Ausrüstung kostet, Beförderung braucht Erfahrung und schafft Platz
  const e = es[0]
  const before = s.player.cash + s.gang.bank
  assert.ok(crew.equip(s, e.id, 'smg').ok)
  assert.equal(s.player.cash + s.gang.bank, before - crew.GEAR.smg.price)
  assert.match(crew.promote(s, e.id).error, /Stufe 3/)
  crew.gainXp(e, 100 + 200)
  assert.equal(e.level, 3)
  const cap = crew.crewCapacity(s)
  assert.ok(crew.promote(s, e.id).ok)
  assert.equal(crew.crewCapacity(s), cap + 4)
  assert.equal(e.role, 'lieutenant')
})

test('Lohntag: bezahlt aus der Kasse, unbezahlte verlieren Moral und Loyalität, Illoyale gehen', () => {
  const s = withGang()
  const a = member(s, 'enforcer', { salary: 100, morale: 70, loyalty: 50 })
  s.gang.bank = 100
  s.player.cash = 0
  const b = member(s, 'dealer', { salary: 100, morale: 70, loyalty: 15 })
  const r = crew.payday(s)
  assert.equal(r.paid, 100)
  assert.equal(r.unpaid, 1)
  assert.ok(a.morale > 70)
  assert.equal(b.morale, 45)
  assert.ok(r.left.includes(b.name)) // Loyalität 15 − 12 < 10
  assert.ok(!s.crew.includes(b))
})

test('Simulation: Dealer verkaufen aus dem Lager, Producer automatisieren, Fahrer kaufen Nachschub', () => {
  const s = withGang()
  s.production.owned.mixer = s.production.owned.packer = true
  const d = member(s, 'dealer', { efficiency: 80 })
  crew.assign(s, d.id, 'deal', 't0-2')
  const p = member(s, 'producer', { efficiency: 80 })
  crew.assign(s, p.id, 'produce')
  const f = member(s, 'driver')
  crew.assign(s, f.id, 'supply')
  addItem(s.gang.stash, 'neon', 30, 0.8, 400)
  s.gang.bank = 5000
  tickEmpire(s, never) // Uhr der Simulation einstellen
  const inf0 = T.influence(s, 't0-2', 'player')
  for (let h = 0; h < 6; h++) {
    advanceClock(s, 60)
    tickEmpire(s, never)
  }
  assert.ok(d.sold > 0, `verkauft: ${d.sold}`)
  assert.ok(s.gang.earned > 0)
  assert.ok(T.influence(s, 't0-2', 'player') > inf0)
  assert.ok(s.gang.automated)
  assert.ok(newMilestones(s).some((m) => m.id === 'first-automation'))
  assert.ok(newMilestones(s).some((m) => m.id === 'first-dealer'))
  // Fahrer haben Grundstoffe gekauft, Producer daraus Chargen verpackt ins Lager gelegt
  for (let h = 0; h < 10; h++) {
    advanceClock(s, 60)
    tickEmpire(s, never)
  }
  assert.ok(s.stats.batches >= 1, `Chargen: ${s.stats.batches}`)
  assert.ok(s.gang.spent > 0)
  assert.equal(countOf(s.gang.stash, 'bulk-neon'), 0) // verpackt
})

test('Simulation: Risiken – Festnahme eines Dealers, Überfall im fremden Revier', () => {
  const s = withGang()
  const d = member(s, 'dealer')
  crew.assign(s, d.id, 'deal', 't0-3') // Hauptquartier der Vipers
  gangs.rivalOf(s, 'vipers').relation = -100
  addItem(s.gang.stash, 'neon', 300, 0.8, 400) // genug Ware für zwei Tage
  tickEmpire(s, never)
  let jailed = false
  let robbed = false
  const rng = createRng(3)
  for (let h = 0; h < 48 && !(jailed && robbed); h++) {
    advanceClock(s, 60)
    tickEmpire(s, rng)
    if (d.status === 'jailed') {
      jailed = true
      d.status = 'ok'
      crew.assign(s, d.id, 'deal', 't0-3')
    }
    if (s.gang.log.some((l) => l.text.includes('überfallen'))) robbed = true
    d.health = 100
  }
  assert.ok(robbed, 'Überfall im Revier einer verfeindeten Gang')
})

test('Kampf: Übermacht gewinnt meistens, Einsatz entscheidet mit echten Mitgliedern und Verlusten', () => {
  const rng = createRng(11)
  let strong = 0
  for (let n = 0; n < 400; n++) if (ops.battle(300, 100, rng).win) strong++
  assert.ok(strong > 330, `Übermacht gewinnt ${strong}/400`)
  let weak = 0
  for (let n = 0; n < 400; n++) if (ops.battle(100, 300, rng).win) weak++
  assert.ok(weak < 70, `Unterlegen gewinnt ${weak}/400`)
  const s = withGang()
  const team = [
    member(s, 'hitman', { combat: 95, gear: 'smg', vest: true }),
    member(s, 'hitman', { combat: 95, gear: 'smg' }),
    member(s, 'enforcer', { combat: 80, gear: 'shotgun' }),
  ]
  const d = member(s, 'dealer')
  assert.match(ops.startOperation(s, 't1-2', [d.id]).error, /kämpft nicht/)
  T.addInfluence(s, s.gang.hqTerritory, 'player', 30)
  assert.match(
    ops.startOperation(
      s,
      s.gang.hqTerritory,
      team.map((m) => m.id),
    ).error,
    /gehört dir/,
  )
  const res = ops.startOperation(
    s,
    't1-2',
    team.map((m) => m.id),
  )
  assert.ok(res.ok)
  assert.ok(team.every((m) => m.task.kind === 'op'))
  assert.match(ops.startOperation(s, 't1-2', [team[0].id]).error, /läuft schon|nicht verfügbar/)
  // vor Ankunft passiert nichts, danach Entscheidung (fern vom Spieler)
  tickEmpire(s, never)
  assert.equal(s.gang.ops.length, 1)
  advanceClock(s, res.op.arrive - (s.clock.day * 1440 + s.clock.minute) + 1)
  const ev = tickEmpire(s, createRng(5)).find((e) => e.type === 'opResult')
  assert.ok(ev, 'Einsatz entschieden')
  assert.equal(s.gang.ops.length, 0)
  if (ev.win) {
    assert.ok(T.influence(s, 't1-2', 'player') >= ops.WIN_INFLUENCE)
    for (const m of s.crew.filter((x) => team.includes(x) && x.status === 'ok'))
      assert.equal(m.task.territory, 't1-2')
  }
  for (const m of s.crew.filter((x) => team.includes(x))) assert.notEqual(m.task.kind, 'op')
})

test('KI-Gangs: beanspruchen Gebiete, bekriegen sich, greifen den Spieler nur feindlich an', () => {
  const s = withGang()
  T.addInfluence(s, 't0-2', 'player', 60) // Heimat gehört dem Spieler, grenzt an die Vipers
  const before = T.TERRITORIES.filter((t) => !T.ownerAt(s, t.id)).length
  const rng = createRng(21)
  // verbündet bzw. freundlich: keine Angriffe
  gangs.rivalOf(s, 'vipers').relation = 50
  for (let h = 0; h < 200; h++) stepRivals(s, rng)
  assert.equal((s.gang.threats ?? []).filter((t) => t.gang === 'vipers').length, 0)
  assert.ok(
    T.TERRITORIES.filter((t) => !T.ownerAt(s, t.id)).length < before,
    'herrenlose Gebiete werden beansprucht',
  )
  // Krieg: Angriffe auf Gebiete des Spielers werden geplant
  gangs.rivalOf(s, 'vipers').relation = -100
  let threat = null
  for (let h = 0; h < 300 && !threat; h++)
    threat = stepRivals(s, rng).find((e) => e.type === 'threat' && e.threat.gang === 'vipers')
  assert.ok(threat, 'Angriff geplant')
  assert.equal(T.terrState(s, threat.threat.target).owner, 'player')
  // ohne Wachen: Simulation entscheidet zur fälligen Zeit
  s.gang.threats = [threat.threat]
  threat.threat.at = 0
  const ev = tickEmpire(s, createRng(2)).find((e) => e.type === 'threatResult')
  assert.ok(ev)
})

test('Diplomatie: Tribut, Bündnis nur bei guter Beziehung, Krieg, Waffenstillstand kostet', () => {
  const s = withGang()
  s.gang.bank = 100000
  const r = gangs.rivalOf(s, 'neon')
  r.relation = 0
  assert.ok(gangs.diplomacy(s, 'neon', 'tribute').ok)
  assert.equal(r.relation, 25)
  assert.match(gangs.diplomacy(s, 'neon', 'alliance').error, /besser verstehen/)
  gangs.diplomacy(s, 'neon', 'tribute')
  for (let n = 0; n < 6; n++) member(s, 'hitman', { combat: 95, gear: 'smg' })
  const res = gangs.diplomacy(s, 'neon', 'alliance', () => 0.9)
  assert.ok(res.ok)
  assert.equal(s.gang.alliance, 'neon')
  assert.equal(gangs.stance(s, 'neon'), 'allied')
  assert.ok(gangs.diplomacy(s, 'neon', 'war').ok)
  assert.equal(s.gang.alliance, null)
  assert.equal(gangs.stance(s, 'neon'), 'war')
  const bank = s.gang.bank
  gangs.diplomacy(s, 'neon', 'truce', () => 0)
  assert.equal(s.gang.bank, bank - gangs.truceCost(s, 'neon'))
  assert.ok(r.relation > -60)
})

test('Einheiten: eigene Leute kämpfen gegen Gangster, neutrale Rivalen lassen den Spieler in Ruhe', () => {
  const col = buildCollision(city)
  const world = {
    collide: (x, z, r, out) => col.resolveCircle(x, z, r, out),
    collideCar: (x, z, r, out) => col.resolveCircle(x, z, r, out),
    raycast: (a, b, c, d) => col.raycast(a, b, c, d),
  }
  const px = 4 * 64 + 1.5
  const pz = 3 * 64 + 30
  const forces = createForces({ rng: createRng(8) })
  const mate = forces.spawnUnit('crewHeavy', px, pz + 2, {
    mode: 'follow',
    base: 'follow',
    slot: 1,
    accuracy: 0.8,
    damage: 9,
  })
  const thug = forces.spawnUnit('thug', px, pz + 14, { mode: 'fight' })
  const calm = forces.spawnUnit('rival', px + 2, pz - 6, {
    mode: 'guard',
    gang: 'neon',
    hostile: false,
  })
  const ctx = {
    player: { x: px, z: pz, vx: 0, vz: 0, speed: 0, onFoot: true, yaw: 0, hidden: false },
    wanted: createWanted(),
    world,
    view: null,
    focus: { x: px, z: pz },
  }
  assert.equal(isHostile(mate, thug, ctx), true)
  assert.equal(isHostile(calm, 'player', ctx), false)
  let hitsOnPlayer = 0
  for (let n = 0; n < 400 && thug.mode !== 'dead'; n++) {
    const r = forces.step(0.05, ctx)
    for (const e of r.events)
      if (e.type === 'shot' && e.hit) {
        if (e.target) forces.damageUnit(e.target, e.damage)
        else if (e.unit === calm) hitsOnPlayer++
      }
  }
  assert.equal(thug.mode, 'dead', 'der Begleiter hat den Gangster ausgeschaltet')
  assert.equal(hitsOnPlayer, 0)
  assert.notEqual(calm.mode, 'fight')
  // angegriffen → feindlich
  forces.damageUnit(calm, 10)
  assert.equal(isHostile(calm, 'player', ctx), true)
})

test('Spielstand: Gang, Leute, Lager, Gebiete, KI-Gangs und Einsätze überleben; Version 2 wird migriert', () => {
  const s = withGang()
  const m = member(s, 'enforcer', { gear: 'pistol', vest: true })
  crew.assign(s, m.id, 'guard', 't0-2')
  const h = member(s, 'hitman')
  addItem(s.gang.stash, 'velvet', 12, 0.9, 400)
  s.gang.bank = 4321
  gangs.diplomacy(s, 'harbor', 'war')
  ops.startOperation(s, 't1-2', [h.id])
  T.addInfluence(s, 't1-1', 'player', 22)
  const back = loadSave(serialize(s), city).state
  assert.equal(back.gang.name, 'Night Owls')
  assert.equal(back.gang.bank, 4321)
  assert.deepEqual(back.gang.stash, [{ id: 'velvet', n: 12, q: 0.9 }])
  assert.equal(back.crew.length, 2)
  assert.deepEqual(back.crew.find((x) => x.id === m.id).task, { kind: 'guard', territory: 't0-2' })
  assert.equal(back.crew.find((x) => x.id === h.id).task.kind, 'op')
  assert.equal(back.gang.ops.length, 1)
  assert.equal(gangs.rivalOf(back, 'harbor').relation, -100)
  assert.equal(Math.round(T.influence(back, 't1-1', 'player')), 22)
  // alter Stand (Version 2): Gebiete und KI-Gangs entstehen neu, keine Gang
  const old = { ...serialize(fresh()), version: 2 }
  for (const k of ['gang', 'crew', 'rivals', 'territories', 'empire']) delete old[k]
  const migrated = loadSave(old, city).state
  assert.equal(migrated.gang, null)
  assert.equal(migrated.rivals.length, 4)
  assert.equal(migrated.territories.length, 25)
  // Unsinn
  const bad = serialize(withGang())
  bad.crew = [
    { id: 'a', role: 'wizard' },
    { id: 'b', role: 'dealer', task: { kind: 'deal', territory: 'nowhere' }, health: 900 },
  ]
  bad.territories[0].inf = { player: 500, aliens: 50 }
  const fixed = loadSave(bad, city).state
  assert.equal(fixed.crew.length, 1)
  assert.deepEqual(fixed.crew[0].task, { kind: 'idle', territory: null })
  assert.equal(fixed.crew[0].health, 100)
  assert.deepEqual(Object.keys(fixed.territories[0].inf), ['player'])
  assert.equal(fixed.territories[0].owner, 'player')
})
