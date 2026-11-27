// Tests für Milestone 3 von OMGO UNDERWORLD: Inventar, Wirtschaft, Produktion, Waffen, Sichtlinie, Fahndung,
// Polizei-KI, Aufträge, Spielstand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
const G = '../../src/components/arcade/games/omgo-underworld'
const { getCity } = await import(`${G}/shared/cityGen.js`)
const { buildCollision, createCollisionWorld } = await import(`${G}/shared/collision.js`)
const { createGameState } = await import(`${G}/shared/state.js`)
const { serialize, loadSave } = await import(`${G}/shared/save.js`)
const { CITY } = await import(`${G}/shared/config.js`)
const { ITEMS, CARRY, isIllegal } = await import(`${G}/shared/items.js`)
const { addItem, removeItem, countOf, weightOf, bestProduct, confiscate } = await import(
  `${G}/shared/inventory.js`
)
const econ = await import(`${G}/shared/economy.js`)
const prod = await import(`${G}/shared/production.js`)
const { WEAPONS, createArsenal, reload, fireShot } = await import(`${G}/shared/weapons.js`)
const wantedMod = await import(`${G}/shared/wanted.js`)
const { createForces, pickSpawnNode, roadPath, nearestNode } = await import(`${G}/shared/police.js`)
const missions = await import(`${G}/shared/missions.js`)
const { createRng } = await import('../../src/components/arcade/games/omgo-farm/shared/rng.js')

const city = getCity(CITY.seed)
const fresh = () => createGameState(city, { now: 0 })

test('Inventar: Gewichtsgrenze, Qualitätsstufen, beste Qualität zuerst, Beschlagnahme', () => {
  const inv = []
  assert.equal(addItem(inv, 'powder', 10), 10)
  assert.equal(weightOf(inv), 5)
  // nur noch 20 kg frei → 40 Pulver passen, nicht 100
  assert.equal(addItem(inv, 'powder', 100), 40)
  assert.ok(weightOf(inv) <= CARRY + 1e-9)
  const inv2 = []
  addItem(inv2, 'neon', 3, 0.61)
  addItem(inv2, 'neon', 2, 0.62) // gleiche 5-%-Stufe → gleicher Stapel
  addItem(inv2, 'neon', 4, 0.9)
  assert.equal(inv2.length, 2)
  const taken = removeItem(inv2, 'neon', 5)
  assert.deepEqual(
    taken.map((t) => t.q),
    [0.9, 0.6],
  )
  assert.equal(countOf(inv2, 'neon'), 4)
  assert.equal(removeItem(inv2, 'neon', 99), null)
  addItem(inv2, 'aroma', 2)
  addItem(inv2, 'package', 1)
  const gone = confiscate(inv2)
  assert.ok(gone.every((s) => isIllegal(s.id)))
  assert.deepEqual(
    inv2.map((s) => s.id),
    ['aroma'],
  )
})

test('Wirtschaft: Preis nach Qualität und Bezirk, Sättigung und Erholung der Nachfrage', () => {
  const s = fresh()
  const low = econ.streetPrice(s, 'projects', 'neon', 0.3)
  const high = econ.streetPrice(s, 'projects', 'neon', 0.95)
  const rich = econ.streetPrice(s, 'hills', 'neon', 0.95)
  assert.ok(high > low && rich > high, `${low} < ${high} < ${rich}`)
  addItem(s.inventory, 'neon', 30, 0.8)
  const cash0 = s.player.cash
  let sold = 0
  for (let n = 0; n < 30; n++) if (econ.sellToCustomer(s, 'entertainment', 22, 0).ok) sold++
  assert.equal(sold, 30) // roll 0 = kauft immer
  assert.ok(s.player.cash > cash0)
  const sat = econ.marketOf(s, 'entertainment').demand
  assert.ok(sat < 0.2, `Nachfrage gesättigt: ${sat}`)
  assert.ok(
    econ.streetPrice(s, 'entertainment', 'neon', 0.8) <
      econ.streetPrice(s, 'downtown', 'neon', 0.8),
  )
  econ.tickMarket(s, 600)
  assert.ok(econ.marketOf(s, 'entertainment').demand > sat + 0.5)
  // ohne Ware kein Verkauf, abgelehnt bei hohem Wurf
  assert.equal(econ.sellToCustomer(s, 'downtown', 12, 0).reason, 'nothing')
  addItem(s.inventory, 'neon', 1, 0.5)
  assert.equal(econ.sellToCustomer(s, 'downtown', 12, 0.99).reason, 'refused')
})

