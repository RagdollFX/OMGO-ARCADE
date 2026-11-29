// Tests für das Itemsystem von OMGO CRAWLER (Daten, Pools, Werte, Freischaltungen, Pakte, Sonderräume)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRng, FLOOR, generateDungeon, isWall, WALL } from '../../src/components/arcade/games/omgo-crawler/dungeon.js'
import { MELEE, PLAYER, SWING } from '../../src/components/arcade/games/omgo-crawler/config.js'
import {
  activeSets, AMPULLE_COLORS, AMPULLEN, assignAmpullen, computeStats, createPools, depthFactor, FILLER_ITEM, isUnlocked, ITEM_IDS, ITEMS, newlyUnlocked, pactChance, pactPrice, POOLS, SETS, SET_SIZE, STAT_CAPS, UNLOCK_STATS, unlockedItems,
} from '../../src/components/arcade/games/omgo-crawler/items.js'

const BASE = { speed: PLAYER.speed, dashCooldown: PLAYER.dashCooldown, comboWindow: SWING.comboWindow }
const KNOWN_EFFECTS = new Set([
  'dashKnock', 'bleed', 'limbBomb', 'chainBlast', 'bounty', 'hook', 'lightning', 'thorns', 'slideCut', 'dashCut', 'ghostArm', 'bile', 'gluttony', 'ammoDrops', 'execute', 'skullStun',
  'revive', 'bloodMoon', 'fearGore', 'timeClot', 'reroll', 'grinder', 'bell', 'rage', 'corpseBomb', 'grapple', 'toothLuck', 'keyring', 'milkTooth', 'bossBane', 'fullCrates', 'candle',
  'shockwave', 'globMagnet', 'blastProof', 'carrion',
])

