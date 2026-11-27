// Netzwerkprotokoll zwischen Browser und Arena-Server.
//
// Häufige Nachrichten sind binär (kompakt, schnell):
//   INPUT     Client → Server, jeden Tick (60/s, 20 Byte)
//   SNAPSHOT  Server → Client, 30/s: Zustand aller Spieler (quantisiert) + der vollständige eigene
//             Zustand (Float64) für die Reconciliation der Client-Side Prediction
// Seltene Nachrichten (Lobby, Ereignisse, Ergebnisse) sind JSON-Text: { t: 'typ', ... }
import { BODY_FIELDS } from './movement.js'
import { WEAPON_FIELDS } from './weapons.js'

export const MSG = { INPUT: 1, SNAPSHOT: 2 }
export const PHASES = ['countdown', 'playing', 'ended']

/** Vollständiger Zustand des eigenen Spielers (Movement + Waffe). */
export const STATE_FIELDS = [...BODY_FIELDS, ...WEAPON_FIELDS]

const TWO_PI = Math.PI * 2

// ---------- Eingaben ----------
/** Eingabe: Typ, seq, viewTick, yaw, pitch (f32), fwd/right (i8), Tasten, Waffenwunsch = 21 Byte. */
export function encodeInput(cmd) {
  const buf = new ArrayBuffer(21)
  const v = new DataView(buf)
  v.setUint8(0, MSG.INPUT)
  v.setUint32(1, cmd.seq >>> 0)
  v.setUint32(5, cmd.viewTick >>> 0)
  v.setFloat32(9, cmd.yaw)
  v.setFloat32(13, cmd.pitch)
  v.setInt8(17, Math.round(Math.max(-1, Math.min(1, cmd.fwd)) * 127))
  v.setInt8(18, Math.round(Math.max(-1, Math.min(1, cmd.right)) * 127))
  v.setUint8(19, cmd.buttons & 63)
  v.setUint8(20, cmd.weapon & 7)
  return buf
}

/**
 * Rundet eine Eingabe genau so, wie sie beim Server ankommt. Die Client-Side Prediction muss mit
 * diesen Werten rechnen, sonst weichen Client und Server minimal voneinander ab.
 */
export function quantizeInput(cmd) {
  cmd.yaw = Math.fround(cmd.yaw)
  cmd.pitch = Math.fround(cmd.pitch)
  cmd.fwd = Math.round(Math.max(-1, Math.min(1, cmd.fwd)) * 127) / 127
  cmd.right = Math.round(Math.max(-1, Math.min(1, cmd.right)) * 127) / 127
  cmd.buttons &= 63
  cmd.weapon &= 7
  return cmd
}

export function decodeInput(view) {
  if (view.byteLength < 21 || view.getUint8(0) !== MSG.INPUT) return null
  return {
    seq: view.getUint32(1),
    viewTick: view.getUint32(5),
    yaw: view.getFloat32(9),
    pitch: view.getFloat32(13),
    fwd: view.getInt8(17) / 127,
    right: view.getInt8(18) / 127,
    buttons: view.getUint8(19) & 63,
    weapon: view.getUint8(20) & 7,
  }
}

// ---------- Snapshots ----------
const FLAG = { alive: 1, grounded: 2, low: 4, sliding: 8, reloading: 16, protect: 32, firing: 64 }
const PLAYER_BYTES = 1 + 1 + 12 + 6 + 2 + 2 + 1 + 1 + 1

/**
 * @param match  Match (Server)
 * @param self   Spieler, für den der Snapshot ist (oder null für Zuschauer)
 */
