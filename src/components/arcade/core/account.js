// OMGO ARCADE – Account und serverseitiger Fortschritt.
//
// Wer die Arcade spielt, braucht einen Account (Benutzername + Passwort, server/accounts.mjs). Der Fortschritt
// aller Spiele (Credits, Inventar, Spielstände, Bestwerte) liegt danach in der Datenbank auf dem Arena-Server.
//
//   initAccount()      vor dem Start der App (main.js): gespeichertes Login prüfen und den kompletten
//                      Fortschritt einmal laden – danach lesen alle Stores synchron aus dem Zwischenspeicher
//   progressStorage    Ersatz für localStorage (getItem/setItem/removeItem) für alles, was Fortschritt ist.
//                      Schreiben geht sofort in den Zwischenspeicher und wird gebündelt an den Server geschickt.
//   register / login / logout   laden die Seite danach neu, damit jeder Store sauber mit dem Stand des
//                      (neuen) Accounts startet; der Arcade-Automat öffnet sich danach automatisch wieder.
//
// Einstellungen (Grafik, Tasten, …) bleiben bewusst im localStorage des Browsers.
// Ohne Login liefert progressStorage nichts und speichert nichts – die Arcade zeigt dann den Login.
//
// Gast (loginAsGuest): ohne Account, Spielername „Gast“ (im Multiplayer nummeriert der Server mehrere Gäste
// einer Lobby durch). Der Fortschritt liegt dann nur im localStorage dieses Browsers, nie in der Datenbank.
import { reactive } from 'vue'
import { HAS_ARENA_SERVER, CAN_CHOOSE_SERVER, arenaServer, normalizeServer, setArenaServer } from './hosting.js'

const TOKEN_KEY = 'omg-arcade-auth'
const GUEST_KEY = 'omg-arcade-guest'
const GUEST_PREFIX = 'omg-arcade-guest:' // Fortschritt des Gasts im localStorage
export const GUEST_NAME = 'Gast'
const REOPEN_KEY = 'omg-arcade-reopen'
const FLUSH_DELAY = 800
const RETRY_DELAY = 5000
const KEEPALIVE_LIMIT = 60 * 1024 // Browser erlauben keepalive-Anfragen nur bis 64 KB

export const account = reactive({
  user: null, // { id, username } bzw. Gast: { id: null, username: 'Gast', guest: true }
  status: 'idle', // idle | loading | ready | offline
  syncing: false,
  syncError: null,
})

let cache = new Map() // key → string
const dirty = new Map() // key → string | null (null = löschen)
const listeners = new Map() // key → Set(cb)
let flushTimer = null
let flushing = null
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('omg-arcade-progress') : null
channel?.unref?.() // Node (Tests): hält den Prozess nicht am Leben

// ---------- Server-Adresse ----------
/** Gleiche Adresse wie die Seite; mit eigener Server-Adresse (wss://host/warfare-ws, hosting.js) der Host daraus. */
export function apiBase(server = arenaServer()) {
  if (server) {
    const u = new URL(server)
    return `${u.protocol === 'wss:' ? 'https:' : 'http:'}//${u.host}`
  }
  return ''
}

/** Spielername in allen Arcade-Spielen = Benutzername des Accounts (nicht frei wählbar). */
export function playerName() {
  return account.user?.username ?? 'Spieler'
}

/** Als Gast gespielt? (Fortschritt nur lokal, keine Freunde/Chats) */
export function isGuest() {
  return !!account.user?.guest
}

export function authToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ohne localStorage kein dauerhaftes Login
  }
}

function guestFlag() {
  try {
    return localStorage.getItem(GUEST_KEY) === '1'
  } catch {
    return false
  }
}

function setGuestFlag(on) {
  try {
    if (on) localStorage.setItem(GUEST_KEY, '1')
    else localStorage.removeItem(GUEST_KEY)
  } catch {
    // ohne localStorage kein Gast-Modus über das Neuladen hinaus
  }
}

class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

