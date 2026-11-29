// OMGO CRAWLER: Spielanalyse – ein kompaktes, anonymes Protokoll je Run und die Auswertung vieler Runs.
// Ohne three.js und ohne Browser-APIs: läuft im Spiel, auf dem Arena-Server (Speichern) und im Bericht-Skript
// (scripts/crawler-report.mjs). Ziel: sehen, wo Spieler gut durchkommen und wo das Spiel nachgebessert werden muss.
//
// Ein Run enthält keine persönlichen Daten: nur eine zufällige Browser-ID (client), Seed, Waffe und je Ebene
// Zähler (Schaden je Quelle, Kills, Zeit, Items, Sonderräume, Wirtschaft) sowie das Ende (Ebene, Ursache).

export const TELEMETRY_VERSION = 1
export const MAX_FLOORS = 120
const MAX_LIST = 60

const inc = (obj, key, n = 1) => (obj[key] = (obj[key] ?? 0) + n)
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d

/** Quelle eines Treffers als kurzer Schlüssel: Gegnertyp (+ :elite/:spit), 'dornen', 'explosion' … */
export const enemySource = (e, kind = null) => `${e?.type ?? 'unbekannt'}${e?.elite ? ':elite' : ''}${kind ? `:${kind}` : ''}`

function newFloor(n, info = {}) {
  return {
    n,
    t: 0, // Sekunden Spielzeit auf der Ebene
    kills: {}, // Gegnertyp → Anzahl
    by: {}, // womit getötet (Waffen-ID, 'item', 'blutung' …) → Anzahl
    dmg: {}, // Quelle → Schaden am Spieler
    hits: {}, // Quelle → Anzahl Treffer
    hp: { start: info.hp ?? 0, end: 0, max: info.maxHp ?? 0 },
    rooms: Object.fromEntries((info.rooms ?? []).map((r) => [r, { e: 0, d: 0 }])), // Sonderraum → betreten/erledigt
    items: [], // genommen: { id, src }
    left: [], // liegen gelassen: { id, src }
    buys: 0,
    spent: 0,
    teeth: 0,
    keys: { got: 0, used: 0 },
    actives: {},
    ampullen: {},
    pact: null, // { kind: 'altar' | 'shrine', taken: [ids] }
    sets: [],
    revive: 0,
    def: {}, // Angriff (typ.angriff) → { p: pariert, b: geblockt, g: Deckung gebrochen, d: ausgewichen, h: getroffen }
    breaks: 0, // gebrochene Haltung (Gegner)
    exit: false,
  }
}
const DEF_KEY = { parry: 'p', block: 'b', guardbreak: 'g', dodge: 'd', hit: 'h' }

/**
 * Protokoll eines Runs.
 * @param meta { id, client, seed, weapon, unlocked, at }
 */
