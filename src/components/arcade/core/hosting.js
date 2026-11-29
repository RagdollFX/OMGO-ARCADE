// Wo und wie die Arcade ausgeliefert wird (gesetzt beim Build, siehe vite.config.js):
//
//   npm run dev / build      lokal bzw. im LAN, Arena-Server unter derselben Adresse (Vite-Proxy oder --static)
//   npm run build:pages      GitHub Pages (Modus "static"): Arena-Server aus VITE_ARENA_SERVER oder im Login eingetragen
//   npm run build:artifact   Claude-Artifact (Modus "artifact"): nie ein Server erreichbar (CSP)
//   npm run deploy:build     Deploy-Paket für eine VM: Server unter derselben Adresse
//
// import.meta.env mit ?. – die Tests laden diese Module direkt in Node, dort gibt es kein import.meta.env.
const env = import.meta.env ?? {}

/**
 * Öffentlich ausgelieferte Version (Pages, Artifact, Deploy-Paket): nur die freigegebenen Menü-Songs
 * (core/menuMusic.js). Thumbnails für OMGO MEMORY stecken in keinem Build, siehe thumbsBase().
 */
export const PUBLIC_BUILD = env.VITE_PUBLIC_BUILD === '1'

// ---------- Server-Adresse ----------
// GitHub Pages (Modus "static"): Die Adresse kann zur Laufzeit gewählt werden – im Login-Feld oder per Link
// (?server=abc.trycloudflare.com). Sie wird im localStorage gemerkt und hat Vorrang vor VITE_ARENA_SERVER.
// So reicht ein Cloudflare-Quick-Tunnel (OMGO-Arena-online.bat), auch wenn sich seine Adresse ändert.
const SERVER_KEY = 'omg-arcade-server'

/** Darf der Benutzer die Server-Adresse selbst eintragen? (nur GitHub Pages) */
export const CAN_CHOOSE_SERVER = env.MODE === 'static'

/**
 * Eingabe (abc.trycloudflare.com, https://…, wss://…/warfare-ws) → wss://host/warfare-ws.
 * Leer → ''. Ungültig → null.
 */
export function normalizeServer(input) {
  let s = String(input ?? '').trim()
  if (!s) return ''
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`
  let u
  try {
    u = new URL(s)
  } catch {
    return null
  }
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol) || !u.hostname) return null
  const secure = u.protocol === 'https:' || u.protocol === 'wss:'
  return `${secure ? 'wss' : 'ws'}://${u.host}/warfare-ws`
}

function storedServer() {
  try {
    return localStorage.getItem(SERVER_KEY) || ''
  } catch {
    return ''
  }
}

/** Neue Server-Adresse merken ('' = zurück zur Standard-Adresse des Builds). Gibt die normalisierte Adresse zurück. */
export function setArenaServer(input) {
  const v = normalizeServer(input)
  if (v === null) throw new Error('Ungültige Server-Adresse.')
  try {
    if (v) localStorage.setItem(SERVER_KEY, v)
    else localStorage.removeItem(SERVER_KEY)
  } catch {
    // ohne localStorage gilt die Adresse nicht über das Neuladen hinaus
  }
  return v
}

// Link mit ?server=… (z. B. Einladungslink): Adresse übernehmen und aus der Adresszeile entfernen
if (CAN_CHOOSE_SERVER && typeof location !== 'undefined') {
  const params = new URLSearchParams(location.search)
  const fromLink = params.get('server')
  if (fromLink !== null) {
    if (normalizeServer(fromLink)) setArenaServer(fromLink)
    params.delete('server')
    const q = params.toString()
    history.replaceState(history.state, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`)
  }
}

/**
 * Adresse des Arena-Servers als wss://host/warfare-ws, oder '' = dieselbe Adresse wie die Seite.
 * (Artifact: nie ein Server.)
 */
export function arenaServer() {
  if (env.MODE === 'artifact') return ''
  // Build-Adresse darf auch als https://host oder host angegeben sein
  const built = normalizeServer(env.VITE_ARENA_SERVER) || ''
  if (CAN_CHOOSE_SERVER) {
    // Ein früher eingetragener Quick-Tunnel-Link ist nach dem Neustart des Servers tot: Gibt es eine feste
    // Adresse im Build, gewinnt sie über gemerkte *.trycloudflare.com-Einträge.
    const stored = storedServer()
    if (built && /\.trycloudflare\.com\//.test(stored)) return built
    return stored || built
  }
  return built
}

/** Ist ein Arena-Server erreichbar (Login, Spielstände, Multiplayer, Freunde/Chat)? Sonst direkt als Gast. */
export const HAS_ARENA_SERVER = env.MODE === 'artifact' ? false : env.MODE === 'static' ? !!arenaServer() : true

/**
 * Woher OMGO MEMORY die Creative-Thumbnails holt (mit abschließendem /), oder null = nur Platzhalter.
 * Die Bilder stecken in keinem Build und keinem Repository: Sie kommen ausschließlich vom Arena-Server
 * (/thumbs/, server/warfare-server.mjs --thumbs). Im Vite-Dev-Server liefert Vite sie aus dem lokalen Ordner.
 */
export function thumbsBase() {
  if (env.DEV) return `${env.BASE_URL ?? '/'}thumbs/`
  if (!HAS_ARENA_SERVER) return null
  const server = arenaServer()
  if (!server) return '/thumbs/' // App kommt vom Arena-Server selbst (OMGO-Arena-online.bat, VM)
  const u = new URL(server)
  return `${u.protocol === 'wss:' ? 'https:' : 'http:'}//${u.host}/thumbs/`
}