async function api(path, { method = 'GET', body, timeout = 8000, keepalive = false, server } = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeout)
  const token = server === undefined ? authToken() : null // anderer Server: das alte Token gilt dort nicht
  let res
  try {
    res = await fetch(`${apiBase(server)}/arcade-api/${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
      keepalive,
    })
  } catch {
    throw new ApiError(
      CAN_CHOOSE_SERVER
        ? 'Server nicht erreichbar. Stimmt die Adresse und läuft OMGO-Arena-online.bat?'
        : 'Arcade-Server nicht erreichbar. Läuft der Server (OMGO-Arena-online.bat bzw. npm run arena)?',
      0,
    )
  } finally {
    clearTimeout(timer)
  }
  let data = null
  try {
    data = await res.json()
  } catch {
    // keine JSON-Antwort (z. B. Vite ohne Arena-Server)
  }
  if (!res.ok || !data) throw new ApiError(data?.error ?? `Arcade-Server antwortet nicht richtig (HTTP ${res.status}).`, res.status)
  return data
}

// ---------- Start ----------
/** Vor app.mount() aufrufen. Wirft nie – ohne Server startet die App einfach ohne Login. */
export async function initAccount() {
  // Artifact: nie ein Server → direkt als Gast. GitHub Pages ohne Server-Adresse: Login zeigen (dort kann man
  // die Adresse eintragen) oder weiter als Gast, wenn schon als Gast gespielt wurde.
  if (!HAS_ARENA_SERVER && !CAN_CHOOSE_SERVER) {
    account.user = { id: null, username: GUEST_NAME, guest: true }
    account.status = 'ready'
    return
  }
  if (!HAS_ARENA_SERVER || !authToken()) {
    if (guestFlag()) account.user = { id: null, username: GUEST_NAME, guest: true }
    account.status = 'ready'
    return
  }
  account.status = 'loading'
  try {
    const { user, saves } = await api('saves', { timeout: 5000 })
    cache = new Map(Object.entries(saves ?? {}).filter(([, v]) => typeof v === 'string'))
    account.user = user
    account.status = 'ready'
  } catch (err) {
    if (err.status === 401) {
      setToken(null) // Session abgelaufen → neu anmelden
      account.status = 'ready'
    } else {
      account.status = 'offline'
    }
  }
}

/** Nach Login/Logout: Arcade nach dem Neuladen wieder öffnen? (einmalig, von HeaderMenu abgefragt) */
export function consumeReopenFlag() {
  try {
    const v = sessionStorage.getItem(REOPEN_KEY)
    sessionStorage.removeItem(REOPEN_KEY)
    return v === '1'
  } catch {
    return false
  }
}

function reloadIntoArcade() {
  try {
    sessionStorage.setItem(REOPEN_KEY, '1')
  } catch {
    // dann eben ohne automatisches Öffnen
  }
  location.reload()
}

/**
 * Server-Adresse aus dem Login-Feld (nur GitHub Pages): undefined = die aktuelle nutzen, sonst die neue
 * (wss://host/warfare-ws). Wirft bei leerer oder ungültiger Eingabe.
 */
function chosenServer(input) {
  if (!CAN_CHOOSE_SERVER || input === undefined) return undefined
  const v = normalizeServer(input)
  if (!v) throw new ApiError(v === null ? 'Ungültige Server-Adresse.' : 'Bitte die Server-Adresse eintragen.', 0)
  return v === arenaServer() ? undefined : v
}

async function authenticate(path, username, password, serverInput) {
  const server = chosenServer(serverInput)
  const { token } = await api(path, { method: 'POST', body: { username, password }, server })
  if (server) setArenaServer(server)
  setToken(token)
  setGuestFlag(false)
  reloadIntoArcade()
}

export const register = (username, password, server) => authenticate('register', username, password, server)
export const login = (username, password, server) => authenticate('login', username, password, server)

/** Nur GitHub Pages: andere Server-Adresse übernehmen und neu verbinden (lädt die Seite neu). */
export function connectToServer(input) {
  setArenaServer(input)
  reloadIntoArcade()
}

/** Ohne Account spielen: Fortschritt nur im localStorage dieses Browsers. */
export function loginAsGuest(server) {
  // Gast mit Server-Adresse: Fortschritt lokal, Multiplayer über diesen Server
  if (CAN_CHOOSE_SERVER && server !== undefined && normalizeServer(server) !== null) setArenaServer(server)
  setToken(null)
  setGuestFlag(true)
  reloadIntoArcade()
}

export async function logout() {
  if (isGuest()) {
    setGuestFlag(false) // der lokale Gast-Fortschritt bleibt für das nächste Mal erhalten
    reloadIntoArcade()
    return
  }
  try {
    await flush()
  } catch {
    // nicht gespeicherte Änderungen gehen verloren – der Benutzer will sich abmelden
  }
  try {
    await api('logout', { method: 'POST', body: {} })
  } catch {
    // Session läuft serverseitig ohnehin ab
  }
  setToken(null)
  reloadIntoArcade()
}

/** Server war beim Start nicht erreichbar: erneut versuchen (lädt die Seite neu). */
export function retryConnection() {
  reloadIntoArcade()
}

// ---------- Synchronisation ----------
function schedule(delay = FLUSH_DELAY) {
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    flush().catch(() => {})
  }, delay)
}

/** Alle offenen Änderungen an den Server schicken. */
export async function flush({ keepalive = false } = {}) {
  if (flushing) await flushing.catch(() => {})
  if (!dirty.size || !account.user || account.user.guest) return
  const changes = Object.fromEntries(dirty)
  dirty.clear()
  account.syncing = true
  const body = { changes }
  const small = keepalive && JSON.stringify(body).length < KEEPALIVE_LIMIT
  flushing = api('saves', { method: 'PUT', body, keepalive: small, timeout: 15000 })
  try {
    await flushing
    account.syncError = null
  } catch (err) {
    // Nicht verlieren: zurück in die Warteschlange (neuere Änderungen haben Vorrang)
    for (const [k, v] of Object.entries(changes)) if (!dirty.has(k)) dirty.set(k, v)
    account.syncError = err.message
    if (err.status === 401) account.syncError = 'Sitzung abgelaufen – bitte neu anmelden.'
    else schedule(RETRY_DELAY)
    throw err
  } finally {
    flushing = null
    account.syncing = false
  }
}

if (typeof window !== 'undefined') {
  // Beim Schließen/Wechseln des Tabs sofort speichern
  window.addEventListener('pagehide', () => flush({ keepalive: true }).catch(() => {}))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush({ keepalive: true }).catch(() => {})
  })
}

// Andere Tabs desselben Accounts: Änderungen übernehmen (der schreibende Tab schickt sie an den Server)
channel?.addEventListener('message', (e) => {
  const { userId, key, value } = e.data ?? {}
  if (!account.user || account.user.guest || userId !== account.user.id || typeof key !== 'string') return
  if (value === null) cache.delete(key)
  else cache.set(key, value)
  dirty.delete(key)
  for (const cb of listeners.get(key) ?? []) cb(value)
})

// Gast: Änderungen anderer Tabs kommen über das storage-Event des localStorage
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!account.user?.guest || !e.key?.startsWith(GUEST_PREFIX)) return
    const key = e.key.slice(GUEST_PREFIX.length)
    for (const cb of listeners.get(key) ?? []) cb(e.newValue)
  })
}

const guestStorage = {
  getItem(key) {
    try {
      return localStorage.getItem(GUEST_PREFIX + key)
    } catch {
      return null
    }
  },
  setItem(key, value) {
    try {
      localStorage.setItem(GUEST_PREFIX + key, value)
    } catch {
      // Speicher voll oder gesperrt: Änderungen gelten nur für diese Sitzung
    }
  },
  removeItem(key) {
    try {
      localStorage.removeItem(GUEST_PREFIX + key)
    } catch {
      // egal
    }
  },
}

function changed(key, value) {
  dirty.set(key, value)
  schedule()
  channel?.postMessage({ userId: account.user.id, key, value })
}

/** localStorage-Ersatz für Fortschritt (gleiche Schnittstelle, Werte sind Strings). */
export const progressStorage = {
  getItem(key) {
    if (!account.user) return null
    if (account.user.guest) return guestStorage.getItem(key)
    return cache.has(key) ? cache.get(key) : null
  },
  setItem(key, value) {
    if (!account.user) return
    const v = String(value)
    if (account.user.guest) return guestStorage.setItem(key, v)
    if (cache.get(key) === v) return
    cache.set(key, v)
    changed(key, v)
  },
  removeItem(key) {
    if (account.user?.guest) return guestStorage.removeItem(key)
    if (!account.user || !cache.has(key)) return
    cache.delete(key)
    changed(key, null)
  },
  /** Änderungen aus anderen Tabs (cb erhält den neuen String oder null). */
  subscribe(key, cb) {
    if (!listeners.has(key)) listeners.set(key, new Set())
    listeners.get(key).add(cb)
    return () => listeners.get(key)?.delete(cb)
  },
}
