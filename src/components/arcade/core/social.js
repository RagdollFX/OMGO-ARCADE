// OMGO ARCADE – Freunde, Chats (Direkt + Gruppe), Lobby-Einladungen und Sprachanrufe (Client).
//
// Gegenstück zu server/social.mjs (WebSocket '/social-ws' am Arena-Server). Die Verbindung steht, solange der
// Arcade-Automat offen ist (connectSocial / disconnectSocial aus ArcadeDialog) – "online" heißt also "im Arcade".
//
//   social            reaktiver Zustand für die Oberfläche
//   setPresence()     ArcadeDialog meldet das laufende Spiel, reportLobby() melden Racing/Warfare ihren Lobby-Code.
//                     Ist man in einer Lobby, zeigt die Freundesliste "Einladen" (wie bei Steam).
//   openPhone()       z. B. aus der Lobby eines Spiels: Handy mit der Freundesliste hochnehmen
//   Anrufe            gehören zu einem Chat. Audio per WebRTC direkt zwischen den Browsern, in Gruppen jeder mit jedem.
//                     Mikrofon gibt es nur auf https:// oder localhost – im LAN über http://192.168… geht es nicht.
import { reactive, computed, watch } from 'vue'
import { account, authToken } from './account.js'
import { arenaServer } from './hosting.js'

export const SOCIAL_PATH = '/social-ws'
export const MAX_GROUP = 10
const RECONNECT_DELAY = 3000
// STUN hilft, wenn die Spieler nicht im selben Netz sind (über den Cloudflare-Tunnel). Im LAN reicht es auch ohne.
const ICE_SERVERS = import.meta.env?.VITE_ARCADE_ICE ? JSON.parse(import.meta.env.VITE_ARCADE_ICE) : [{ urls: 'stun:stun.l.google.com:19302' }]

export const social = reactive({
  status: 'offline', // offline | connecting | online | error
  error: null,
  friends: [], // { id, username, online, presence: { game, lobby } | null, inCall }
  incoming: [], // Freundschaftsanfragen an mich { id, username, at }
  outgoing: [],
  conversations: [], // { id, kind: dm|group, name, members, reads, unread, last, lastAt }
  messages: {}, // conversationId → { list: [], done, loading }
  calls: {}, // callId → { id, conversationId, startedAt, participants: [{ id, username, muted }], ringing: [id] }
  myCallId: null, // Anruf, in dem ich (in diesem Tab) bin
  muted: false,
  speaking: {}, // userId → true, solange jemand spricht
  invites: [], // Live-Banner { key, from, game, lobby, conversationId, at }
  toasts: [],
  presence: { game: null, lobby: null }, // meine eigene
  viewing: null, // Konversation, die gerade offen ist (zählt nicht als ungelesen)
  navigate: null, // { conversationId } – Handy soll diesen Chat öffnen (z. B. Anruf in Gruppe umgezogen)
  phoneRequest: 0, // hochzählen = Handy hochnehmen (ArcadeDialog)
  phoneTab: null,
})

// ---------- Abgeleitete Werte ----------
export const me = () => account.user?.id ?? null

export const unreadTotal = computed(() => social.conversations.reduce((n, c) => n + c.unread, 0) + social.incoming.length)

/** Anruf, der bei mir klingelt (und in dem ich noch nicht bin). */
export const incomingCall = computed(() => {
  const id = me()
  return Object.values(social.calls).find((c) => c.ringing.includes(id) && c.id !== social.myCallId) ?? null
})

export const myCall = computed(() => (social.myCallId ? (social.calls[social.myCallId] ?? null) : null))

export const callIn = (conversationId) => Object.values(social.calls).find((c) => c.conversationId === conversationId) ?? null

export const conversation = (id) => social.conversations.find((c) => c.id === id) ?? null

export function dmWith(friendId) {
  const id = me()
  return social.conversations.find((c) => c.kind === 'dm' && c.members.some((m) => m.id === friendId) && c.members.some((m) => m.id === id)) ?? null
}

/** Anzeigename: Gruppenname, sonst die anderen Mitglieder. */
export function conversationTitle(c) {
  if (!c) return ''
  if (c.kind === 'group' && c.name) return c.name
  const others = c.members.filter((m) => m.id !== me())
  if (!others.length) return 'Nur du'
  return others.map((m) => m.username).join(', ')
}

export const otherMember = (c) => c?.members.find((m) => m.id !== me()) ?? null

// ---------- Verbindung ----------
let ws = null
let users = 0
let retryTimer = null
let toastKey = 0
let nonceSeq = 0
const pending = new Map() // nonce → resolve