test('Händler: Geld, Ruf, Geräte nur einmal, Munition nur mit Waffe, Weste, Gewicht', () => {
  const s = fresh()
  s.player.cash = 10000
  assert.equal(econ.buyFromVendor(s, 'pawn', 'ammo-9mm').ok, false)
  assert.equal(econ.buyFromVendor(s, 'pawn', 'pistol').ok, true)
  assert.equal(s.arsenal.mag.pistol, WEAPONS.pistol.mag)
  assert.equal(econ.buyFromVendor(s, 'pawn', 'pistol').ok, false)
  assert.equal(econ.buyFromVendor(s, 'pawn', 'ammo-9mm', 2).ok, true)
  assert.equal(s.arsenal.ammo['9mm'], 60)
  assert.match(econ.buyFromVendor(s, 'pawn', 'smg').error, /Ruf/)
  assert.equal(econ.buyFromVendor(s, 'pawn', 'vest').ok, true)
  assert.equal(s.player.armor, 100)
  assert.equal(econ.buyFromVendor(s, 'wholesale', 'mixer').ok, true)
  assert.equal(s.production.owned.mixer, true)
  assert.equal(econ.buyFromVendor(s, 'wholesale', 'mixer').ok, false)
  assert.equal(econ.buyFromVendor(s, 'pawn', 'powder').ok, false) // falscher Händler
  const before = s.player.cash
  assert.equal(econ.buyFromVendor(s, 'wholesale', 'powder', 200).ok, false) // zu schwer
  assert.equal(s.player.cash, before)
  assert.equal(countOf(s.inventory, 'powder'), 0)
  s.player.cash = 5
  assert.equal(econ.buyFromVendor(s, 'wholesale', 'powder').error, 'Nicht genug Bargeld')
  // Autos: Wert nach Zustand, Polizeiwagen bringt wenig, teure Autos länger aufbrechen
  assert.ok(econ.carSellPrice('sports', 1) > econ.carSellPrice('sports', 0.4))
  assert.ok(econ.carSellPrice('police', 1) < econ.carSellPrice('sedan', 1))
  assert.ok(econ.breakInTime('sports') > econ.breakInTime('compact'))
  assert.equal(econ.repairPrice('sedan', 1), 0)
})

test('Produktion: Rezept prüfen, Qualität aus dem Geschicklichkeitsspiel, Reifen über Spielzeit, Verpacken', () => {
  const s = fresh()
  assert.match(prod.canMix(s, 'neon').error, /Mischstation/)
  s.production.owned.mixer = true
  assert.match(prod.canMix(s, 'neon').error, /fehlt/)
  for (const [id, n] of Object.entries(prod.RECIPES.neon.inputs)) addItem(s.inventory, id, n * 2)
  assert.ok(prod.skillQuality(0.5) > prod.skillQuality(0.8))
  const good = prod.startMix(s, 'neon', 0.5)
  assert.ok(good.ok && good.q > 0.8)
  assert.equal(countOf(s.inventory, 'powder'), 2) // Zutaten verbraucht
  assert.match(prod.canMix(s, 'neon').error, /belegt/)
  assert.equal(prod.collect(s).ok, false)
  s.clock.minute += prod.RECIPES.neon.minutes
  if (s.clock.minute >= 1440) {
    s.clock.minute -= 1440
    s.clock.day++
  }
  assert.equal(prod.jobProgress(s), 1)
  const got = prod.collect(s)
  assert.ok(got.ok)
  assert.equal(countOf(s.inventory, 'bulk-neon'), prod.RECIPES.neon.units)
  assert.equal(prod.packAll(s).ok, false) // kein Verpackungstisch
  s.production.owned.packer = true
  assert.equal(prod.packAll(s).units, prod.RECIPES.neon.units)
  assert.equal(countOf(s.inventory, 'neon'), prod.RECIPES.neon.units)
  assert.ok(Math.abs(bestProduct(s.inventory).q - Math.round(good.q * 20) / 20) < 1e-9)
  // schlechtes Timing → schlechtere Ware
  const bad = prod.startMix(s, 'neon', 0.98)
  assert.ok(bad.ok && bad.q < good.q - 0.3)
  // Blue Static braucht Ruf
  assert.match(
    prod.canMix({ ...s, production: { owned: { mixer: true }, job: null } }, 'static').error,
    /Ruf/,
  )
})