export function createRunLog(meta = {}) {
  const data = {
    v: TELEMETRY_VERSION,
    id: String(meta.id ?? randomId()),
    client: String(meta.client ?? 'anon'),
    at: meta.at ?? Date.now(),
    seed: meta.seed ?? 0,
    weapon: meta.weapon ?? 'axe',
    unlocked: meta.unlocked ?? 0,
    floors: [],
    end: null,
  }
  let cur = null
  const floor = () => cur
  return {
    data,
    floorStart(n, info = {}) {
      if (data.floors.length >= MAX_FLOORS) return
      cur = newFloor(n, info)
      data.floors.push(cur)
    },
    tick(dt) {
      if (cur) cur.t += dt
    },
    damage(source, amount) {
      if (!cur || !(amount > 0)) return
      inc(cur.dmg, source, amount)
      inc(cur.hits, source)
    },
    kill(type, by = 'unbekannt') {
      if (!cur) return
      inc(cur.kills, type)
      inc(cur.by, by)
    },
    /** Item-/Raum-Ereignisse aus itemsys.js */
    event(type, d = {}) {
      const f = floor()
      if (!f) return
      switch (type) {
        case 'item':
          if (f.items.length < MAX_LIST) f.items.push({ id: d.id, src: d.src ?? '?' })
          break
        case 'left':
          if (f.left.length < MAX_LIST) f.left.push({ id: d.id, src: d.src ?? '?' })
          break
        case 'buy':
          f.buys++
          f.spent += d.price ?? 0
          break
        case 'teeth':
          f.teeth += d.n ?? 1
          break
        case 'key':
          if (d.used) f.keys.used++
          else f.keys.got++
          break
        case 'active':
          inc(f.actives, d.id)
          break
        case 'ampulle':
          inc(f.ampullen, d.effect)
          break
        case 'set':
          f.sets.push(d.name)
          break
        case 'revive':
          f.revive++
          break
        case 'defense': {
          const k = DEF_KEY[d.result]
          if (!k || !d.atk) break
          const r = (f.def[d.atk] ??= { p: 0, b: 0, g: 0, d: 0, h: 0 })
          r[k]++
          break
        }
        case 'posture':
          f.breaks++
          break
        case 'pactOffer':
          f.pact = { kind: d.kind, taken: [] }
          break
        case 'pact':
          if (f.pact) f.pact.taken.push(d.id)
          break
        case 'room': {
          const r = (f.rooms[d.role] ??= { e: 0, d: 0 })
          if (d.state === 'entered') r.e = 1
          if (d.state === 'done') r.d = r.e = 1
          break
        }
      }
    },
    floorEnd({ hp = 0, maxHp = 0, exit = false } = {}) {
      if (!cur) return
      cur.hp.end = Math.round(hp)
      cur.hp.max = Math.round(maxHp)
      cur.exit = exit
      cur.t = round(cur.t, 1)
      for (const k of Object.keys(cur.dmg)) cur.dmg[k] = Math.round(cur.dmg[k])
      cur = null
    },
    /** Ende: reason 'death' | 'quit', cause = Quelle des letzten Treffers */
    finish(end) {
      if (cur) this.floorEnd({ hp: end.hp ?? 0, maxHp: end.maxHp ?? 0, exit: false })
      data.end = {
        reason: end.reason ?? 'death',
        floor: end.floor ?? data.floors.length,
        score: end.score ?? 0,
        time: Math.round(end.time ?? 0),
        cause: end.cause ?? null,
        items: (end.items ?? []).slice(0, MAX_LIST),
        sets: end.sets ?? [],
        kills: end.kills ?? 0,
        severs: end.severs ?? 0,
        decaps: end.decaps ?? 0,
        explodes: end.explodes ?? 0,
      }
      return data
    },
  }
}

