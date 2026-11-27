// Tests für Milestone 5 von OMGO UNDERWORLD: Immobilien, Hauptquartier, Produktionsstätten, Razzien/Bestechung,
// Garage/Tuning/neue Fahrzeuge, Marktereignisse, Banküberfall, neue Missionsarten, Konvoi, Spielstand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
const G = '../../src/components/arcade/games/omgo-underworld'
const { getCity } = await import(`${G}/shared/cityGen.js`)
const { buildCollision } = await import(`${G}/shared/collision.js`)
const { createGameState, advanceClock } = await import(`${G}/shared/state.js`)
const { serialize, loadSave } = await import(`${G}/shared/save.js`)
const { CITY } = await import(`${G}/shared/config.js`)
const P = await import(`${G}/shared/properties.js`)
const HQ = await import(`${G}/shared/hq.js`)
const GA = await import(`${G}/shared/garage.js`)
const gangs = await import(`${G}/shared/gangs.js`)
const crew = await import(`${G}/shared/crew.js`)
const { tickEmpire, stashCap, STASH_CAP } = await import(`${G}/shared/empire.js`)
const market = await import(`${G}/shared/market.js`)
const { streetPrice } = await import(`${G}/shared/economy.js`)
const H = await import(`${G}/shared/heists.js`)
const M = await import(`${G}/shared/missions.js`)
const { addItem, countOf } = await import(`${G}/shared/inventory.js`)
const { createVehicle, stepVehicle, vehicleSpeed } = await import(`${G}/shared/vehicleSim.js`)
const { VEHICLE_TYPES } = await import(`${G}/shared/vehicles.js`)
const { createForces } = await import(`${G}/shared/police.js`)
const { createWanted } = await import(`${G}/shared/wanted.js`)
const T = await import(`${G}/shared/territories.js`)
const { buildAsset } = await import(`${G}/assets/index.js`)
const { createRng } = await import('../../src/components/arcade/games/omgo-farm/shared/rng.js')

const city = getCity(CITY.seed)
const rich = () => {
  const s = createGameState(city, { now: 0 })
  s.player.cash = 2_000_000
  s.player.rep = 50
  return s
}
const withGang = () => {
  const s = rich()
  gangs.foundGang(s, { name: 'Night Owls' })
  return s
}
const firstOf = (kind) => P.propertyCatalog(city).find((p) => p.kind === kind)
const member = (s, role, extra = {}) => {
  const m = {
    ...crew.makeMember(createRng(s.crew.length + 7), role, `x${s.crew.length}`, 1),
    ...extra,
  }
  s.crew.push(m)
  return m
}

test('Immobilien: Angebot aus echten Gebäuden, Kauf, Miete, Ausbau, Verkauf, laufende Kosten und Umsatz', () => {
  const cat = P.propertyCatalog(city)
  const kinds = new Set(cat.map((p) => p.kind))
  for (const k of Object.keys(P.KINDS)) assert.ok(kinds.has(k), `Art ${k} vorhanden`)
  for (const p of cat) {
    assert.ok(p.price > 0 && p.door && p.territory)
    const b = city
      .get(...p.id.split(':')[0].split(',').map(Number))
      .buildings.find((x) => x.id === p.id)
    assert.ok(b && !b.landmark && !b.enter)
  }
  const s = rich()
  const shop = firstOf('shop')
  const cash = s.player.cash
  assert.ok(P.buyProperty(s, city, shop.id).ok)
  assert.equal(s.player.cash, cash - shop.price)
  assert.equal(P.buyProperty(s, city, shop.id).ok, false)
  assert.ok(P.upgradeProperty(s, city, shop.id).ok)
  assert.equal(P.holding(s, shop.id).level, 1)
  // Miete: Kaution, täglich fällig, bei leerer Kasse endet der Vertrag
  const flat = firstOf('apartment')
  assert.ok(P.buyProperty(s, city, flat.id, 'rent').ok)
  assert.equal(P.upgradeProperty(s, city, flat.id).ok, false)
  const day = P.propertyDay(s, city)
  assert.ok(day.cost > 0 && day.income > 0)
  // Mietausfall isoliert prüfen (sonst zahlt der Umsatz des Ladens die Miete)
  const r = rich()
  P.buyProperty(r, city, flat.id, 'rent')
  r.player.cash = 0
  const lapse = P.propertyDay(r, city)
  assert.ok(lapse.lost.length === 1 && !P.holding(r, flat.id))
  // Verkauf: 70 % von Preis und Ausbau
  s.player.cash = 0
  const back = P.sellProperty(s, city, shop.id)
  assert.ok(back.ok && back.back > shop.price * 0.7)
})