test('Waffen: Nachladen aus dem Vorrat, Treffer auf das nächste Ziel, Wände halten Kugeln auf', () => {
  const ars = createArsenal()
  ars.owned.push('pistol')
  ars.ammo['9mm'] = 20
  ars.mag.pistol = 3
  assert.equal(reload(ars, 'pistol'), 9)
  assert.equal(ars.mag.pistol, 12)
  assert.equal(ars.ammo['9mm'], 11)
  assert.equal(reload(ars, 'pistol'), 0)
  const world = createCollisionWorld()
  world.add({ x0: 9, z0: -5, x1: 10, z1: 5, h: 4, tag: 'building' })
  world.add({ x0: 4, z0: -5, x1: 4.5, z1: 5, h: 0.6, tag: 'hedge' }) // niedrig: blockiert nicht
  const targets = [
    { x: 6, z: 0.2, r: 0.4, ref: 'near' },
    { x: 8, z: 0, r: 0.4, ref: 'far' },
    { x: 14, z: 0, r: 0.4, ref: 'behindWall' },
  ]
  const none = () => 0.5
  const [hit] = fireShot('pistol', 0, 0, 1, 0, targets, world, none)
  assert.equal(hit.hit.ref, 'near')
  const [wall] = fireShot('pistol', 0, 0, 1, 0, [targets[2]], world, none)
  assert.equal(wall.hit, null)
  assert.ok(Math.abs(wall.x - 9) < 1e-6, `Einschlag an der Wand: ${wall.x}`)
  // Sichtlinie schaut über ein geparktes Auto (1,5 m), die Kugel bleibt daran hängen
  const lot = createCollisionWorld()
  lot.add({ x0: 2, z0: -1, x1: 6, z1: 1, h: 1.5, tag: 'parked' })
  assert.ok(lot.raycast(0, 0, 10, 0) < 10)
  assert.equal(lot.raycast(0, 0, 10, 0, 1.6), Infinity)
  const pellets = fireShot('shotgun', 0, 0, 1, 0, targets, world, Math.random)
  assert.equal(pellets.length, WEAPONS.shotgun.pellets)
  // Sichtlinie in der echten Stadt: durch ein Gebäude hindurch blockiert, entlang der Straße frei
  const col = buildCollision(city)
  const cell = city.get(4, 4)
  const b = cell.buildings[0]
  const cx = (b.x0 + b.x1) / 2
  const cz = (b.z0 + b.z1) / 2
  assert.ok(col.raycast(cx - 40, cz, cx + 40, cz) < 80)
  assert.equal(col.raycast(4 * 64 + 1, 3 * 64 + 20, 4 * 64 + 1, 3 * 64 + 44), Infinity)
})

test('Fahndung: Zeugen melden verzögert, ausgeschaltete Zeugen gar nicht, Abhängen außerhalb des Suchradius', () => {
  const w = wantedMod.createWanted()
  const witness = { alive: true }
  wantedMod.queueReport(w, 'assault', 0, 0, 2, witness)
  wantedMod.queueReport(w, 'assault', 0, 0, 2, witness) // doppelt → einmal
  assert.equal(w.reports.length, 1)
  wantedMod.tickWanted(w, 1, { px: 0, pz: 0, seen: false, alive: (p) => p.alive })
  assert.equal(w.level, 0)
  wantedMod.tickWanted(w, 1.5, { px: 0, pz: 0, seen: false, alive: (p) => p.alive })
  assert.equal(w.level, 1)
  const w2 = wantedMod.createWanted()
  const dead = { alive: false }
  wantedMod.queueReport(w2, 'homicide', 0, 0, 1, dead)
  wantedMod.tickWanted(w2, 2, { px: 0, pz: 0, alive: (p) => p.alive })
  assert.equal(w2.level, 0)
  // Eskalation und Mindeststufen
  const w3 = wantedMod.createWanted()
  wantedMod.commitCrime(w3, 'copDown', 10, 10)
  assert.equal(w3.level, 4)
  wantedMod.commitCrime(w3, 'copDown', 10, 10)
  assert.equal(w3.level, 5)
  // Abhängen: weit weg ohne Sichtkontakt geht schneller als im Suchradius
  const time = (px) => {
    const w4 = wantedMod.createWanted()
    wantedMod.commitCrime(w4, 'robbery', 0, 0)
    let t = 0
    while (w4.level > 0 && t < 200) {
      wantedMod.tickWanted(w4, 0.5, { px, pz: 0, seen: false })
      t += 0.5
    }
    return t
  }
  const outside = time(300)
  const inside = time(10)
  assert.ok(outside < inside, `außerhalb ${outside} s < innerhalb ${inside} s`)
  // gesehen → Uhr steht
  const w5 = wantedMod.createWanted()
  wantedMod.commitCrime(w5, 'robbery', 0, 0)
  for (let n = 0; n < 200; n++) wantedMod.tickWanted(w5, 0.5, { px: 300, pz: 0, seen: true })
  assert.equal(w5.level, 2)
})

