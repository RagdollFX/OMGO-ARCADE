// WebSocket-Verbindung zum Arena-Server (Lobby + Match).
//
// Serveradresse:
//  1. eigene Server-Adresse (core/hosting.js: VITE_ARENA_SERVER oder auf GitHub Pages im Login eingetragen)
//  2. sonst dieselbe Adresse wie die Seite: ws(s)://<host>/warfare-ws
//     Im Entwicklungsmodus leitet Vite diesen Pfad an den lokalen Arena-Server weiter (vite.config.js).
//     Wer die App über http://192.168.x.y:5173 öffnet, verbindet sich also automatisch mit diesem Rechner.
import { reactive } from 'vue'
import { NET } from '../../shared/config.js'
import { toView } from '../../shared/protocol.js'
import { authToken, isGuest } from '../../../../core/account.js'
import { arenaServer, CAN_CHOOSE_SERVER } from '../../../../core/hosting.js'

const TOKEN_KEY = 'omg-warfare-token'

export function serverUrl(path = NET.path) {
  const server = arenaServer()
  // Die Server-Adresse zeigt auf den Warfare-Pfad; andere Spiele (OMGO RACING) tauschen nur den Pfad
  if (server) return path === NET.path ? server : server.replace(/\/[^/]*$/, path)
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${location.host}${path}`
}

/** Einladungslink, der auch auf anderen Rechnern funktioniert (nie "localhost"). */
export function inviteLink(code, lanAddresses = [], game = 'warfare') {
  const url = new URL(location.href)
  url.hash = `${game}?lobby=${code}`
  url.search = ''
  // GitHub Pages: Server-Adresse mitschicken, damit Eingeladene sie nicht selbst eintragen müssen
  const server = CAN_CHOOSE_SERVER ? arenaServer() : ''
  if (server) url.searchParams.set('server', new URL(server).host)
  const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname)
  if (local && lanAddresses.length) url.hostname = lanAddresses[0]
  return { url: url.toString(), local: local && !lanAddresses.length }
}

/** Lobby-Code aus der Adresse (#warfare?lobby=ABCDE) lesen. */
export function lobbyFromHash() {
  const m = /^#arena\?lobby=([A-Za-z0-9]{4,8})/.exec(location.hash)
  return m ? m[1].toUpperCase() : null
}

export function clearArenaHash() {
  if (!location.hash.startsWith('#warfare')) return
  const url = new URL(location.href)
  url.hash = ''
  history.replaceState(history.state, '', url)
}

/**
 * Verbindung mit automatischer Wiederverbindung. state ist reaktiv (für die Vue-Oberfläche).
 * Auch von OMGO RACING genutzt: net = { path, protocolVersion, tokenKey }, profileField = Name des
 * Profilfelds im hello (Warfare: skins, Racing: cosmetics) und der Nachricht bei Änderungen.
 */
export function createConnection({ name, skins, net = null, profileField = 'skins' }) {
  const path = net?.path ?? NET.path
  const version = net?.protocolVersion ?? NET.protocolVersion
  const tokenKey = net?.tokenKey ?? TOKEN_KEY
  const state = reactive({
    status: 'connecting', // connecting | open | reconnecting | closed | error
    error: null,
    clientId: null,
    lan: [],
    lobby: null,
    rtt: 0,
  })
  const handlers = new Map()
  let ws = null
  let closedByUser = false
  let retries = 0
  let pingTimer = null
  let retryTimer = null
  let profile = { name, skins }

  function on(type, cb) {
    if (!handlers.has(type)) handlers.set(type, new Set())
    handlers.get(type).add(cb)
    return () => handlers.get(type)?.delete(cb)
  }
  function emit(type, msg) {
    for (const cb of handlers.get(type) ?? []) cb(msg)
  }

  function connect() {
    let token = null
    try {
      token = sessionStorage.getItem(tokenKey)
    } catch {
      // ohne sessionStorage keine Wiederverbindung nach Neuladen
    }
    try {
      ws = new WebSocket(serverUrl(path))
    } catch (err) {
      state.status = 'error'
      state.error = `Verbindung nicht möglich: ${err.message}`
      return
    }
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => {
      retries = 0
      state.error = null
      // auth = Arcade-Login; der Server nimmt den Benutzernamen des Accounts als Spielernamen (Gäste: „Gast“ bzw. „Gast 2“ …)
      ws.send(JSON.stringify({ t: 'hello', name: profile.name, [profileField]: profile.skins, token, version, auth: authToken(), guest: isGuest() }))
      clearInterval(pingTimer)
      pingTimer = setInterval(() => send({ t: 'ping', t0: performance.now(), rtt: state.rtt }), 1000)
    }
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') {
        emit('binary', toView(e.data))
        return
      }
      let msg
      try {
        msg = JSON.parse(e.data)
      } catch {
        return
      }
      switch (msg.t) {
        case 'welcome':
          state.status = 'open'
          state.clientId = msg.clientId
          state.lan = msg.lan ?? []
          try {
            sessionStorage.setItem(tokenKey, msg.token)
          } catch {
            // egal
          }
          break
        case 'lobby':
          state.lobby = msg.lobby
          break
        case 'left':
          state.lobby = null
          break
        case 'pong':
          state.rtt = state.rtt ? state.rtt * 0.8 + (performance.now() - msg.t0) * 0.2 : performance.now() - msg.t0
          break
        case 'error':
          state.error = msg.message
          // Ohne gültiges Login hilft kein erneuter Versuch
          if (msg.code === 'auth') {
            closedByUser = true
            state.status = 'error'
            ws.close()
          }
          break
        default:
      }
      emit(msg.t, msg)
    }
    ws.onclose = () => {
      clearInterval(pingTimer)
      if (closedByUser) {
        if (state.status !== 'error') state.status = 'closed'
        return
      }
      // Automatisch neu verbinden (der Server hält den Platz NET.reconnectGrace Sekunden frei)
      if (retries < 8) {
        state.status = state.clientId ? 'reconnecting' : 'connecting'
        retries++
        retryTimer = setTimeout(connect, Math.min(4000, 400 * retries))
      } else {
        state.status = 'error'
        state.error = state.clientId
          ? 'Verbindung zum Server verloren.'
          : 'Server nicht erreichbar. Läuft "npm run warfare" auf dem Host-Rechner?'
      }
      emit('disconnect', {})
    }
    ws.onerror = () => {
      // onclose folgt und kümmert sich um die Wiederverbindung
    }
  }

  function send(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg))
  }
  function sendBinary(buf) {
    if (ws && ws.readyState === 1 && ws.bufferedAmount < 64 * 1024) ws.send(buf)
  }

  connect()

  return {
    state,
    on,
    send,
    sendBinary,
    updateProfile(p) {
      profile = { ...profile, ...p }
      if (p.skins) send({ t: profileField, [profileField]: p.skins })
    },
    retry() {
      clearTimeout(retryTimer)
      retries = 0
      closedByUser = false
      state.status = 'connecting'
      state.error = null
      connect()
    },
    close() {
      closedByUser = true
      clearInterval(pingTimer)
      clearTimeout(retryTimer)
      if (ws && ws.readyState <= 1) {
        try {
          ws.send(JSON.stringify({ t: 'leave' }))
        } catch {
          // egal
        }
        ws.close()
      }
      handlers.clear()
    },
  }
}