test('jedes Item ist vollständig beschrieben', () => {
  assert.equal(ITEM_IDS.length, 42)
  for (const [id, it] of Object.entries(ITEMS)) {
    assert.equal(it.id, id)
    assert.ok(it.name && it.short && it.desc, id)
    assert.ok(['passive', 'active', 'talisman'].includes(it.type), id)
    assert.ok(it.quality >= 0 && it.quality <= 4, id)
    assert.ok(it.icon?.shape && /^#[0-9a-f]{6}$/i.test(it.icon.color), id)
    for (const p of Object.keys(it.pools)) assert.ok(POOLS.includes(p), `${id}: Pool ${p}`)
    for (const e of it.effects) assert.ok(KNOWN_EFFECTS.has(e), `${id}: Effekt ${e}`)
    if (it.type === 'active') assert.ok(it.charge > 0 && it.effects.length === 1, id)
    if (it.unlock) assert.ok(UNLOCK_STATS.includes(it.unlock.stat) && it.unlock.min > 0, id)
    if (id !== FILLER_ITEM) assert.ok(Object.keys(it.pools).length > 0, `${id} kommt aus keinem Pool`)
  }
  for (const s of Object.values(SETS)) for (const e of s.effects) assert.ok(KNOWN_EFFECTS.has(e))
})

test('Startpool: 23 Items, 19 werden freigeschaltet', () => {
  assert.equal(unlockedItems({}).size, 23)
  const all = Object.fromEntries(UNLOCK_STATS.map((k) => [k, 1e6]))
  assert.equal(unlockedItems(all).size, 42)
  assert.ok(!isUnlocked(ITEMS.zuendkapseln, { severs: 499 }))
  assert.ok(isUnlocked(ITEMS.zuendkapseln, { severs: 500 }))
  assert.deepEqual(newlyUnlocked({ bestFloor: 2 }, { bestFloor: 4 }).sort(), ['rasierschuhe', 'schweres_schuhwerk'])
})

test('jede Wandlung ist mit Start- oder freischaltbaren Items erreichbar', () => {
  for (const [k, s] of Object.entries(SETS)) {
    const members = ITEM_IDS.filter((id) => ITEMS[id].type !== 'talisman' && ITEMS[id].tags.includes(s.tag))
    assert.ok(members.length >= SET_SIZE, `${k}: nur ${members.length} Items`)
  }
  assert.deepEqual(activeSets(['wetzstein', 'rostige_kerbe']), [])
  assert.deepEqual(activeSets(['wetzstein', 'rostige_kerbe', 'wetzstein', 'lederschuerze']), ['metzger'])
  // Talismane zählen nicht
  assert.deepEqual(activeSets(['bleigewicht', 'schaedelplatte', 'kerzenstummel']), [])
})

test('Werte: addieren, multiplizieren, Grenzen', () => {
  const axe = MELEE.axe
  const plain = computeStats(axe, BASE)
  assert.equal(plain.damage, axe.damage)
  assert.equal(plain.move, PLAYER.speed)
  const s = computeStats(axe, BASE, [ITEMS.wetzstein, ITEMS.bleigewicht, ITEMS.langer_stiel])
  assert.ok(Math.abs(s.damage - axe.damage * 1.12) < 1e-9)
  assert.ok(Math.abs(s.weight - axe.weight * 1.3) < 1e-9)
  assert.ok(Math.abs(s.range - (axe.range + 0.4)) < 1e-9)
  assert.ok(Math.abs(s.limbMult - (axe.limbMult + 0.3)) < 1e-9, 'Wetzstein-Bonus nur für Schneidwaffen')
  const pipe = computeStats(MELEE.pipe, BASE, [ITEMS.wetzstein])
  assert.equal(pipe.limbMult, MELEE.pipe.limbMult)
  // Grenzen
  const fast = computeStats(axe, BASE, Array(10).fill(ITEMS.sehnenwickel))
  assert.equal(fast.speed, axe.speed * STAT_CAPS.swing)
  const far = computeStats(axe, BASE, Array(10).fill(ITEMS.langer_stiel))
  assert.equal(far.range, axe.range + STAT_CAPS.rangeAdd)
  const dash = computeStats(axe, BASE, Array(10).fill(ITEMS.schweres_schuhwerk))
  assert.equal(dash.dodgeCost, STAT_CAPS.dodgeCostMin)
  // Lebensraub stapelt mit der Henkersaxt
  assert.equal(computeStats(MELEE.executioner, BASE, [ITEMS.blutegelglas]).lifesteal, MELEE.executioner.lifesteal + 3)
})

test('Pools: keine Doppelten, gesperrte Items fehlen, leerer Pool fällt zurück', () => {
  const pools = createPools(unlockedItems({}), 'cut')
  const rng = createRng(5)
  const seen = new Set()
  for (let i = 0; i < 40; i++) {
    const id = pools.draw('schatz', { floor: 3, rng })
    if (id === FILLER_ITEM) break
    assert.ok(!seen.has(id), `doppelt: ${id}`)
    assert.ok(isUnlocked(ITEMS[id], {}), `gesperrt gezogen: ${id}`)
    seen.add(id)
  }
  // schatz ist leer → Füll-Item
  assert.equal(pools.draw('schatz', { floor: 3, rng }), FILLER_ITEM)
  assert.equal(pools.draw('boss', { floor: 3, rng: () => 0.99, type: 'talisman' }), null)
})

test('Pools: aufgenommene Items verschwinden überall, Krämer-Items nur seltener', () => {
  const pools = createPools(new Set(ITEM_IDS), 'cut')
  assert.ok(pools.has('kraemer', 'wetzstein') && pools.has('schatz', 'wetzstein'))
  pools.seen('wetzstein', 'kraemer')
  assert.ok(pools.has('kraemer', 'wetzstein'), 'Krämer: nur Gewicht halbiert')
  pools.seen('wetzstein', 'schatz')
  assert.ok(!pools.has('schatz', 'wetzstein'))
  pools.take('wetzstein')
  for (const p of POOLS) assert.ok(!pools.has(p, 'wetzstein'))
})

test('Pools: starke Items tief unten häufiger, Waffenart verschiebt die Gewichte', () => {
  assert.ok(depthFactor(3, 1) < depthFactor(3, 6) && depthFactor(3, 6) < depthFactor(3, 11))
  assert.equal(depthFactor(1, 1), 1)
  const count = (kind, floor) => {
    let n = 0
    for (let s = 0; s < 400; s++) {
      const id = createPools(new Set(ITEM_IDS), kind).draw('schatz', { floor, rng: createRng(s) })
      if (ITEMS[id].quality >= 3) n++
    }
    return n
  }
  assert.ok(count('cut', 12) > count('cut', 1))
  const tagged = (kind, tag) => {
    let n = 0
    for (let s = 0; s < 600; s++) if (ITEMS[createPools(new Set(ITEM_IDS), kind).draw('schatz', { floor: 5, rng: createRng(s) })].tags.includes(tag)) n++
    return n
  }
  assert.ok(tagged('blunt', 'wucht') > tagged('cut', 'wucht'))
})

test('Pakte: Chance, Ausschluss des Schreins, Preis', () => {
  assert.equal(pactChance({}).chance, 0)
  const hurt = pactChance({ eliteFloor: true, damaged: true })
  const clean = pactChance({ eliteFloor: true, damaged: false })
  assert.ok(clean.chance > hurt.chance)
  assert.ok(pactChance({ bossFloor: true, firstBoss: true, damaged: true }).chance > hurt.chance)
  assert.equal(pactChance({ bossFloor: true, pactsTaken: 1 }).shrine, 0, 'nach einem Blutpakt kein Schrein mehr')
  assert.ok(pactChance({ bossFloor: true, skipped: 2 }).shrine > pactChance({ bossFloor: true }).shrine)
  assert.deepEqual(pactPrice(ITEMS.zuendkapseln, 100), { hp: 20 })
  assert.deepEqual(pactPrice(ITEMS.blutmond, 100), { hp: 35 })
  assert.deepEqual(pactPrice(ITEMS.fresslust, 100), { hp: 10 }, 'schwache Items kosten weniger')
  assert.ok(pactPrice(ITEMS.blutmond, 40).teeth, 'Max-HP würde zu tief fallen')
  assert.ok(pactPrice(ITEMS.zuendkapseln, 30).teeth)
})

test('Ampullen: 6 Farben, pro Seed gleich, immer ein schlechter Effekt', () => {
  for (let s = 0; s < 200; s++) {
    const a = assignAmpullen(createRng(s))
    assert.deepEqual(Object.keys(a), AMPULLE_COLORS.map((c) => c.id))
    assert.equal(new Set(Object.values(a)).size, 6)
    assert.ok(Object.values(a).some((k) => !AMPULLEN[k].good))
    assert.deepEqual(a, assignAmpullen(createRng(s)))
  }
})

for (let floor = 1; floor <= 12; floor++) {
  test(`Ebene ${floor}: Sonderräume hängen an genau einem schmalen Gang`, () => {
    for (let seed = 1; seed <= 25; seed++) {
      const d = generateDungeon(seed * 613, floor)
      assert.equal(d.special.filter((r) => r.role === 'treasure').length, 1, 'immer eine Schatzkammer')
      for (const r of d.special) {
        assert.ok(!d.rooms.includes(r))
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) assert.equal(d.grid[y * d.w + x], FLOOR)
        // Tür sperren → der Raum ist vom Start aus nicht mehr erreichbar, der Rest schon
        const g = Uint8Array.from(d.grid)
        g[r.door.y * d.w + r.door.x] = WALL
        const dd = { ...d, grid: g }
        const reach = flood(dd, d.start.x, d.start.y)
        assert.ok(!reach.has(r.cy * d.w + r.cx), `${r.role} ist ohne Tür erreichbar (Seed ${seed})`)
        assert.ok(reach.has(d.exit.y * d.w + d.exit.x), 'Ausgang bleibt erreichbar')
        for (const s of r.slots) assert.equal(d.grid[s.y * d.w + s.x], FLOOR)
        // Tür grenzt an genau eine Verlies-Zelle
        const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => !isWall(d, r.door.x + dx, r.door.y + dy)).length
        assert.equal(n, 2, 'Tür: eine Zelle zum Raum/Gang, eine zum Verlies')
      }
      if (floor % 5) assert.equal(d.enemies.filter((e) => e.elite).length, 1, 'ein Elite-Gegner')
      else assert.ok(!d.enemies.some((e) => e.elite))
      for (const p of d.pactSpots) assert.equal(d.grid[p.y * d.w + p.x], FLOOR)
      const keys = d.pickups.filter((p) => p.type === 'key').length
      if (floor === 1) assert.equal(keys, 0)
    }
  })
}

function flood(d, sx, sy) {
  const seen = new Set([sy * d.w + sx])
  const q = [[sx, sy]]
  while (q.length) {
    const [x, y] = q.pop()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx
      const ny = y + dy
      const i = ny * d.w + nx
      if (isWall(d, nx, ny) || seen.has(i)) continue
      seen.add(i)
      q.push([nx, ny])
    }
  }
  return seen
}