test('Festnahme: gedeckelte Strafe, illegale Ware und illegale Waffen weg, legale bleiben', () => {
  const s = fresh()
  s.player.cash = 100000
  addItem(s.inventory, 'neon', 5, 0.7)
  addItem(s.inventory, 'powder', 4)
  s.arsenal.owned.push('pistol', 'smg')
  s.arsenal.current = 'smg'
  const r = wantedMod.applyBusted(s)
  assert.equal(r.fine, 5000)
  assert.equal(s.player.cash, 95000)
  assert.deepEqual(
    s.inventory.map((x) => x.id),
    ['powder'],
  )
  assert.deepEqual(r.weapons, ['smg'])
  assert.ok(s.arsenal.owned.includes('pistol'))
  assert.equal(s.arsenal.current, 'fists')
  assert.equal(wantedMod.bustedFine(50), 50) // nie mehr als vorhanden
})

/** Welt für die KI aus der echten Stadt */
function aiWorld(col) {
  return {
    collide: (x, z, r, out) => col.resolveCircle(x, z, r, out),
    collideCar: (x, z, r, out) => col.resolveCircle(x, z, r, out),
    raycast: (a, b, c, d) => col.raycast(a, b, c, d),
  }
}

test('Polizei: erscheint nie neben dem Spieler oder im Bild, fährt über das Straßenraster zum Ziel', () => {
  const rng = createRng(5)
  const view = { x0: 200, z0: 200, x1: 330, z1: 330 }
  for (let n = 0; n < 50; n++) {
    const node = pickSpawnNode(260, 260, view, rng)
    if (!node) continue
    const x = node[0] * 64
    const z = node[1] * 64
    assert.ok(Math.hypot(x - 260, z - 260) >= 120)
    assert.ok(!(x > view.x0 - 12 && x < view.x1 + 12 && z > view.z0 - 12 && z < view.z1 + 12))
  }
  const path = roadPath([0, 0], [3, 2], true)
  assert.deepEqual(path, [
    [1, 0],
    [2, 0],
    [3, 0],
    [3, 1],
    [3, 2],
  ])
  assert.deepEqual(nearestNode(130, 250), [2, 4])
  // Fahrt durch die Stadt zu einer bekannten Position (Spieler versteckt → keine Sicht, nur Wegsuche)
  const col = buildCollision(city)
  const forces = createForces({ rng: createRng(9) })
  const car = forces.spawnCar(1, 1, { crew: 2 })
  const w = wantedMod.createWanted()
  wantedMod.commitCrime(w, 'assault', 5 * 64, 4 * 64 + 2)
  const ctx = {
    player: { x: 5 * 64, z: 4 * 64 + 2, vx: 0, vz: 0, speed: 0, onFoot: true, hidden: true },
    wanted: w,
    world: aiWorld(col),
    view: null,
    focus: { x: 5 * 64, z: 4 * 64 },
  }
  let t = 0
  while (t < 60 && car.mode !== 'parked') {
    forces.step(0.05, ctx)
    t += 0.05
  }
  assert.equal(
    car.mode,
    'parked',
    `Wagen nach ${t.toFixed(1)} s bei ${car.x.toFixed(0)},${car.z.toFixed(0)}`,
  )
  assert.ok(Math.hypot(car.x - 5 * 64, car.z - 4 * 64) < 25)
  assert.equal(forces.units.length, 2) // Besatzung ausgestiegen
})

