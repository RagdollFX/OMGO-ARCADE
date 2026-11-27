// Weitere Missionsarten (Milestone 5) – werden in MISSION_TYPES (shared/missions.js) eingetragen.
//
//   collect     Schutzgeld eintreiben: drei Läden in eigenen Gebieten abklappern
//   sabotage    Geschäft einer rivalisierenden Gang sabotieren (vor Ort kurz „arbeiten“); ihr Einfluss sinkt
//   lieutenant  Lieutenant einer KI-Gang mit Leibwächtern in ihrem Revier ausschalten
//   escort      Kontaktmann sicher von A nach B bringen – unterwegs droht ein Hinterhalt
//   convoy      Konvoi einer KI-Gang stoppen (Fahrzeug zusammenschießen, Besatzung ausschalten)
//   order       Produktionsauftrag: bestimmte Ware in Mindestqualität an einen Abnehmer liefern
// Jede Art: make (Angebot), target (aktuelles Ziel), stageText, onEvent; needsGang/rep schalten frei.
import { CITY } from './config.js'
import { DISTRICTS, cellDistrict } from './districts.js'
import { ITEMS } from './items.js'
import { removeItem } from './inventory.js'
import {
  TERRITORIES,
  TERRITORY_BY_ID,
  terrState,
  addInfluence,
  territoryAt,
} from './territories.js'
import { RIVAL_BY_ID, rivalOf } from './gangs.js'
import { NODES } from './roads.js'

const C = CITY.cell
const doorTarget = (b, label) => ({
  x: b.door.x + b.door.nx * 2.2,
  z: b.door.z + b.door.nz * 2.2,
  label,
})

function doorsIn(city, territoryIds, filter = () => true) {
  const out = []
  for (const id of territoryIds)
    for (const [i, j] of TERRITORY_BY_ID[id].cells) {
      const cell = city.get(i, j)
      if (!cell) continue
      for (const b of cell.buildings) if (b.door && !b.landmark && filter(b)) out.push(b)
    }
  return out
}
const pick = (rng, list) => list[Math.floor(rng() * list.length)]
const ownedBy = (state, gang) =>
  TERRITORIES.filter((t) => terrState(state, t.id).owner === gang).map((t) => t.id)
const hostileRivals = (state) =>
  Object.keys(RIVAL_BY_ID).filter((g) => state.gang?.alliance !== g && ownedBy(state, g).length)

