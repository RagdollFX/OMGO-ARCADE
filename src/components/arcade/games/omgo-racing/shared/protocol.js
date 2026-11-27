// Netzwerkprotokoll OMGO RACING.
//
// Client → Server (binär, jeden Tick):   [u8 1][u32 seq][u8 btn][i8 steer]
// Server → Client (binär, 30 Hz):        Snapshot aller Karts (vollständiger Physik-Zustand, damit der Client
//                                        sein eigenes Kart nach der Server-Korrektur neu simulieren kann)
//                                        + Projektile
// Server → Client (JSON):                lobby, start, ev (Ereignisse), status (10 Hz: Runden, Plätze, Items,
//                                        Boxen, Gefahren), end
import { PHYS_FIELDS } from './physics.js'

export const MSG = { INPUT: 1, SNAPSHOT: 2 }
const PHASES = ['intro', 'countdown', 'race', 'done']
const KINDS = ['rocket', 'shot']

export function toView(data) {
  if (data instanceof DataView) return data
  if (data instanceof ArrayBuffer) return new DataView(data)
  return new DataView(data.buffer, data.byteOffset, data.byteLength)
}

export function encodeInput(seq, btn, steer) {
  const v = new DataView(new ArrayBuffer(7))
  v.setUint8(0, MSG.INPUT)
  v.setUint32(1, seq >>> 0)
  v.setUint8(5, btn & 0xff)
  v.setInt8(6, Math.max(-127, Math.min(127, Math.round(steer * 127))))
  return v.buffer
}

export function decodeInput(v) {
  if (v.byteLength < 7 || v.getUint8(0) !== MSG.INPUT) return null
  return { seq: v.getUint32(1), btn: v.getUint8(5) & 0x3f, steer: v.getInt8(6) / 127 }
}

/** Gleiche Quantisierung wie über das Netz (Client-Prediction rechnet mit exakt diesen Werten). */
export const quantizeSteer = (s) => Math.max(-127, Math.min(127, Math.round(s * 127))) / 127

export function encodeSnapshot(race, ack) {
  const n = race.karts.length
  const np = race.projectiles.length
  const size = 1 + 4 + 4 + 1 + 4 + 4 + 1 + n * (2 + PHYS_FIELDS.length * 4) + 1 + np * (4 + 1 + 16)
  const v = new DataView(new ArrayBuffer(size))
  let o = 0
  v.setUint8(o, MSG.SNAPSHOT); o += 1
  v.setUint32(o, race.tick); o += 4
  v.setFloat32(o, race.time); o += 4
  v.setUint8(o, Math.max(0, PHASES.indexOf(race.phase))); o += 1
  v.setFloat32(o, race.phase === 'intro' ? race.introT : race.countdown); o += 4
  v.setUint32(o, ack >>> 0); o += 4
  v.setUint8(o, n); o += 1
  for (const k of race.karts) {
    v.setUint16(o, k.id); o += 2
    for (const f of PHYS_FIELDS) {
      v.setFloat32(o, k.p[f]); o += 4
    }
  }
  v.setUint8(o, np); o += 1
  for (const pr of race.projectiles) {
    v.setUint32(o, pr.id); o += 4
    v.setUint8(o, KINDS.indexOf(pr.kind)); o += 1
    v.setFloat32(o, pr.x); o += 4
    v.setFloat32(o, pr.y); o += 4
    v.setFloat32(o, pr.z); o += 4
    v.setFloat32(o, pr.yaw); o += 4
  }
  return v.buffer
}

export function decodeSnapshot(v) {
  let o = 1
  const snap = {}
  snap.tick = v.getUint32(o); o += 4
  snap.time = v.getFloat32(o); o += 4
  snap.phase = PHASES[v.getUint8(o)]; o += 1
  snap.timer = v.getFloat32(o); o += 4
  snap.ack = v.getUint32(o); o += 4
  const n = v.getUint8(o); o += 1
  snap.karts = []
  for (let i = 0; i < n; i++) {
    const p = { id: v.getUint16(o) }
    o += 2
    for (const f of PHYS_FIELDS) {
      p[f] = v.getFloat32(o)
      o += 4
    }
    snap.karts.push(p)
  }
  const np = v.getUint8(o); o += 1
  snap.projectiles = []
  for (let i = 0; i < np; i++) {
    const pr = { id: v.getUint32(o) }
    o += 4
    pr.kind = KINDS[v.getUint8(o)]; o += 1
    pr.x = v.getFloat32(o); o += 4
    pr.y = v.getFloat32(o); o += 4
    pr.z = v.getFloat32(o); o += 4
    pr.yaw = v.getFloat32(o); o += 4
    snap.projectiles.push(pr)
  }
  return snap
}

/** Rennstatus (JSON, ~10 Hz). */
export function raceStatus(race) {
  return {
    t: 'status',
    tick: race.tick,
    karts: race.karts.map((k) => [
      k.id, k.lap, k.place, k.item, k.itemCount, k.roulette > 0 ? 1 : 0, k.finished ? 1 : 0,
      k.finishTime, k.bestLap, k.wrongWay ? 1 : 0, k.lapTimes.length ? k.lapTimes[k.lapTimes.length - 1] : null, k.isBot ? 1 : 0,
    ]),
    boxes: race.boxes.map((b) => (b.active ? 1 : 0)).join(''),
    hazards: race.hazards.map((h) => [h.id, h.kind, +h.x.toFixed(2), +h.y.toFixed(2), +h.z.toFixed(2)]),
  }
}

export function applyStatus(target, msg) {
  for (const row of msg.karts) {
    const [id, lap, place, item, itemCount, roulette, finished, finishTime, bestLap, wrongWay, lastLap, isBot] = row
    const k = target.byId.get(id)
    if (!k) continue
    Object.assign(k, { lap, place, item, itemCount, rouletteOn: !!roulette, finished: !!finished, finishTime, bestLap, wrongWay: !!wrongWay, lastLap, isBot: !!isBot })
  }
  if (typeof msg.boxes === 'string') target.boxes.forEach((b, i) => (b.active = msg.boxes[i] === '1'))
  target.hazards = msg.hazards.map(([id, kind, x, y, z]) => ({ id, kind, x, y, z }))
}