function socketUrl() {
  const server = arenaServer()
  if (server) return server.replace(/\/[^/]*$/, SOCIAL_PATH)
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${SOCIAL_PATH}`
}

function send(msg) {
  if (ws?.readyState === 1) {
    ws.send(JSON.stringify(msg))
    return true
  }
  return false
}

/** Anfrage mit Antwort ({ t: 'opened', nonce }) */
function request(msg) {
  const nonce = `r${++nonceSeq}`
  return new Promise((resolve) => {
    if (!send({ ...msg, nonce })) return resolve(null)
    pending.set(nonce, resolve)
    setTimeout(() => pending.delete(nonce) && resolve(null), 5000)
  })
}

function open() {
  clearTimeout(retryTimer)
  if (!account.user || account.user.guest || ws) return // Gäste haben keine Freunde/Chats
  social.status = 'connecting'
  const sock = new WebSocket(socketUrl())
  ws = sock
  sock.onopen = () => sock.send(JSON.stringify({ t: 'hello', auth: authToken() }))
  sock.onmessage = (e) => {
    let msg
    try {
      msg = JSON.parse(e.data)
    } catch {
      return
    }
    receive(msg)
  }
  sock.onclose = () => {
    if (ws !== sock) return
    ws = null
    teardownCall(false)
    social.calls = {}
    if (social.status !== 'error') social.status = 'offline'
    if (users > 0 && social.status !== 'error') retryTimer = setTimeout(open, RECONNECT_DELAY)
  }
}

/** Beim Öffnen des Automaten. Mehrfach aufrufbar (Zähler). */
export function connectSocial() {
  users++
  open()
}

export function disconnectSocial() {
  users = Math.max(0, users - 1)
  if (users) return
  clearTimeout(retryTimer)
  leaveCall()
  const sock = ws
  ws = null
  sock?.close()
  teardownCall(false)
  social.status = 'offline'
}

export function openPhone(tab = 'friends') {
  social.phoneTab = tab
  social.phoneRequest++
}

// ---------- Eingang ----------
function upsertConversation(c) {
  if (!c) return
  const i = social.conversations.findIndex((x) => x.id === c.id)
  // Was ich gerade lese, ist nicht ungelesen
  if (social.viewing === c.id) c.unread = 0
  if (i > -1) social.conversations[i] = c
  else social.conversations.push(c)
  social.conversations.sort((a, b) => b.lastAt - a.lastAt)
}

function receive(msg) {
  switch (msg.t) {
    case 'welcome':
      social.status = 'online'
      social.error = null
      sendPresence()
      break
    case 'state':
      social.friends = msg.friends
      social.incoming = msg.incoming
      social.outgoing = msg.outgoing
      social.conversations = []
      for (const c of msg.conversations) upsertConversation(c)
      social.calls = Object.fromEntries(msg.calls.map((c) => [c.id, c]))
      if (social.myCallId && !social.calls[social.myCallId]) teardownCall(true)
      if (social.viewing) markRead(social.viewing)
      break
    case 'conv':
      upsertConversation(msg.conversation)
      break
    case 'opened':
      pending.get(msg.nonce)?.(msg.id)
      pending.delete(msg.nonce)
      break
    case 'msg': {
      const m = msg.message
      const box = social.messages[m.conversationId]
      if (box && !box.list.some((x) => x.id === m.id)) box.list.push(m)
      upsertConversation(msg.conversation)
      if (social.viewing === m.conversationId) markRead(m.conversationId)
      else if (m.from !== me() && m.kind === 'text') playTone('message')
      break
    }
    case 'history': {
      const box = messageBox(msg.id)
      const known = new Set(box.list.map((m) => m.id))
      box.list = [...msg.messages.filter((m) => !known.has(m.id)), ...box.list]
      box.done = msg.done
      box.loading = false
      break
    }
    case 'read': {
      const c = conversation(msg.id)
      if (c) c.reads = { ...c.reads, [msg.user]: Math.max(c.reads[msg.user] ?? 0, msg.upTo) }
      break
    }
    case 'invite':
      social.invites = [...social.invites.filter((i) => i.from.id !== msg.from.id), { key: ++toastKey, ...msg }]
      playTone('message')
      break
    case 'call':
      onCallUpdate(msg.call)
      break
    case 'call.joined':
      onJoined(msg)
      break
    case 'call.moved':
      if (social.myCallId === msg.callId) social.navigate = { conversationId: msg.to }
      break
    case 'rtc':
      onRtc(msg)
      break
    case 'notice':
      toast(msg.text)
      break
    case 'error':
      if (msg.code === 'auth') {
        social.status = 'error'
        social.error = msg.message
      } else toast(msg.message, 'error')
      break
  }
}

export function toast(text, kind = 'info') {
  const key = ++toastKey
  social.toasts.push({ key, text, kind })
  setTimeout(() => {
    social.toasts = social.toasts.filter((t) => t.key !== key)
  }, 3500)
}

// ---------- Präsenz ----------
function sendPresence() {
  send({ t: 'presence', game: social.presence.game, lobby: social.presence.lobby })
}

/** Laufendes Spiel (oder null in der Spielauswahl). Setzt den Lobby-Code zurück. */
export function setPresence(game) {
  if (social.presence.game === game) return
  social.presence = { game, lobby: null }
  sendPresence()
}

/** Racing/Warfare: aktueller Lobby-Code (oder null). */
export function reportLobby(game, code) {
  if (social.presence.game !== game || social.presence.lobby === (code ?? null)) return
  social.presence = { game, lobby: code ?? null }
  sendPresence()
}

// ---------- Freunde ----------
export const addFriend = (username) => send({ t: 'friend.request', username: String(username).trim() })
export const acceptFriend = (id) => send({ t: 'friend.accept', id })
export const declineFriend = (id) => send({ t: 'friend.decline', id })
export const cancelRequest = (id) => send({ t: 'friend.cancel', id })
export const removeFriend = (id) => send({ t: 'friend.remove', id })

// ---------- Chats ----------
function messageBox(id) {
  if (!social.messages[id]) social.messages[id] = { list: [], done: false, loading: false }
  return social.messages[id]
}

/** Direktchat mit einem Freund (wird beim ersten Mal angelegt). → conversationId */
export async function openDm(friendId) {
  return dmWith(friendId)?.id ?? (await request({ t: 'dm.open', friend: friendId }))
}

export const createGroup = (members, name = '') => request({ t: 'group.create', members, name })
export const addToGroup = (id, userIds) => send({ t: 'group.add', id, users: userIds })
export const leaveGroup = (id) => send({ t: 'group.leave', id })
export const renameGroup = (id, name) => send({ t: 'group.rename', id, name })

/** Chat öffnen: Verlauf laden, als gelesen markieren. */
export function viewConversation(id) {
  social.viewing = id
  if (id == null) return null
  const box = messageBox(id)
  if (!box.list.length && !box.done) loadOlder(id)
  markRead(id)
  return box
}

export function loadOlder(id) {
  const box = messageBox(id)
  if (box.loading || box.done) return
  box.loading = true
  send({ t: 'history', id, before: box.list[0]?.id })
}

export function markRead(id) {
  const c = conversation(id)
  if (!c) return
  const upTo = Math.max(c.last?.id ?? 0, ...(social.messages[id]?.list.map((m) => m.id) ?? [0]))
  c.unread = 0
  if (upTo > (c.reads[me()] ?? 0)) {
    c.reads = { ...c.reads, [me()]: upTo }
    send({ t: 'read', id, upTo })
  }
}

export function sendMessage(id, text) {
  const clean = String(text).trim().slice(0, 500)
  if (!clean) return false
  return send({ t: 'send', id, text: clean })
}

// ---------- Einladungen (in die eigene Lobby, wie bei Steam) ----------
export const canInvite = () => !!(social.presence.game && social.presence.lobby)

export function inviteToLobby({ friend, conversationId }) {
  if (!canInvite()) {
    toast('Du bist gerade in keiner Lobby.', 'error')
    return false
  }
  const { game, lobby } = social.presence
  return send({ t: 'invite', game, lobby, ...(friend != null ? { friend } : { id: conversationId }) })
}

export function dismissInvite(key) {
  social.invites = social.invites.filter((i) => i.key !== key)
}

// ---------- Töne (WebAudio, ohne Dateien) ----------
let audioCtx = null
let toneLoop = null

function ctx() {
  if (!audioCtx) {
    const AC = window.AudioContext ?? window.webkitAudioContext
    if (!AC) return null
    audioCtx = new AC()
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {})
  return audioCtx
}

function beep(freq, start, dur, gain = 0.08, type = 'square') {
  const c = ctx()
  if (!c) return
  const t = c.currentTime + start
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.value = freq
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(gain, t + 0.01)
  g.gain.setValueAtTime(gain, t + dur - 0.03)
  g.gain.linearRampToValueAtTime(0, t + dur)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + dur)
}

export function playTone(kind) {
  try {
    if (kind === 'message') {
      beep(988, 0, 0.07, 0.05)
      beep(1319, 0.08, 0.1, 0.05)
    } else if (kind === 'ring') {
      for (let i = 0; i < 6; i++) beep(i % 2 ? 1046 : 1318, i * 0.09, 0.08, 0.06)
    } else if (kind === 'ringback') {
      beep(440, 0, 0.9, 0.04, 'sine')
      beep(480, 0, 0.9, 0.03, 'sine')
    } else if (kind === 'end') {
      beep(660, 0, 0.12, 0.05)
      beep(440, 0.14, 0.18, 0.05)
    } else if (kind === 'join') {
      beep(660, 0, 0.08, 0.05)
      beep(990, 0.1, 0.12, 0.05)
    } else if (kind === 'leave') {
      beep(990, 0, 0.08, 0.04)
      beep(660, 0.1, 0.12, 0.04)
    }
  } catch {
    // ohne Ton
  }
}

// Klingeln, solange ein Anruf eingeht; Freizeichen, solange ich allein anrufe und es woanders klingelt
const toneState = computed(() => {
  if (incomingCall.value) return 'ring'
  const c = myCall.value
  if (c && c.participants.length === 1 && c.ringing.length) return 'ringback'
  return null
})

watch(toneState, (kind) => {
  clearInterval(toneLoop)
  toneLoop = null
  if (!kind) return
  playTone(kind)
  toneLoop = setInterval(() => playTone(kind), kind === 'ring' ? 1600 : 3000)
})

// ---------- Anrufe (WebRTC, jeder mit jedem) ----------
let localStream = null
const peers = new Map() // userId → { pc, pendingIce, audio, meter }
let meterTimer = null
let localMeter = null
let joining = false

export function canCall() {
  return !!(navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection)
}

function micError(err) {
  if (err?.name === 'NotAllowedError') return 'Mikrofon wurde nicht freigegeben'
  if (err?.name === 'NotFoundError') return 'Kein Mikrofon gefunden'
  return 'Mikrofon nicht verfügbar'
}

async function ensureMic() {
  if (localStream) return true
  if (!canCall()) {
    toast('Anrufe brauchen https:// oder localhost (Mikrofon-Freigabe).', 'error')
    return false
  }
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
    for (const t of localStream.getAudioTracks()) t.enabled = !social.muted
    localMeter = meter(localStream)
    startMeters()
    return true
  } catch (err) {
    toast(micError(err), 'error')
    return false
  }
}

/** Anruf in einem Chat starten (läuft dort schon einer: beitreten). */
export async function startCall(conversationId) {
  if (joining) return
  const running = callIn(conversationId)
  if (running) return joinCall(running.id)
  joining = true
  try {
    if (social.myCallId) leaveCall() // erst raus (gibt auch das Mikrofon frei), dann neu verbinden
    if (!(await ensureMic())) return
    send({ t: 'call.start', id: conversationId })
  } finally {
    joining = false
  }
}

export async function joinCall(callId) {
  if (joining || social.myCallId === callId) return
  joining = true
  try {
    if (social.myCallId) leaveCall() // erst raus (gibt auch das Mikrofon frei), dann neu verbinden
    if (!(await ensureMic())) return
    send({ t: 'call.join', callId })
  } finally {
    joining = false
  }
}

export function declineCall(callId) {
  send({ t: 'call.decline', callId })
  // Sofort still – der Server bestätigt gleich
  const c = social.calls[callId]
  if (c) c.ringing = c.ringing.filter((id) => id !== me())
}

export function leaveCall() {
  if (!social.myCallId) return
  send({ t: 'call.leave', callId: social.myCallId })
  teardownCall(true)
}

export function toggleMute() {
  social.muted = !social.muted
  for (const t of localStream?.getAudioTracks() ?? []) t.enabled = !social.muted
  if (social.myCallId) send({ t: 'call.mute', callId: social.myCallId, muted: social.muted })
}

export function addToCall(userIds) {
  if (social.myCallId && userIds.length) send({ t: 'call.add', callId: social.myCallId, users: userIds })
}

function onJoined({ callId, peers: existing }) {
  social.myCallId = callId
  playTone('join')
  if (social.muted) send({ t: 'call.mute', callId, muted: true })
  // Der Neue ruft alle an, die schon drin sind
  for (const id of existing) connectPeer(id, true)
}

function onCallUpdate(call) {
  if (call.ended) {
    delete social.calls[call.id]
    if (call.id === social.myCallId && !call.moved) {
      if (call.elsewhere) toast('Anruf läuft jetzt in einem anderen Tab weiter')
      teardownCall(true)
    }
    return
  }
  const before = social.calls[call.id]
  social.calls[call.id] = call
  if (call.id !== social.myCallId) return
  const ids = new Set(call.participants.map((p) => p.id))
  // Wer gegangen ist: Verbindung schließen
  for (const id of [...peers.keys()]) {
    if (!ids.has(id)) {
      closePeer(id)
      playTone('leave')
    }
  }
  if (before && call.participants.length > before.participants.length) playTone('join')
}

function connectPeer(userId, initiator) {
  if (peers.has(userId)) return peers.get(userId)
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
  const peer = { pc, pendingIce: [], audio: null, meter: null }
  peers.set(userId, peer)
  for (const t of localStream?.getTracks() ?? []) pc.addTrack(t, localStream)
  pc.onicecandidate = (e) => e.candidate && rtc(userId, { kind: 'ice', candidate: e.candidate.toJSON() })
  pc.ontrack = (e) => {
    const stream = e.streams[0]
    if (!peer.audio) {
      peer.audio = new Audio()
      peer.audio.autoplay = true
    }
    peer.audio.srcObject = stream
    peer.audio.play().catch(() => {})
    peer.meter = meter(stream)
  }
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') {
      toast('Sprachverbindung fehlgeschlagen', 'error')
      closePeer(userId)
    }
  }
  if (initiator) {
    pc.createOffer()
      .then((offer) => pc.setLocalDescription(offer))
      .then(() => rtc(userId, { kind: 'offer', sdp: pc.localDescription.toJSON() }))
      .catch((err) => console.error('Angebot fehlgeschlagen', err))
  }
  return peer
}

const rtc = (to, data) => social.myCallId && send({ t: 'rtc', callId: social.myCallId, to, data })

async function onRtc({ callId, from, data }) {
  if (callId !== social.myCallId) return
  try {
    if (data.kind === 'offer') {
      const { pc } = connectPeer(from, false)
      await pc.setRemoteDescription(data.sdp)
      await flushIce(from)
      await pc.setLocalDescription(await pc.createAnswer())
      rtc(from, { kind: 'answer', sdp: pc.localDescription.toJSON() })
    } else if (data.kind === 'answer') {
      const peer = peers.get(from)
      if (!peer) return
      await peer.pc.setRemoteDescription(data.sdp)
      await flushIce(from)
    } else if (data.kind === 'ice' && data.candidate) {
      const peer = peers.get(from) ?? connectPeer(from, false)
      if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.candidate).catch(() => {})
      else peer.pendingIce.push(data.candidate)
    }
  } catch (err) {
    console.error('Anruf-Signalisierung fehlgeschlagen', err)
  }
}

async function flushIce(userId) {
  const peer = peers.get(userId)
  if (!peer) return
  for (const c of peer.pendingIce) await peer.pc.addIceCandidate(c).catch(() => {})
  peer.pendingIce = []
}

function closePeer(userId) {
  const peer = peers.get(userId)
  if (!peer) return
  peer.pc.close()
  peer.meter?.stop()
  if (peer.audio) peer.audio.srcObject = null
  peers.delete(userId)
  delete social.speaking[userId]
}

function teardownCall(withTone) {
  const was = social.myCallId
  for (const id of [...peers.keys()]) closePeer(id)
  for (const t of localStream?.getTracks() ?? []) t.stop()
  localStream = null
  localMeter?.stop()
  localMeter = null
  clearInterval(meterTimer)
  meterTimer = null
  social.speaking = {}
  social.myCallId = null
  if (was && withTone) playTone('end')
}

// ---------- Sprechanzeige ----------
function meter(stream) {
  const c = ctx()
  if (!c) return null
  try {
    const src = c.createMediaStreamSource(stream)
    const analyser = c.createAnalyser()
    analyser.fftSize = 512
    src.connect(analyser)
    const buf = new Uint8Array(analyser.fftSize)
    return {
      level() {
        analyser.getByteTimeDomainData(buf)
        let sum = 0
        for (const v of buf) sum += (v - 128) ** 2
        return Math.sqrt(sum / buf.length) / 128
      },
      stop: () => src.disconnect(),
    }
  } catch {
    return null
  }
}

function startMeters() {
  if (meterTimer) return
  meterTimer = setInterval(() => {
    const next = {}
    const mine = me()
    if (localMeter && !social.muted && localMeter.level() > 0.04) next[mine] = true
    for (const [id, p] of peers) if (p.meter && p.meter.level() > 0.03) next[id] = true
    const changed = Object.keys(next).length !== Object.keys(social.speaking).length || Object.keys(next).some((k) => !social.speaking[k])
    if (changed) social.speaking = next
  }, 120)
}