export function randomId() {
  const c = globalThis.crypto
  if (c?.randomUUID) return c.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

// ---------- Prüfen (Server) ----------
const KEY_RE = /^[a-z0-9_:.-]{1,40}$/i
const num = (v, max = 1e9) => (Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0)
const str = (v, max = 40) => (typeof v === 'string' ? v.slice(0, max) : '')
const counts = (o, max = 1e7) => {
  const out = {}
  if (!o || typeof o !== 'object') return out
  for (const [k, v] of Object.entries(o).slice(0, 60)) if (KEY_RE.test(k)) out[k] = num(v, max)
  return out
}
const idList = (a) => (Array.isArray(a) ? a.slice(0, MAX_LIST).map((x) => ({ id: str(x?.id), src: str(x?.src, 20) })).filter((x) => KEY_RE.test(x.id)) : [])

/** Ein von außen kommendes Protokoll bereinigen; null, wenn es nicht passt. */
export function sanitizeRun(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== TELEMETRY_VERSION || !Array.isArray(raw.floors) || !raw.end) return null
  const id = str(raw.id, 64)
  if (!/^[a-z0-9-]{6,64}$/i.test(id)) return null
  const floors = raw.floors.slice(0, MAX_FLOORS).map((f) => ({
    n: num(f?.n, 10000),
    t: num(f?.t, 1e5),
    kills: counts(f?.kills),
    by: counts(f?.by),
    dmg: counts(f?.dmg),
    hits: counts(f?.hits),
    hp: { start: num(f?.hp?.start, 1e4), end: num(f?.hp?.end, 1e4), max: num(f?.hp?.max, 1e4) },
    rooms: Object.fromEntries(Object.entries(f?.rooms ?? {}).filter(([k]) => KEY_RE.test(k)).slice(0, 12).map(([k, r]) => [k, { e: r?.e ? 1 : 0, d: r?.d ? 1 : 0 }])),
    items: idList(f?.items),
    left: idList(f?.left),
    buys: num(f?.buys, 1e4),
    spent: num(f?.spent, 1e6),
    teeth: num(f?.teeth, 1e6),
    keys: { got: num(f?.keys?.got, 1e4), used: num(f?.keys?.used, 1e4) },
    actives: counts(f?.actives, 1e4),
    ampullen: counts(f?.ampullen, 1e4),
    pact: f?.pact && typeof f.pact === 'object' ? { kind: f.pact.kind === 'shrine' ? 'shrine' : 'altar', taken: (Array.isArray(f.pact.taken) ? f.pact.taken : []).slice(0, 5).map((x) => str(x)).filter((x) => KEY_RE.test(x)) } : null,
    sets: (Array.isArray(f?.sets) ? f.sets : []).slice(0, 6).map((x) => str(x, 20)),
    revive: num(f?.revive, 10),
    def: Object.fromEntries(
      Object.entries(f?.def ?? {})
        .filter(([k]) => KEY_RE.test(k))
        .slice(0, 40)
        .map(([k, r]) => [k, { p: num(r?.p, 1e4), b: num(r?.b, 1e4), g: num(r?.g, 1e4), d: num(r?.d, 1e4), h: num(r?.h, 1e4) }]),
    ),
    breaks: num(f?.breaks, 1e4),
    exit: !!f?.exit,
  }))
  const e = raw.end
  return {
    v: TELEMETRY_VERSION,
    id,
    client: str(raw.client, 64),
    at: num(raw.at, 1e14),
    seed: num(raw.seed, 2 ** 32),
    weapon: KEY_RE.test(str(raw.weapon)) ? str(raw.weapon) : 'axe',
    unlocked: num(raw.unlocked, 1000),
    floors,
    end: {
      reason: e.reason === 'quit' ? 'quit' : 'death',
      floor: num(e.floor, 10000),
      score: num(e.score, 1e10),
      time: num(e.time, 1e6),
      cause: KEY_RE.test(str(e.cause)) ? str(e.cause) : null,
      items: (Array.isArray(e.items) ? e.items : []).slice(0, MAX_LIST).map((x) => str(x)).filter((x) => KEY_RE.test(x)),
      sets: (Array.isArray(e.sets) ? e.sets : []).slice(0, 6).map((x) => str(x, 20)),
      kills: num(e.kills, 1e6),
      severs: num(e.severs, 1e6),
      decaps: num(e.decaps, 1e6),
      explodes: num(e.explodes, 1e6),
    },
  }
}