test('Hauptquartier: nur eigene Büros/Lagerhallen/Villen, Ausbauten wirken auf Plätze, Ausrüstung, Bewerber', () => {
  const s = withGang()
  const flat = firstOf('apartment')
  P.buyProperty(s, city, flat.id)
  assert.match(HQ.moveHq(s, city, flat.id).error, /taugt nicht/i)
  assert.match(HQ.upgradeHq(s, 'capacity').error, /HQ-Gebäude/)
  const office = firstOf('office')
  P.buyProperty(s, city, office.id)
  assert.ok(HQ.moveHq(s, city, office.id).ok)
  assert.equal(s.gang.hqTerritory, office.territory)
  const cap = crew.crewCapacity(s)
  assert.ok(HQ.upgradeHq(s, 'capacity').ok)
  assert.equal(crew.crewCapacity(s), cap + 3)
  const n = crew.candidates(s).length
  HQ.upgradeHq(s, 'office')
  s.gang.candidatesDay = -1
  assert.equal(crew.candidates(s).length, n + 2)
  HQ.upgradeHq(s, 'armory')
  const m = member(s, 'enforcer', { gear: null })
  const before = s.player.cash + s.gang.bank
  crew.equip(s, m.id, 'smg')
  assert.equal(before - (s.player.cash + s.gang.bank), Math.round(crew.GEAR.smg.price * 0.75))
  assert.match(P.sellProperty(s, city, office.id).error, /Hauptquartier/)
})

test('Produktionsstätten: mehrere Linien je Producer, Lager wächst mit Immobilien, Razzien je nach Sicherheit und Bestechung', () => {
  const s = withGang()
  const fac = firstOf('factory')
  P.buyProperty(s, city, fac.id)
  assert.equal(stashCap(s, city), STASH_CAP + P.stats(fac).storage)
  const workers = [0, 1, 2].map(() => member(s, 'producer', { efficiency: 80 }))
  for (const w of workers) assert.ok(crew.assign(s, w.id, 'produce', null, fac.id).ok)
  for (const [id, n] of Object.entries({ powder: 40, aroma: 20, bags: 20 }))
    addItem(s.gang.stash, id, n, null, 1000)
  tickEmpire(s, () => 0.999, city)
  advanceClock(s, 60)
  tickEmpire(s, () => 0.999, city)
  const lines = s.facilities[fac.id].lines.filter(Boolean)
  assert.equal(lines.length, 3, 'drei Linien laufen (drei Producer)')
  for (let h = 0; h < 4; h++) {
    advanceClock(s, 60)
    tickEmpire(s, () => 0.999, city)
  }
  assert.ok(countOf(s.gang.stash, 'neon') >= 28, `Ware im Lager: ${countOf(s.gang.stash, 'neon')}`)
  // Razzia: Zufall 0 → sicher entdeckt (ohne Bestechung); die Anlage schließt
  s.facilities[fac.id].batches = 6
  advanceClock(s, 1440 - s.clock.minute)
  tickEmpire(s, () => 0, city)
  assert.ok(s.facilities[fac.id].closedUntil > s.clock.day * 1440, 'nach Razzia geschlossen')
  assert.ok(s.gang.log.some((l) => l.text.includes('Razzia')))
})