export const EXTRA_MISSIONS = {
  collect: {
    title: 'Schutzgeld',
    icon: 'mdi-cash-register',
    rep: 10,
    needsGang: true,
    available: (state) => ownedBy(state, 'player').length > 0,
    make(rng, city, state) {
      const shops = doorsIn(city, ownedBy(state, 'player'), (b) => b.type === 'shops')
      const all = shops.length >= 3 ? shops : doorsIn(city, ownedBy(state, 'player'))
      const targets = []
      for (let n = 0; n < 3 && all.length; n++)
        targets.push(
          doorTarget(all.splice(Math.floor(rng() * all.length), 1)[0], `Laden ${n + 1}/3`),
        )
      return {
        text: 'Die Läden in deinem Revier sind mit dem Schutzgeld dran. Klapper sie ab – höflich, aber bestimmt.',
        reward: 450 + targets.length * 260,
        rep: 2,
        minutes: 360,
        data: { targets },
      }
    },
    target: (m) => m.data.targets[m.stage] ?? null,
    stageText: (m) => `Schutzgeld eintreiben: ${m.stage}/${m.data.targets.length}`,
    onEvent(m, ev) {
      if (ev.type !== 'arrive') return null
      m.stage++
      return m.stage >= m.data.targets.length
        ? { done: true }
        : { note: `Bezahlt. Noch ${m.data.targets.length - m.stage}.` }
    },
  },
  sabotage: {
    title: 'Sabotage',
    icon: 'mdi-fire-alert',
    rep: 12,
    needsGang: true,
    available: (state) => hostileRivals(state).length > 0,
    make(rng, city, state) {
      const gang = pick(rng, hostileRivals(state))
      const terr = pick(rng, ownedBy(state, gang))
      const b = pick(
        rng,
        doorsIn(city, [terr], (x) => x.type === 'shops' || x.type === 'warehouse').concat(
          doorsIn(city, [terr]),
        ),
      )
      return {
        text: `Die ${RIVAL_BY_ID[gang].name} waschen ihr Geld über einen Laden in ${TERRITORY_BY_ID[terr].name}. Leg ihn lahm – das kostet sie Einfluss.`,
        reward: 1400,
        rep: 4,
        minutes: 720,
        data: { gang, territory: terr, spot: doorTarget(b, 'Sabotageziel'), hold: 5 },
      }
    },
    target: (m) => m.data.spot,
    stageText: (m) => `Sabotiere das Geschäft der ${RIVAL_BY_ID[m.data.gang].name}`,
    onEvent(m, ev, state) {
      if (ev.type !== 'sabotaged') return null
      addInfluence(state, m.data.territory, m.data.gang, -15)
      const r = rivalOf(state, m.data.gang)
      r.relation = Math.max(-100, r.relation - 20)
      r.bank = Math.max(0, r.bank - 3000)
      return { done: true }
    },
  },
  lieutenant: {
    title: 'Lieutenant',
    icon: 'mdi-account-star',
    rep: 15,
    needsGang: true,
    available: (state) => hostileRivals(state).length > 0,
    make(rng, city, state) {
      const gang = pick(rng, hostileRivals(state))
      const terr = pick(rng, ownedBy(state, gang))
      const b = pick(rng, doorsIn(city, [terr]))
      const guards = 3 + Math.floor(rng() * 3)
      const names = ['„Razor“ Quinn', 'Sal Moretti', 'Jade Okoro', '„Brick“ Hanley', 'Nina Volk']
      const name = pick(rng, names)
      return {
        text: `${name} führt die Geschäfte der ${RIVAL_BY_ID[gang].name} in ${TERRITORY_BY_ID[terr].name}. Ohne ihn bricht dort ihr Einfluss ein.`,
        reward: 2200 + guards * 300,
        rep: 7,
        minutes: 720,
        data: {
          gang,
          territory: terr,
          spot: doorTarget(b, name),
          guards,
          name,
          spawned: false,
          down: false,
          rival: true,
        },
      }
    },
    target: (m) => (m.data.down ? null : m.data.spot),
    stageText: (m) => (m.stage === 0 ? `Finde ${m.data.name}` : `Schalte ${m.data.name} aus`),
    onEvent(m, ev, state) {
      if (ev.type === 'near' && m.stage === 0) {
        m.stage = 1
        rivalOf(state, m.data.gang).relation = -100
        return { spawn: true }
      }
      if (ev.type === 'targetDown') {
        m.data.down = true
        addInfluence(state, m.data.territory, m.data.gang, -20)
        return { done: true }
      }
      return null
    },
  },
  escort: {
    title: 'Eskorte',
    icon: 'mdi-shield-account',
    rep: 6,
    make(rng, city) {
      const all = doorsIn(
        city,
        TERRITORIES.map((t) => t.id),
        (b) => cellDistrict(Math.floor(b.door.x / C), Math.floor(b.door.z / C)) !== 'outskirts',
      )
      const a = pick(rng, all)
      let b = a
      for (let n = 0; n < 30 && Math.hypot(b.door.x - a.door.x, b.door.z - a.door.z) < 160; n++)
        b = pick(rng, all)
      const da = DISTRICTS[territoryAt(a.door.x, a.door.z)?.district ?? 'downtown']?.name
      const db = DISTRICTS[territoryAt(b.door.x, b.door.z)?.district ?? 'downtown']?.name
      return {
        text: `Ein Buchhalter mit heißen Unterlagen muss von ${da} nach ${db}. Er läuft – du passt auf. Es wird Ärger geben.`,
        reward: 900,
        rep: 4,
        minutes: 240,
        data: {
          pickup: doorTarget(a, 'Kontaktmann abholen'),
          drop: doorTarget(b, 'Kontaktmann abliefern'),
          ambushed: false,
        },
      }
    },
    target: (m) => (m.stage === 0 ? m.data.pickup : m.data.drop),
    stageText: (m) =>
      m.stage === 0 ? 'Hol den Kontaktmann ab' : 'Bring ihn sicher ans Ziel (zu Fuß)',
    onEvent(m, ev) {
      if (ev.type === 'arrive' && m.stage === 0) {
        m.stage = 1
        return { spawnVip: true, note: 'Er folgt dir. Halt die Augen offen.' }
      }
      if (ev.type === 'vipDown') return { fail: 'Der Kontaktmann hat es nicht geschafft.' }
      if (ev.type === 'arrive' && m.stage === 1)
        return ev.vipNear ? { done: true } : { note: 'Wo ist der Kontaktmann? Warte auf ihn.' }
      return null
    },
  },
  convoy: {
    title: 'Konvoi',
    icon: 'mdi-truck-fast',
    rep: 18,
    needsGang: true,
    available: (state) => hostileRivals(state).length > 0,
    make(rng, city, state) {
      const gang = pick(rng, hostileRivals(state))
      // Route über drei Kreuzungen quer durch die Stadt
      const route = []
      let gx = 1 + Math.floor(rng() * (NODES - 2))
      let gz = 1 + Math.floor(rng() * (NODES - 2))
      for (let n = 0; n < 4; n++) {
        route.push([gx, gz])
        if (n % 2) gx = Math.max(0, Math.min(NODES, gx + (rng() < 0.5 ? -3 : 3)))
        else gz = Math.max(0, Math.min(NODES, gz + (rng() < 0.5 ? -3 : 3)))
      }
      return {
        text: `Die ${RIVAL_BY_ID[gang].name} fahren Ware quer durch die Stadt. Stopp den Transporter und erledige die Besatzung.`,
        reward: 3200,
        rep: 6,
        minutes: 300,
        data: { gang, route, spawned: false, stopped: false, car: null },
      }
    },
    target: (m) =>
      m.data.pos ?? { x: m.data.route[0][0] * C, z: m.data.route[0][1] * C, label: 'Konvoi' },
    stageText: (m) =>
      m.data.stopped ? 'Erledige die Besatzung' : 'Stopp den Transporter (schießen)',
    onEvent(m, ev, state) {
      if (ev.type === 'convoyStopped') {
        m.data.stopped = true
        m.stage = 1
        rivalOf(state, m.data.gang).relation = -100
        return { note: 'Der Transporter steht – die Besatzung steigt aus!' }
      }
      if (ev.type === 'targetDown') return { done: true }
      return null
    },
  },
  order: {
    title: 'Großbestellung',
    icon: 'mdi-package-variant',
    rep: 8,
    make(rng, city) {
      const product = pick(rng, ['neon', 'neon', 'velvet', 'static'])
      const n = 10 + Math.floor(rng() * 11)
      const q = 0.5 + Math.floor(rng() * 4) * 0.1
      const b = pick(
        rng,
        doorsIn(
          city,
          TERRITORIES.map((t) => t.id),
          (x) => x.type === 'warehouse' || x.type === 'shops',
        ),
      )
      return {
        text: `Ein Abnehmer will ${n} Einheiten ${ITEMS[product].name}, mindestens ${Math.round(q * 100)} % Qualität. Zahlt weit über Straßenpreis.`,
        reward: Math.round(n * ITEMS[product].base * 1.9),
        rep: 3,
        minutes: 1440,
        data: { product, n, q, buyer: doorTarget(b, 'Abnehmer') },
      }
    },
    target: (m) => m.data.buyer,
    stageText: (m) =>
      `Liefere ${m.data.n}× ${ITEMS[m.data.product].name} (≥ ${Math.round(m.data.q * 100)} %)`,
    onEvent(m, ev, state) {
      if (ev.type !== 'arrive') return null
      const good = state.inventory.filter(
        (s) => s.id === m.data.product && (s.q ?? 0) >= m.data.q - 1e-9,
      )
      const have = good.reduce((a, s) => a + s.n, 0)
      if (have < m.data.n) return { note: `Zu wenig gute Ware: ${have}/${m.data.n}.` }
      let left = m.data.n
      for (const s of good.sort((a, b) => a.q - b.q)) {
        const k = Math.min(left, s.n)
        removeItem(state.inventory, s.id, k, s.q)
        left -= k
        if (!left) break
      }
      return { done: true }
    },
  },
}