// ---------- Auswertung ----------
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0)
const median = (a) => {
  if (!a.length) return 0
  const s = [...a].sort((x, y) => x - y)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const pct = (a, b) => (b ? a / b : 0)

/**
 * Viele Runs auswerten.
 * @param runs  Protokolle (sanitizeRun-Format)
 * @param names optional { items: id → Name, enemies: type → Name }
 */
export function analyzeRuns(runs, names = {}) {
  runs = runs.filter((r) => r?.end && Array.isArray(r.floors))
  const out = { runs: runs.length, players: new Set(runs.map((r) => r.client)).size, hints: [] }
  if (!runs.length) return out
  const deaths = runs.filter((r) => r.end.reason === 'death')
  const finalFloors = runs.map((r) => r.end.floor)
  out.floor = { avg: round(avg(finalFloors)), median: median(finalFloors), max: Math.max(...finalFloors) }
  out.time = { avg: Math.round(avg(runs.map((r) => r.end.time))) }
  out.quits = runs.length - deaths.length

  // Überleben je Ebene: erreicht, gestorben, Todesrate
  const maxFloor = Math.max(...finalFloors)
  out.byFloor = []
  for (let n = 1; n <= Math.min(maxFloor, 60); n++) {
    const visits = runs.flatMap((r) => r.floors.filter((f) => f.n === n))
    const reached = runs.filter((r) => r.end.floor >= n).length
    const died = deaths.filter((r) => r.end.floor === n).length
    const causes = {}
    for (const r of deaths) if (r.end.floor === n) inc(causes, r.end.cause ?? 'unbekannt')
    const dmg = {}
    for (const f of visits) for (const [k, v] of Object.entries(f.dmg)) inc(dmg, k, v)
    for (const k of Object.keys(dmg)) dmg[k] = round(dmg[k] / Math.max(1, visits.length))
    out.byFloor.push({
      n,
      reached,
      died,
      deathRate: round(pct(died, reached), 3),
      time: round(median(visits.filter((f) => f.exit).map((f) => f.t))),
      damage: round(avg(visits.map((f) => Object.values(f.dmg).reduce((s, v) => s + v, 0)))),
      hpEnd: round(avg(visits.filter((f) => f.exit).map((f) => pct(f.hp.end, f.hp.max) * 100))),
      dmgBySource: dmg,
      causes,
    })
  }

  // Todesursachen
  out.causes = {}
  for (const r of deaths) inc(out.causes, r.end.cause ?? 'unbekannt')
  // Schaden je Quelle über alle Ebenen
  out.damage = {}
  const floorVisits = runs.reduce((s, r) => s + r.floors.length, 0)
  for (const r of runs) for (const f of r.floors) for (const [k, v] of Object.entries(f.dmg)) inc(out.damage, k, v)
  for (const k of Object.keys(out.damage)) out.damage[k] = round(out.damage[k] / Math.max(1, floorVisits))

  // Waffen
  out.weapons = {}
  for (const r of runs) (out.weapons[r.weapon] ??= []).push(r.end.floor)
  for (const [k, list] of Object.entries(out.weapons)) out.weapons[k] = { runs: list.length, avgFloor: round(avg(list)) }

  // Items: angeboten, genommen, Wirkung auf die erreichte Ebene
  const items = {}
  const all = avg(finalFloors)
  for (const r of runs) {
    const had = new Set()
    for (const f of r.floors) {
      for (const it of f.items) {
        const s = (items[it.id] ??= { picked: 0, left: 0, runs: 0, floors: [], src: {} })
        s.picked++
        inc(s.src, it.src)
        had.add(it.id)
      }
      for (const it of f.left) (items[it.id] ??= { picked: 0, left: 0, runs: 0, floors: [], src: {} }).left++
    }
    for (const id of had) {
      items[id].runs++
      items[id].floors.push(r.end.floor)
    }
  }
  out.items = Object.fromEntries(
    Object.entries(items).map(([id, s]) => [id, { picked: s.picked, left: s.left, pickRate: round(pct(s.picked, s.picked + s.left), 2), runs: s.runs, avgFloor: round(avg(s.floors)), delta: round(avg(s.floors) - all), src: s.src }]),
  )

  // Sonderräume
  out.rooms = {}
  for (const r of runs)
    for (const f of r.floors)
      for (const [role, st] of Object.entries(f.rooms)) {
        const s = (out.rooms[role] ??= { seen: 0, entered: 0, done: 0 })
        s.seen++
        s.entered += st.e
        s.done += st.d
      }
  for (const s of Object.values(out.rooms)) {
    s.enteredRate = round(pct(s.entered, s.seen), 2)
    s.doneRate = round(pct(s.done, s.seen), 2)
  }

  // Pakte, aktive Items, Ampullen, Wirtschaft
  out.pacts = { altar: { offered: 0, taken: 0 }, shrine: { offered: 0, taken: 0 } }
  out.actives = {}
  out.ampullen = {}
  let teeth = 0
  let spent = 0
  let keysGot = 0
  let keysUsed = 0
  for (const r of runs)
    for (const f of r.floors) {
      if (f.pact) {
        out.pacts[f.pact.kind].offered++
        if (f.pact.taken.length) out.pacts[f.pact.kind].taken++
      }
      for (const [k, v] of Object.entries(f.actives)) inc(out.actives, k, v)
      for (const [k, v] of Object.entries(f.ampullen)) inc(out.ampullen, k, v)
      teeth += f.teeth
      spent += f.spent
      keysGot += f.keys.got
      keysUsed += f.keys.used
    }
  out.economy = { teethPerFloor: round(teeth / Math.max(1, floorVisits)), spentShare: round(pct(spent, teeth), 2), keysPerFloor: round(keysGot / Math.max(1, floorVisits), 2), keysUsedShare: round(pct(keysUsed, keysGot), 2) }
  // aktive Items, die gehalten, aber nie benutzt wurden
  out.activeHeldUnused = {}
  for (const r of runs) {
    const used = new Set(r.floors.flatMap((f) => Object.keys(f.actives)))
    for (const f of r.floors) for (const it of f.items) if (names.actives?.has(it.id) && !used.has(it.id)) inc(out.activeHeldUnused, it.id)
  }

  // Kampf: wie oft trifft jeder Gegnerangriff, wie oft wird er pariert/geblockt/ausgewichen
  out.attacks = {}
  for (const r of runs)
    for (const f of r.floors)
      for (const [k, v] of Object.entries(f.def ?? {})) {
        const a = (out.attacks[k] ??= { p: 0, b: 0, g: 0, d: 0, h: 0 })
        for (const x of ['p', 'b', 'g', 'd', 'h']) a[x] += v[x] ?? 0
      }
  for (const a of Object.values(out.attacks)) {
    a.n = a.p + a.b + a.g + a.d + a.h
    a.hitRate = round(pct(a.h + a.g, a.n), 2)
    a.parryRate = round(pct(a.p, a.n), 2)
  }
  const totals = Object.values(out.attacks).reduce((s, a) => ({ p: s.p + a.p, b: s.b + a.b, g: s.g + a.g, d: s.d + a.d, h: s.h + a.h, n: s.n + a.n }), { p: 0, b: 0, g: 0, d: 0, h: 0, n: 0 })
  out.defense = { ...totals, parryRate: round(pct(totals.p, totals.n), 2), hitRate: round(pct(totals.h + totals.g, totals.n), 2), breaksPerFloor: round(runs.reduce((s, r) => s + r.floors.reduce((x, f) => x + (f.breaks ?? 0), 0), 0) / Math.max(1, floorVisits), 2) }

  out.hints = buildHints(out, names)
  return out
}

function buildHints(r, names) {
  const hints = []
  const label = (id) => names.items?.[id] ?? names.enemies?.[id.split(':')[0]] ?? id
  const sourceLabel = (s) => {
    const [type, ...rest] = s.split(':')
    const base = names.enemies?.[type] ?? type
    return rest.includes('elite') ? `Elite-${base}` : rest.includes('spit') ? `${base} (Spucke)` : base
  }
  // Engstellen: Ebenen mit deutlich höherer Todesrate
  const rated = r.byFloor.filter((f) => f.reached >= 5)
  const baseRate = avg(rated.map((f) => f.deathRate))
  for (const f of rated) {
    if (f.deathRate >= Math.max(0.15, baseRate * 1.5)) {
      const top = Object.entries(f.causes).sort((a, b) => b[1] - a[1])[0]
      hints.push({ kind: 'engstelle', weight: f.deathRate, text: `Ebene ${f.n} ist eine Engstelle: ${Math.round(f.deathRate * 100)} % der Spieler, die sie erreichen, sterben dort${top ? ` (meist durch ${sourceLabel(top[0])})` : ''}.` })
    }
  }
  // Todesursachen
  const deaths = Object.values(r.causes).reduce((s, v) => s + v, 0)
  for (const [c, n] of Object.entries(r.causes)) {
    if (deaths >= 8 && n / deaths >= 0.35) hints.push({ kind: 'ursache', weight: n / deaths, text: `${sourceLabel(c)} verursacht ${Math.round((n / deaths) * 100)} % aller Tode – Schaden oder Häufigkeit prüfen.` })
  }
  // lange Ebenen
  const times = r.byFloor.filter((f) => f.reached >= 5 && f.time > 0)
  const medTime = median(times.map((f) => f.time))
  for (const f of times) if (medTime && f.time > medTime * 1.8) hints.push({ kind: 'zeit', weight: f.time / medTime / 4, text: `Ebene ${f.n} dauert mit ${Math.round(f.time)} s fast doppelt so lange wie üblich (${Math.round(medTime)} s).` })
  // Sonderräume, die kaum gefunden oder genutzt werden
  const ROOM = { treasure: 'Schatzkammer', shop: 'Krämer', secret: 'Geheimkammer', curse: 'Dornenpforte', pit: 'Schlachtgrube' }
  for (const [role, s] of Object.entries(r.rooms)) {
    if (s.seen < 8) continue
    if (s.enteredRate < 0.3) hints.push({ kind: 'raum', weight: 0.5 - s.enteredRate, text: `${ROOM[role] ?? role}: nur in ${Math.round(s.enteredRate * 100)} % der Ebenen betreten – schwer zu finden oder uninteressant.` })
    else if (role === 'treasure' && s.doneRate < 0.6) hints.push({ kind: 'raum', weight: 0.6 - s.doneRate, text: `Schatzkammer: nur in ${Math.round(s.doneRate * 100)} % der Ebenen geplündert – fehlen Schlüssel?` })
  }
  if (r.economy.keysUsedShare > 0 && r.economy.keysPerFloor < 0.6) hints.push({ kind: 'wirtschaft', weight: 0.3, text: `Nur ${r.economy.keysPerFloor} Schlüssel pro Ebene – für Gitter und Truhen eher knapp.` })
  if (r.economy.teethPerFloor > 0 && r.economy.spentShare < 0.25) hints.push({ kind: 'wirtschaft', weight: 0.25, text: `Spieler geben nur ${Math.round(r.economy.spentShare * 100)} % ihrer Zähne aus – der Krämer ist zu teuer oder zu selten.` })
  // Items
  for (const [id, s] of Object.entries(r.items)) {
    if (s.picked + s.left >= 6 && s.pickRate < 0.35) hints.push({ kind: 'item', weight: 0.4 - s.pickRate, text: `${label(id)} wird oft liegen gelassen (nur ${Math.round(s.pickRate * 100)} % genommen).` })
    if (s.runs >= 6 && s.delta <= -1.5) hints.push({ kind: 'item', weight: -s.delta / 5, text: `Runs mit ${label(id)} enden im Schnitt ${Math.abs(s.delta)} Ebenen früher – evtl. zu schwach oder mit zu großem Nachteil.` })
    if (s.runs >= 6 && s.delta >= 3) hints.push({ kind: 'item', weight: s.delta / 6, text: `Runs mit ${label(id)} kommen im Schnitt ${s.delta} Ebenen weiter – evtl. zu stark.` })
  }
  for (const [id, n] of Object.entries(r.activeHeldUnused)) if (n >= 5) hints.push({ kind: 'item', weight: 0.3, text: `${label(id)} wird oft getragen, aber nie benutzt (${n} Runs) – Wirkung unklar oder zu teuer aufzuladen?` })
  // Waffen
  const w = Object.entries(r.weapons).filter(([, s]) => s.runs >= 5)
  if (w.length >= 2) {
    const best = w.reduce((a, b) => (b[1].avgFloor > a[1].avgFloor ? b : a))
    const worst = w.reduce((a, b) => (b[1].avgFloor < a[1].avgFloor ? b : a))
    if (best[1].avgFloor - worst[1].avgFloor >= 2) hints.push({ kind: 'waffe', weight: 0.4, text: `Waffen-Balance: ${label(best[0])} kommt im Schnitt bis Ebene ${best[1].avgFloor}, ${label(worst[0])} nur bis ${worst[1].avgFloor}.` })
  }
  // Kampf: Angriffe, die fast immer treffen oder nie pariert werden
  const atkLabel = (k) => {
    const [type, id] = k.split('.')
    return `${names.attacks?.[k] ?? id} (${names.enemies?.[type] ?? type})`
  }
  for (const [k, a] of Object.entries(r.attacks ?? {})) {
    if (a.n >= 15 && a.hitRate >= 0.6) hints.push({ kind: 'kampf', weight: a.hitRate, text: `${atkLabel(k)} trifft ${Math.round(a.hitRate * 100)} % der Spieler – Ausholen zu kurz oder zu schwer zu lesen?` })
    if (a.n >= 15 && a.hitRate <= 0.08) hints.push({ kind: 'kampf', weight: 0.2, text: `${atkLabel(k)} trifft fast nie (${Math.round(a.hitRate * 100)} %) – zu leicht?` })
  }
  if (r.defense?.n >= 40 && r.defense.parryRate < 0.03) hints.push({ kind: 'kampf', weight: 0.35, text: `Spieler parieren kaum (${Math.round(r.defense.parryRate * 100)} % der Angriffe) – Parade unbekannt oder Fenster zu eng?` })
  // Pakte
  for (const [kind, s] of Object.entries(r.pacts)) if (s.offered >= 6 && pct(s.taken, s.offered) < 0.2) hints.push({ kind: 'pakt', weight: 0.25, text: `${kind === 'altar' ? 'Blutaltar' : 'Reliquienschrein'}: nur ${Math.round(pct(s.taken, s.offered) * 100)} % nehmen etwas – Preise oder Angebot prüfen.` })
  return hints.sort((a, b) => b.weight - a.weight)
}

/** Bericht als Markdown */
export function formatReport(r, names = {}) {
  const L = []
  const label = (id) => names.items?.[id] ?? id
  const src = (s) => {
    const [type, ...rest] = s.split(':')
    return `${names.enemies?.[type] ?? type}${rest.length ? ` (${rest.join(', ')})` : ''}`
  }
  const P = (v) => `${Math.round(v * 100)} %`
  L.push('# OMGO CRAWLER – Spielanalyse', '')
  if (!r.runs) return [...L, 'Noch keine Runs aufgezeichnet.'].join('\n')
  L.push(`${r.runs} Runs von ${r.players} Spielern · erreichte Ebene Ø ${r.floor.avg} (Median ${r.floor.median}, Rekord ${r.floor.max}) · Ø ${Math.round(r.time.avg / 60)} min · ${r.quits} abgebrochen`, '')
  L.push('## Wo es hakt', '')
  if (r.hints.length) for (const h of r.hints.slice(0, 15)) L.push(`- ${h.text}`)
  else L.push('- Keine Auffälligkeiten (oder noch zu wenige Runs).')
  L.push('', '## Ebenen', '', '| Ebene | erreicht | gestorben | Todesrate | Zeit (Median) | Schaden Ø | Leben am Ende | häufigste Todesursache |', '| --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const f of r.byFloor) {
    const top = Object.entries(f.causes).sort((a, b) => b[1] - a[1])[0]
    L.push(`| ${f.n} | ${f.reached} | ${f.died} | ${P(f.deathRate)} | ${f.time ? `${Math.round(f.time)} s` : '–'} | ${Math.round(f.damage)} | ${f.hpEnd ? `${Math.round(f.hpEnd)} %` : '–'} | ${top ? `${src(top[0])} (${top[1]})` : '–'} |`)
  }
  L.push('', '## Todesursachen', '', '| Quelle | Tode | Schaden pro Ebene Ø |', '| --- | --- | --- |')
  const sources = new Set([...Object.keys(r.causes), ...Object.keys(r.damage)])
  for (const s of [...sources].sort((a, b) => (r.causes[b] ?? 0) - (r.causes[a] ?? 0) || (r.damage[b] ?? 0) - (r.damage[a] ?? 0))) L.push(`| ${src(s)} | ${r.causes[s] ?? 0} | ${r.damage[s] ?? 0} |`)
  if (r.attacks && Object.keys(r.attacks).length) {
    const d = r.defense
    L.push('', '## Kampf', '', `Abwehr gesamt: ${P(d.parryRate)} pariert, ${P(pct(d.b, d.n))} geblockt, ${P(pct(d.d, d.n))} ausgewichen, ${P(d.hitRate)} getroffen · ${d.breaksPerFloor} gebrochene Haltungen pro Ebene`, '')
    L.push('| Angriff | gesehen | pariert | geblockt | Deckung gebrochen | ausgewichen | getroffen |', '| --- | --- | --- | --- | --- | --- | --- |')
    for (const [k, a] of Object.entries(r.attacks).sort((x, y) => y[1].hitRate - x[1].hitRate)) {
      const [type, id] = k.split('.')
      L.push(`| ${names.attacks?.[k] ?? id} (${names.enemies?.[type] ?? type}) | ${a.n} | ${P(pct(a.p, a.n))} | ${P(pct(a.b, a.n))} | ${P(pct(a.g, a.n))} | ${P(pct(a.d, a.n))} | ${P(pct(a.h, a.n))} |`)
    }
  }
  L.push('', '## Waffen', '', '| Waffe | Runs | Ebene Ø |', '| --- | --- | --- |')
  for (const [k, s] of Object.entries(r.weapons).sort((a, b) => b[1].avgFloor - a[1].avgFloor)) L.push(`| ${label(k)} | ${s.runs} | ${s.avgFloor} |`)
  L.push('', '## Sonderräume', '', '| Raum | vorhanden | betreten | erledigt |', '| --- | --- | --- | --- |')
  const ROOM = { treasure: 'Schatzkammer', shop: 'Krämer', secret: 'Geheimkammer', curse: 'Dornenpforte', pit: 'Schlachtgrube' }
  for (const [k, s] of Object.entries(r.rooms)) L.push(`| ${ROOM[k] ?? k} | ${s.seen} | ${P(s.enteredRate)} | ${P(s.doneRate)} |`)
  L.push('', `Pakte: Blutaltar ${r.pacts.altar.taken}/${r.pacts.altar.offered} genutzt, Reliquienschrein ${r.pacts.shrine.taken}/${r.pacts.shrine.offered} genutzt.`)
  L.push(`Wirtschaft: ${r.economy.teethPerFloor} Zähne und ${r.economy.keysPerFloor} Schlüssel pro Ebene, ${P(r.economy.spentShare)} der Zähne ausgegeben, ${P(r.economy.keysUsedShare)} der Schlüssel benutzt.`)
  L.push('', '## Items', '', '| Item | genommen | liegen gelassen | Quote | Runs | Ebene Ø | Δ zum Schnitt |', '| --- | --- | --- | --- | --- | --- | --- |')
  for (const [id, s] of Object.entries(r.items).sort((a, b) => b[1].runs - a[1].runs)) L.push(`| ${label(id)} | ${s.picked} | ${s.left} | ${P(s.pickRate)} | ${s.runs} | ${s.avgFloor} | ${s.delta > 0 ? '+' : ''}${s.delta} |`)
  if (Object.keys(r.actives).length) {
    L.push('', '## Aktive Items und Ampullen', '')
    L.push(`Benutzt: ${Object.entries(r.actives).map(([k, v]) => `${label(k)} ${v}×`).join(', ')}`)
  }
  if (Object.keys(r.ampullen).length) L.push(`Ampullen getrunken: ${Object.entries(r.ampullen).map(([k, v]) => `${k} ${v}×`).join(', ')}`)
  return L.join('\n')
}