test('Polizei zu Fuß: nimmt bei einem Stern fest, schießt ab drei Sternen; Gangster verteidigen ihren Posten', () => {
  const col = buildCollision(city)
  const px = 4 * 64 + 1.5
  const pz = 3 * 64 + 30
  const run = (level, steps = 200) => {
    const forces = createForces({ rng: createRng(3) })
    forces.spawnUnit('police', px, pz + 8)
    const w = wantedMod.createWanted()
    w.level = level
    w.lastSeen = { x: px, z: pz }
    const ctx = {
      player: { x: px, z: pz, vx: 0, vz: 0, speed: 0, onFoot: true },
      wanted: w,
      world: aiWorld(col),
      view: null,
      focus: { x: px, z: pz },
    }
    let arrest = false
    let shots = 0
    let seen = false
    for (let n = 0; n < steps; n++) {
      const r = forces.step(0.05, ctx)
      arrest ||= r.arrest
      seen ||= r.seen
      shots += r.events.filter((e) => e.type === 'shot').length
    }
    return { arrest, shots, seen, unit: forces.units[0] }
  }
  const one = run(1)
  assert.ok(one.seen && one.arrest && one.shots === 0)
  const three = run(3)
  assert.ok(three.shots > 0 && three.unit.aim)
  // Gangster: ruhig, bis der Spieler nahe kommt
  const forces = createForces({ rng: createRng(4) })
  const g = forces.spawnUnit('thug', px, pz + 40, { group: 'm1' })
  const w = wantedMod.createWanted()
  const ctx = {
    player: { x: px, z: pz, vx: 0, vz: 0, speed: 0, onFoot: true },
    wanted: w,
    world: aiWorld(col),
    view: null,
    focus: { x: px, z: pz },
  }
  for (let n = 0; n < 40; n++) forces.step(0.05, ctx)
  assert.equal(g.mode, 'guard')
  ctx.player.z = pz + 30
  for (let n = 0; n < 40; n++) forces.step(0.05, ctx)
  assert.equal(g.mode, 'fight')
  assert.equal(forces.damageUnit(g, 500), true)
  assert.equal(g.mode, 'dead')
})

test('Aufträge: Angebote deterministisch, Kurierfahrt, Bestellung, Kundschaft, Zeitlimit', () => {
  const s = fresh()
  const a = missions.refreshOffers(s, city).map((o) => o.id + o.kind + o.reward)
  const b = missions.refreshOffers(s, city).map((o) => o.id + o.kind + o.reward)
  assert.deepEqual(a, b)
  assert.equal(a.length, 3)
  // Kurierfahrt
  const delivery = missions.MISSION_TYPES.delivery.make(createRng(1), city, s)
  s.missions.offers = [
    { id: 'd1', kind: 'delivery', title: 'Kurierfahrt', icon: '', giver: 'x', ...delivery },
  ]
  assert.ok(missions.acceptOffer(s, 'd1').ok)
  assert.equal(missions.acceptOffer(s, 'd1').ok, false)
  assert.ok(missions.missionTarget(s.missions.active).label.includes('abholen'))
  missions.missionEvent(s, { type: 'arrive' })
  assert.equal(countOf(s.inventory, 'package'), 1)
  const cash = s.player.cash
  const done = missions.missionEvent(s, { type: 'arrive' })
  assert.ok(done.done)
  assert.equal(s.player.cash, cash + delivery.reward)
  assert.equal(countOf(s.inventory, 'package'), 0)
  assert.equal(s.missions.active, null)
  // Bestellung: falsches Auto → Hinweis, richtiges → fertig und Auto abgeben
  const order = missions.MISSION_TYPES.carOrder.make(createRng(2), city, s)
  s.missions.offers = [
    { id: 'c1', kind: 'carOrder', title: 'Bestellung', icon: '', giver: 'x', ...order },
  ]
  missions.acceptOffer(s, 'c1')
  const wrong = order.data.type === 'van' ? 'sedan' : 'van'
  assert.ok(missions.missionEvent(s, { type: 'arrive', vehicle: { type: wrong, cond: 1 } }).note)
  assert.ok(
    missions.missionEvent(s, { type: 'arrive', vehicle: { type: order.data.type, cond: 0.1 } })
      .note,
  )
  const ok = missions.missionEvent(s, {
    type: 'arrive',
    vehicle: { type: order.data.type, cond: 1 },
  })
  assert.ok(ok.done && ok.consumeVehicle)
  // Kundschaft
  const dealing = missions.MISSION_TYPES.dealing.make(createRng(3), city, s)
  s.missions.offers = [
    { id: 'k1', kind: 'dealing', title: 'Kundschaft', icon: '', giver: 'x', ...dealing },
  ]
  missions.acceptOffer(s, 'k1')
  for (let n = 0; n < dealing.data.n - 1; n++)
    assert.ok(missions.missionEvent(s, { type: 'sale', district: dealing.data.district }).progress)
  assert.equal(missions.missionEvent(s, { type: 'sale', district: 'nowhere' }), null)
  assert.ok(missions.missionEvent(s, { type: 'sale', district: dealing.data.district }).done)
  // Zeitlimit
  s.missions.offers = [
    { id: 'd2', kind: 'delivery', title: 'Kurierfahrt', icon: '', giver: 'x', ...delivery },
  ]
  missions.acceptOffer(s, 'd2')
  s.clock.day += 2
  const late = missions.missionEvent(s, { type: 'tick' })
  assert.match(late.fail, /spät/)
  assert.equal(s.missions.failed, 1)
  // Überfall-Abklingzeit
  assert.ok(missions.canRob(s, 'b1'))
  missions.markRobbed(s, 'b1')
  assert.equal(missions.canRob(s, 'b1'), false)
  s.clock.day += missions.ROB_COOLDOWN_DAYS
  assert.ok(missions.canRob(s, 'b1'))
})