export function encodeSnapshot(match, self) {
  const players = [...match.players.values()]
  const selfBytes = self ? (STATE_FIELDS.length + 2) * 8 : 0
  const size = 1 + 4 + 1 + 4 + 4 + 4 + 1 + 1 + selfBytes + 1 + players.length * PLAYER_BYTES
  const buf = new ArrayBuffer(size)
  const v = new DataView(buf)
  let o = 0
  v.setUint8(o, MSG.SNAPSHOT); o += 1
  v.setUint32(o, match.tick); o += 4
  v.setUint8(o, Math.max(0, PHASES.indexOf(match.phase))); o += 1
  v.setFloat32(o, match.timeLeft); o += 4
  v.setFloat32(o, Math.max(0, match.countdown)); o += 4
  v.setUint32(o, self ? self.ackSeq : 0); o += 4
  v.setUint8(o, self ? self.id : 0); o += 1
  v.setUint8(o, self ? 1 : 0); o += 1
  if (self) {
    for (const k of STATE_FIELDS) {
      v.setFloat64(o, self.s[k] || 0)
      o += 8
    }
    v.setFloat64(o, self.hp); o += 8
    v.setFloat64(o, self.protect); o += 8
  }
  v.setUint8(o, players.length); o += 1
  for (const p of players) {
    const s = p.s
    let flags = 0
    if (p.alive) flags |= FLAG.alive
    if (s.grounded) flags |= FLAG.grounded
    if (s.low) flags |= FLAG.low
    if (s.sliding) flags |= FLAG.sliding
    if (s.reloadTime > 0) flags |= FLAG.reloading
    if (p.protect > 0) flags |= FLAG.protect
    if (p.lastCmd && p.lastCmd.buttons & 4) flags |= FLAG.firing
    v.setUint8(o, p.id); o += 1
    v.setUint8(o, flags); o += 1
    v.setFloat32(o, s.x); o += 4
    v.setFloat32(o, s.y); o += 4
    v.setFloat32(o, s.z); o += 4
    v.setInt16(o, clamp16(s.vx * 100)); o += 2
    v.setInt16(o, clamp16(s.vy * 100)); o += 2
    v.setInt16(o, clamp16(s.vz * 100)); o += 2
    const yaw = ((s.yaw % TWO_PI) + TWO_PI) % TWO_PI
    v.setUint16(o, Math.round((yaw / TWO_PI) * 65535)); o += 2
    v.setInt16(o, clamp16((s.pitch + s.recoil) * 10000)); o += 2
    v.setUint8(o, Math.max(0, Math.min(255, Math.ceil(p.hp)))); o += 1
    v.setUint8(o, s.weapon); o += 1
    v.setUint8(o, Math.round(s.aimT * 255)); o += 1
  }
  return buf
}

const clamp16 = (x) => Math.max(-32768, Math.min(32767, Math.round(x)))

export function decodeSnapshot(view) {
  let o = 0
  if (view.getUint8(o) !== MSG.SNAPSHOT) return null
  o += 1
  const snap = {}
  snap.tick = view.getUint32(o); o += 4
  snap.phase = PHASES[view.getUint8(o)]; o += 1
  snap.timeLeft = view.getFloat32(o); o += 4
  snap.countdown = view.getFloat32(o); o += 4
  snap.ackSeq = view.getUint32(o); o += 4
  snap.selfId = view.getUint8(o); o += 1
  const hasSelf = view.getUint8(o); o += 1
  if (hasSelf) {
    const st = {}
    for (const k of STATE_FIELDS) {
      st[k] = view.getFloat64(o)
      o += 8
    }
    snap.self = st
    snap.selfHp = view.getFloat64(o); o += 8
    snap.selfProtect = view.getFloat64(o); o += 8
  }
  const n = view.getUint8(o); o += 1
  snap.players = []
  for (let i = 0; i < n; i++) {
    const p = {}
    p.id = view.getUint8(o); o += 1
    const f = view.getUint8(o); o += 1
    p.alive = !!(f & FLAG.alive)
    p.grounded = !!(f & FLAG.grounded)
    p.low = !!(f & FLAG.low)
    p.sliding = !!(f & FLAG.sliding)
    p.reloading = !!(f & FLAG.reloading)
    p.protect = !!(f & FLAG.protect)
    p.firing = !!(f & FLAG.firing)
    p.x = view.getFloat32(o); o += 4
    p.y = view.getFloat32(o); o += 4
    p.z = view.getFloat32(o); o += 4
    p.vx = view.getInt16(o) / 100; o += 2
    p.vy = view.getInt16(o) / 100; o += 2
    p.vz = view.getInt16(o) / 100; o += 2
    p.yaw = (view.getUint16(o) / 65535) * TWO_PI; o += 2
    p.pitch = view.getInt16(o) / 10000; o += 2
    p.hp = view.getUint8(o); o += 1
    p.weapon = view.getUint8(o); o += 1
    p.aimT = view.getUint8(o) / 255; o += 1
    snap.players.push(p)
  }
  return snap
}

/** ArrayBuffer/Buffer/Uint8Array → DataView */
export function toView(data) {
  if (data instanceof DataView) return data
  if (data instanceof ArrayBuffer) return new DataView(data)
  return new DataView(data.buffer, data.byteOffset, data.byteLength)
}