test('Fahrzeuge: neue Typen bauen, Tuning wirkt (Tempo, Panzerung), Garage, Händler, Lack', () => {
  for (const k of ['car:luxury:3', 'car:delivery:0:static']) assert.ok(buildAsset(k))
  for (const t of Object.values(VEHICLE_TYPES))
    assert.ok(t.weight > 0 && t.brake > 0 && t.durability > 0)
  // Motor-Tuning: höheres Endtempo auf gerader Strecke
  const world = {
    collide: (x, z, r, out) => Object.assign(out, { x, z, hit: false }),
    surface: () => 'road',
    ground: () => 0,
  }
  const top = (tune) => {
    const v = createVehicle({ id: 'a', type: 'sedan', paint: 0, x: 0, z: 0, yaw: 0, tune })
    for (let n = 0; n < 60 * 12; n++)
      stepVehicle(v, { throttle: 1, brake: 0, steer: 0, handbrake: false }, world)
    return vehicleSpeed(v)
  }
  assert.ok(top({ engine: 3 }) > top(null) + 1)
  // Garage: ohne Stellplatz kein Kauf, mit Garage Kauf/Ein-/Ausparken
  const s = rich()
  assert.match(GA.buyVehicle(s, city, 'luxury', 3).error, /Garagenplatz/)
  const gar = firstOf('garage')
  P.buyProperty(s, city, gar.id)
  assert.ok(GA.buyVehicle(s, city, 'luxury', 3).ok)
  assert.equal(GA.garageOf(s).length, 1)
  const out = GA.parkOut(s, GA.garageOf(s)[0].id)
  assert.ok(out.ok && out.desc.type === 'luxury')
  assert.ok(GA.parkIn(s, city, { ...out.desc, x: 0, z: 0 }, gar.id).ok)
  // Tuning kostet und ist begrenzt
  const v = { tune: null }
  for (let n = 0; n < 3; n++) assert.ok(GA.tune(s, v, 'armor').ok)
  assert.equal(GA.tune(s, v, 'armor').ok, false)
  assert.equal(GA.paintable('police').length, 0)
})

test('Markt: Ereignisse verschieben Preise und laufen ab, Produktkennzahlen', () => {
  const s = rich()
  const base = streetPrice(s, 'entertainment', 'neon', 0.8)
  s.marketEvents = [
    {
      id: 'x',
      kind: 'festival',
      district: 'entertainment',
      product: null,
      factor: 1.45,
      until: 3,
      text: 'Fest',
    },
  ]
  assert.ok(streetPrice(s, 'entertainment', 'neon', 0.8) > base * 1.3)
  assert.equal(
    streetPrice(s, 'downtown', 'neon', 0.8),
    streetPrice({ ...s, marketEvents: [] }, 'downtown', 'neon', 0.8),
  )
  market.rollMarketEvents(s, 4, () => 0.99)
  assert.equal(s.marketEvents.length, 0)
  let n = 0
  const rng = createRng(4)
  for (let d = 5; d < 30; d++) n += market.rollMarketEvents(s, d, rng).length
  assert.ok(n > 5)
  const info = market.productInfo(s, (d, id, q) => streetPrice(s, d, id, q))
  assert.equal(info.length, 3)
  for (const p of info) assert.ok(p.cost > 0 && p.best.price >= p.worst.price && p.minutes > 0)
})

test('Banküberfall: Voraussetzungen, Planung, Bohren füllt Säcke (Gewichtsgrenze), Aufteilung, Scheitern', () => {
  const s = withGang()
  assert.match(H.canPlan(s).error, /Einbruchsausrüstung/)
  addItem(s.inventory, 'heistkit', 1)
  const team = [member(s, 'hitman'), member(s, 'enforcer')]
  assert.match(H.planHeist(s, [team[0].id]).error, /2–4/)
  assert.ok(
    H.planHeist(
      s,
      team.map((m) => m.id),
    ).ok,
  )
  assert.equal(countOf(s.inventory, 'heistkit'), 0)
  assert.ok(team.every((m) => m.task.kind === 'heist'))
  assert.match(crew.assign(s, team[0].id, 'idle').error, /Einsatz/)
  s.heist.phase = 'vault'
  for (let t = 0; t < H.BANK.drill + 1; t += 0.5) H.drill(s, 0.5, () => 0.5)
  const bags = countOf(s.inventory, 'loot')
  assert.ok(bags >= 5 && bags <= Math.floor(25 / 3), `Säcke: ${bags}`)
  const cash = s.player.cash
  const r = H.finishHeist(s)
  assert.equal(r.total, bags * H.BAG)
  assert.equal(s.player.cash, cash + r.mine)
  assert.ok(r.paid > 0 && team.every((m) => m.earned > 0 && m.task.kind !== 'heist'))
  assert.match(H.canPlan(s).error, /Alarmbereitschaft/)
  // Scheitern: Beute weg
  s.heists.last = -99
  addItem(s.inventory, 'heistkit', 1)
  H.planHeist(
    s,
    team.map((m) => m.id),
  )
  addItem(s.inventory, 'loot', 3)
  H.failHeist(s, 'Test')
  assert.equal(countOf(s.inventory, 'loot'), 0)
  assert.equal(s.heist, null)
})