test('Spielstand: Unterwelt-Daten überleben Speichern/Laden, Version 1 wird migriert, Unsinn repariert', () => {
  const s = fresh()
  s.player.rep = 12.5
  addItem(s.inventory, 'velvet', 7, 0.85)
  s.arsenal.owned.push('pistol')
  s.arsenal.mag.pistol = 5
  s.arsenal.ammo['9mm'] = 44
  s.arsenal.current = 'pistol'
  s.production.owned.mixer = true
  s.production.job = { recipe: 'neon', q: 0.7, start: 1500, minutes: 90 }
  s.market.downtown = { demand: 0.4 }
  s.robbed.b7 = 3
  s.vehicles.push({ id: 'pk:x', type: 'sedan', paint: 3, x: 100, z: 100, yaw: 0, cond: 0.42 })
  const delivery = missions.MISSION_TYPES.delivery.make(createRng(1), city, s)
  s.missions.offers = [
    { id: 'd1', kind: 'delivery', title: 'Kurierfahrt', icon: '', giver: 'x', ...delivery },
  ]
  missions.acceptOffer(s, 'd1')
  const back = loadSave(serialize(s), city).state
  assert.equal(back.player.rep, 12.5)
  assert.deepEqual(back.inventory, [{ id: 'velvet', n: 7, q: 0.85 }])
  assert.equal(back.arsenal.current, 'pistol')
  assert.equal(back.arsenal.mag.pistol, 5)
  assert.equal(back.arsenal.ammo['9mm'], 44)
  assert.deepEqual(back.production.job, s.production.job)
  assert.equal(back.market.downtown.demand, 0.4)
  assert.equal(back.robbed.b7, 3)
  assert.equal(back.vehicles[0].cond, 0.42)
  assert.equal(back.missions.active.kind, 'delivery')
  // Version 1 (vor Milestone 3) → Standardwerte
  const old = { ...serialize(fresh()), version: 1 }
  for (const k of ['inventory', 'arsenal', 'production', 'market', 'missions', 'robbed'])
    delete old[k]
  const migrated = loadSave(old, city).state
  assert.deepEqual(migrated.arsenal.owned, ['fists'])
  assert.deepEqual(migrated.inventory, [])
  // Unsinn
  const bad = serialize(fresh())
  bad.inventory = [
    { id: 'gold', n: 5 },
    { id: 'neon', n: -2 },
    { id: 'neon', n: 3, q: 7 },
  ]
  bad.arsenal = {
    owned: ['rocket', 'pistol'],
    current: 'rocket',
    mag: { pistol: 999 },
    ammo: { '9mm': -5 },
  }
  bad.missions = { active: { kind: 'heist', data: {} } }
  const fixed = loadSave(bad, city).state
  assert.deepEqual(fixed.inventory, [{ id: 'neon', n: 3, q: 1 }])
  assert.deepEqual(fixed.arsenal.owned, ['fists', 'pistol'])
  assert.equal(fixed.arsenal.current, 'fists')
  assert.equal(fixed.arsenal.mag.pistol, WEAPONS.pistol.mag)
  assert.equal(fixed.arsenal.ammo['9mm'], 0)
  assert.equal(fixed.missions.active, null)
  assert.ok(ITEMS.package && isIllegal('package'))
})