test('Neue Missionen: Schutzgeld, Sabotage, Großbestellung, Eskorte, Konvoi – Freischaltung und Ablauf', () => {
  const s = withGang()
  const offer = (kind) => {
    const o = M.MISSION_TYPES[kind].make(createRng(5), city, s)
    s.missions.offers = [{ id: kind, kind, title: kind, icon: '', giver: 'x', ...o }]
    assert.ok(M.acceptOffer(s, kind).ok)
    return o
  }
  // Schutzgeld nur mit eigenen Gebieten
  assert.equal(M.MISSION_TYPES.collect.available(s), false)
  T.addInfluence(s, 't0-2', 'player', 60)
  assert.ok(M.MISSION_TYPES.collect.available(s))
  const c = offer('collect')
  for (let n = 0; n < c.data.targets.length - 1; n++)
    assert.ok(M.missionEvent(s, { type: 'arrive' }).note)
  assert.ok(M.missionEvent(s, { type: 'arrive' }).done)
  // Sabotage: Einfluss und Beziehung sinken
  const sb = offer('sabotage')
  const inf = T.influence(s, sb.data.territory, sb.data.gang)
  assert.ok(M.missionEvent(s, { type: 'sabotaged' }).done)
  assert.ok(T.influence(s, sb.data.territory, sb.data.gang) < inf)
  // Großbestellung: nur mit genug guter Ware
  const o = offer('order')
  assert.ok(M.missionEvent(s, { type: 'arrive' }).note)
  addItem(s.inventory, o.data.product, o.data.n, 1)
  assert.ok(M.missionEvent(s, { type: 'arrive' }).done)
  assert.equal(countOf(s.inventory, o.data.product), 0)
  // Eskorte: Kontaktmann tot → gescheitert
  offer('escort')
  assert.ok(M.missionEvent(s, { type: 'arrive' }).spawnVip)
  assert.match(M.missionEvent(s, { type: 'vipDown' }).fail, /Kontaktmann/)
  // Konvoi: gestoppt → Besatzung → erledigt
  offer('convoy')
  assert.ok(M.missionEvent(s, { type: 'convoyStopped' }).note)
  assert.ok(M.missionEvent(s, { type: 'targetDown' }).done)
  assert.ok(s.missions.history.length >= 5)
})

test('Konvoi in der KI: fährt seine Route, zerschossen steigt die Besatzung feindlich aus', () => {
  const col = buildCollision(city)
  const world = {
    collide: (x, z, r, out) => col.resolveCircle(x, z, r, out),
    collideCar: (x, z, r, out) => col.resolveCircle(x, z, r, out),
    raycast: (a, b, c, d) => col.raycast(a, b, c, d),
  }
  const forces = createForces({ rng: createRng(1) })
  const car = forces.spawnCar(2, 2, {
    faction: 'rival',
    route: [[2, 5]],
    crew: 3,
    crewType: 'rival',
    keep: true,
    unitExtra: { gang: 'vipers', hostile: true, group: 'm' },
  })
  const ctx = {
    player: { x: 0, z: 0, vx: 0, vz: 0, speed: 0, onFoot: true, hidden: true },
    wanted: createWanted(),
    world,
    view: null,
    focus: { x: 128, z: 200 },
  }
  for (let n = 0; n < 200; n++) forces.step(0.05, ctx)
  assert.ok(car.z > 2 * 64 + 40, `Konvoi fährt: z = ${car.z.toFixed(0)}`)
  assert.equal(forces.damageCar(car, 100), false)
  assert.equal(forces.damageCar(car, 200), true)
  assert.equal(car.mode, 'parked')
  const crewUnits = forces.units.filter((u) => u.group === 'm')
  assert.equal(crewUnits.length, 3)
  assert.ok(crewUnits.every((u) => u.faction === 'rival' && u.hostile))
})

test('Spielstand: Immobilien, Stätten, Garage, Tuning, Lack, HQ, Bestechung, Markt, Überfall; Version 3 migriert', () => {
  const s = withGang()
  const office = firstOf('office')
  const gar = firstOf('garage')
  P.buyProperty(s, city, office.id)
  P.buyProperty(s, city, gar.id, 'rent')
  HQ.moveHq(s, city, office.id)
  HQ.upgradeHq(s, 'security')
  s.gang.bribe = true
  GA.buyVehicle(s, city, 'sports', 7)
  s.vehicles.push({
    id: 'v1',
    type: 'sedan',
    paint: 6,
    x: 100,
    z: 100,
    yaw: 0,
    cond: 0.5,
    tune: { engine: 2, brakes: 1, armor: 0 },
  })
  s.marketEvents = [
    {
      id: 'e',
      kind: 'glut',
      district: null,
      product: 'neon',
      factor: 0.7,
      until: 9,
      text: 'Schwemme',
    },
  ]
  const m = member(s, 'hitman')
  const m2 = member(s, 'enforcer')
  addItem(s.inventory, 'heistkit', 1)
  H.planHeist(s, [m.id, m2.id])
  s.heist.phase = 'vault'
  addItem(s.inventory, 'loot', 2)
  const back = loadSave(serialize(s), city).state
  assert.equal(back.properties.length, 2)
  assert.equal(back.properties.find((p) => p.id === gar.id).mode, 'rent')
  assert.equal(back.gang.hqProperty, office.id)
  assert.equal(back.gang.hqUp.security, 1)
  assert.equal(back.gang.bribe, true)
  assert.equal(back.garage.length, 1)
  assert.equal(back.vehicles.find((v) => v.id === 'v1').paint, 6) // eigene Lackierung bleibt
  assert.deepEqual(back.vehicles.find((v) => v.id === 'v1').tune, {
    engine: 2,
    brakes: 1,
    armor: 0,
  })
  assert.equal(back.marketEvents[0].product, 'neon')
  assert.equal(back.heist.phase, 'escape') // drinnen gespeichert → draußen auf der Flucht
  assert.equal(countOf(back.inventory, 'loot'), 2)
  // Version 3 → 4
  const old = { ...serialize(createGameState(city, { now: 0 })), version: 3 }
  for (const k of ['properties', 'facilities', 'garage', 'marketEvents', 'heists']) delete old[k]
  const mig = loadSave(old, city).state
  assert.deepEqual(mig.properties, [])
  assert.deepEqual(mig.garage, [])
  // HQ in einer Immobilie, die nicht (mehr) gehört → zurück ins Apartment
  const bad = serialize(s)
  bad.properties = []
  assert.equal(loadSave(bad, city).state.gang.hqProperty, null)
})

test('Balancing: ein mittleres Imperium bleibt über zwei Wochen profitabel und stabil (Regression)', () => {
  const s = rich()
  s.player.cash = 400000
  s.player.rep = 40
  gangs.foundGang(s, { name: 'Night Owls' })
  const pick = (k) => P.propertyCatalog(city).find((p) => p.kind === k)
  for (const k of ['factory', 'warehouse', 'shop']) P.buyProperty(s, city, pick(k).id)
  HQ.moveHq(s, city, pick('warehouse').id)
  s.gang.bribe = true
  const rng = createRng(13)
  const add = (role, task, extra = {}) => {
    const m = member(s, role, extra)
    crew.assign(
      s,
      m.id,
      task,
      ['deal', 'guard'].includes(task) ? 't0-2' : null,
      task === 'produce' ? pick('factory').id : null,
    )
  }
  for (let n = 0; n < 3; n++) add('dealer', 'deal')
  for (let n = 0; n < 3; n++) add('producer', 'produce')
  add('driver', 'supply')
  for (let n = 0; n < 4; n++) add('enforcer', 'guard', { gear: 'pistol' })
  s.gang.bank = 20000
  s.player.cash = 0
  for (const id of ['powder', 'aroma', 'bags']) addItem(s.gang.stash, id, 20, null, 1000)
  tickEmpire(s, rng, city)
  for (let h = 0; h < 24 * 14; h++) {
    advanceClock(s, 60)
    tickEmpire(s, rng, city)
  }
  assert.ok(s.gang.bank > 20000, `Kasse nach 14 Tagen: ${Math.round(s.gang.bank)}`)
  assert.ok(s.crew.length >= 9, `Leute: ${s.crew.length}`)
  assert.ok(
    s.crew.filter((m) => m.role === 'dealer').every((m) => m.sold > 200),
    'Dealer verkaufen dauerhaft',
  )
  for (const r of s.rivals) assert.ok(r.relation >= -100 && r.relation <= 100)
})
