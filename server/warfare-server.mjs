// OMGO WARFARE – lokaler Multiplayer-Server (Node.js + ws).
// Derselbe Prozess bedient auch OMGO RACING (WebSocket-Pfad /racing-ws, siehe server/racing-lobby.mjs).
//
// Läuft auf dem Rechner eines Entwicklers im LAN. Mitspieler brauchen nur den Browser.
// Der Server ist autoritativ: Er simuliert jedes Match mit derselben Spiellogik wie der Solo-Modus
// (src/components/arcade/games/omgo-warfare/shared), prüft alle Eingaben und entscheidet über Treffer,
// Schaden, Kills und Credits. Clients schicken nur Tasten + Blickrichtung.
//
// Start:   npm run arena              (Vite im LAN + dieser Server)
//          npm run arena:server       (nur dieser Server)
// Optionen: --port 3101  --host 0.0.0.0  --static dist   (liefert zusätzlich die gebaute App aus)
//           --thumbs <ordner>  Creative-Thumbnails für OMGO MEMORY unter /thumbs/ (Standard: thumbs-public/)
//           --db data/arcade.db   (SQLite-Datei der Arcade-Accounts, siehe server/accounts.mjs)
//
// Später auf einen zentralen Server umziehen: dieselbe Datei dort starten (ggf. mit --static dist hinter
// einem Reverse-Proxy mit TLS) und im Client VITE_ARENA_SERVER setzen (siehe client/net/connection.js).
import http from 'node:http'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import {
  NET, TICK, TICK_RATE, MATCH_DEFAULTS, MATCH_LIMITS, MODES, BOT_DIFFICULTY, WEAPON_ORDER,
} from '../src/components/arcade/games/omgo-warfare/shared/config.js'
import { MAPS } from '../src/components/arcade/games/omgo-warfare/shared/maps/index.js'
import { createMatch } from '../src/components/arcade/games/omgo-warfare/shared/match.js'
import { encodeSnapshot, decodeInput, toView, MSG } from '../src/components/arcade/games/omgo-warfare/shared/protocol.js'
import { computeRewards } from '../src/components/arcade/games/omgo-warfare/shared/rewards.js'
import { randomBotSkins } from '../src/components/arcade/games/omgo-warfare/shared/skins.js'
import { createRacingService } from './racing-lobby.mjs'
import { createAccountService } from './accounts.mjs'
import { createSocialService } from './social.mjs'
import { createYoutubeSearch } from './youtube-search.mjs'
import { createCrawlerTelemetry } from './crawler-telemetry.mjs'
import { pickBotNames } from '../src/components/arcade/botNames.js'
import { GUEST_NAME, nameGuests, releaseGuest } from './guests.mjs'

const SNAPSHOT_EVERY = Math.round(TICK_RATE / NET.snapshotRate)
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function lanAddresses() {
  const out = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address)
    }
  }
  // Private Netze zuerst (192.168 / 10 / 172.16–31)
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3)
  return out.sort((a, b) => rank(a) - rank(b))
}

// ---------- Validierung ----------
const cleanName = (n) =>
  String(n ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 16) || 'Spieler'

function cleanSkins(skins) {
  const out = {}
  if (!skins || typeof skins !== 'object') return out
  for (const w of WEAPON_ORDER) {
    const id = skins[w]
    if (typeof id === 'string' && /^[a-z0-9-]{1,40}$/.test(id)) out[w] = id
  }
  return out
}

const int = (v, [min, max], d) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v)))) : d)

export function cleanSettings(s = {}, prev = MATCH_DEFAULTS) {
  return {
    mode: MODES[s.mode]?.available ? s.mode : prev.mode,
    map: MAPS[s.map] ? s.map : prev.map,
    duration: int(s.duration, MATCH_LIMITS.duration, prev.duration),
    killLimit: int(s.killLimit, MATCH_LIMITS.killLimit, prev.killLimit),
    bots: int(s.bots, MATCH_LIMITS.bots, prev.bots),
    difficulty: BOT_DIFFICULTY[s.difficulty] ? s.difficulty : prev.difficulty,
  }
}

// ---------- Server ----------
/**
 * @param db              SQLite-Datei der Accounts (Standard data/arcade.db), ':memory:' für Tests
 * @param requireAccount  Multiplayer nur mit gültigem Account-Login oder als Gast (Standard: ja)
 */
export function createArenaServer({
  port = NET.defaultPort,
  host = '0.0.0.0',
  staticDir = null,
  thumbsDir = null,
  log = console.log,
  db = undefined,
  requireAccount = true,
} = {}) {
  const accounts = createAccountService({ dbPath: db, log })
  const youtubeSearch = createYoutubeSearch({ accounts, log })
  // OMGO CRAWLER: anonyme Run-Protokolle für die Spielanalyse (npm run crawler:report)
  const crawlerTelemetry = createCrawlerTelemetry({ db: accounts.db, log })
  const clients = new Map() // id → client
  const tokens = new Map() // token → client
  const lobbies = new Map() // code → lobby
  let nextClientId = 1

  // ---------- HTTP (Status + optional statische App) ----------
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (youtubeSearch.handleHttp(req, res, url)) return // vor der Account-API (gleiches Präfix)
    if (accounts.handleHttp(req, res, url)) return
    if (crawlerTelemetry.handleHttp(req, res, url)) return
    if (url.pathname === '/warfare-health' || url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
      res.end(JSON.stringify({ ok: true, lobbies: lobbies.size, clients: clients.size, racing: racing.stats(), social: social.stats(), lan: lanAddresses(), port }))
      return
    }
    // OMGO MEMORY: Creative-Thumbnails nur von hier (nie in einem Build), mit CORS für GitHub Pages
    if (url.pathname.startsWith('/thumbs/')) return serveThumb(thumbsDir, url.pathname.slice('/thumbs'.length), res)
    if (staticDir) return serveStatic(staticDir, url.pathname, res)
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('OMGO Arena-Server läuft. WebSocket-Pfade: ' + NET.path + ' (Warfare), ' + racing.path + ' (Racing)')
  })

  // WebSockets nach Pfad verteilen: /warfare-ws → Arena, /racing-ws → OMGO RACING (gleicher Port)
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  const racing = createRacingService({ log, lanAddresses, port, accounts, requireAccount })
  // Freundesliste, Chat, Einladungen, Anrufe (server/social.mjs)
  const social = createSocialService({ accounts, log })
  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url, 'http://x').pathname
    if (pathname === NET.path) wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
    else if (pathname === racing.path) racing.handleUpgrade(req, socket, head)
    else if (pathname === social.path) social.handleUpgrade(req, socket, head)
    else socket.destroy()
  })

  function send(client, msg) {
    if (client.ws && client.ws.readyState === 1) client.ws.send(JSON.stringify(msg))
  }
  function sendBinary(client, buf) {
    if (client.ws && client.ws.readyState === 1 && client.ws.bufferedAmount < 256 * 1024) client.ws.send(buf)
  }

  // ---------- Lobbys ----------
  function newCode() {
    for (;;) {
      let code = ''
      for (let i = 0; i < 5; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]
      if (!lobbies.has(code)) return code
    }
  }

  function lobbyView(lobby) {
    return {
      code: lobby.code,
      hostId: lobby.hostId,
      state: lobby.state,
      public: lobby.isPublic,
      settings: lobby.settings,
      maxPlayers: MATCH_DEFAULTS.maxPlayers,
      members: [...lobby.members].map((id) => {
        const c = clients.get(id)
        return { id, name: c.name, connected: c.connected, ping: Math.round(c.rtt ?? 0), host: id === lobby.hostId }
      }),
      match: lobby.match
        ? { phase: lobby.match.phase, timeLeft: Math.round(lobby.match.timeLeft) }
        : null,
    }
  }

  function broadcastLobby(lobby) {
    const view = lobbyView(lobby)
    for (const id of lobby.members) send(clients.get(id), { t: 'lobby', lobby: view })
  }

  // Server-Browser: Kurzinfo zu allen öffentlichen Lobbys (keine Client-IDs, keine Tokens)
  function browseList() {
    const list = []
    for (const l of lobbies.values()) {
      if (!l.isPublic) continue
      const members = humansIn(l).filter(Boolean)
      const players = members.length
      list.push({
        code: l.code,
        host: clients.get(l.hostId)?.name ?? members[0]?.name ?? '?',
        players,
        maxPlayers: MATCH_DEFAULTS.maxPlayers,
        bots: Math.min(l.settings.bots, Math.max(0, MATCH_DEFAULTS.maxPlayers - players)),
        state: l.match ? 'playing' : 'lobby',
        map: l.settings.map,
        mode: l.settings.mode,
        difficulty: l.settings.difficulty,
        timeLeft: l.match ? Math.round(l.match.timeLeft) : null,
      })
    }
    // Wartende Lobbys zuerst, dann nach Spielerzahl
    return list.sort((a, b) => (a.state === 'lobby' ? 0 : 1) - (b.state === 'lobby' ? 0 : 1) || b.players - a.players)
  }

  function humansIn(lobby) {
    return [...lobby.members].map((id) => clients.get(id))
  }

  // Mehrere Gäste in einer Lobby: „Gast 1“, „Gast 2“ … (auch im laufenden Match)
  function renameGuests(lobby) {
    const changed = nameGuests(humansIn(lobby).filter(Boolean))
    if (!lobby.match) return
    for (const c of changed) {
      const p = c.playerId ? lobby.match.players.get(c.playerId) : null
      if (p) p.name = c.name
    }
    if (changed.length) sendRoster(lobby)
  }

  function joinLobby(client, lobby) {
    if (client.lobby === lobby.code) return broadcastLobby(lobby)
    if (client.lobby) leaveLobby(client)
    // Menschen haben Vorrang: Bots machen im laufenden Match Platz (addToMatch)
    if (lobby.members.size >= MATCH_DEFAULTS.maxPlayers) {
      return send(client, { t: 'error', code: 'full', message: 'Die Lobby ist voll.' })
    }
    lobby.members.add(client.id)
    client.lobby = lobby.code
    if (!lobby.hostId || !clients.get(lobby.hostId)?.connected) lobby.hostId = client.id
    renameGuests(lobby)
    log(`[lobby ${lobby.code}] ${client.name} beigetreten (${lobby.members.size} Spieler)`)
    if (lobby.match && lobby.match.phase !== 'ended') addToMatch(lobby, client)
    broadcastLobby(lobby)
  }

  function leaveLobby(client) {
    const lobby = lobbies.get(client.lobby)
    client.lobby = null
    if (!lobby) return
    lobby.members.delete(client.id)
    if (lobby.match && client.playerId) lobby.match.removePlayer(client.playerId)
    client.playerId = null
    log(`[lobby ${lobby.code}] ${client.name} hat verlassen`)
    releaseGuest(client)
    if (lobby.hostId === client.id) {
      const next = humansIn(lobby).find((c) => c.connected) ?? humansIn(lobby)[0]
      lobby.hostId = next ? next.id : null
    }
    if (!lobby.members.size) return closeLobby(lobby)
    renameGuests(lobby)
    broadcastLobby(lobby)
    sendRoster(lobby)
  }

  function closeLobby(lobby) {
    stopMatch(lobby)
    lobbies.delete(lobby.code)
    log(`[lobby ${lobby.code}] geschlossen`)
  }

  // ---------- Match ----------
  function rosterOf(match) {
    return [...match.players.values()].map((p) => ({ id: p.id, name: p.name, isBot: p.isBot, color: p.color, skins: p.skins }))
  }

  function sendRoster(lobby) {
    if (!lobby.match) return
    const players = rosterOf(lobby.match)
    for (const c of humansIn(lobby)) send(c, { t: 'roster', players })
  }

  function sendStart(lobby, client) {
    const m = lobby.match
    send(client, {
      t: 'start',
      you: client.playerId,
      seed: m.seed,
      tick: m.tick,
      settings: m.settings,
      players: rosterOf(m),
      scoreboard: m.scoreboard(),
    })
  }

  function addToMatch(lobby, client) {
    const m = lobby.match
    // Volle Lobby: ein Bot macht Platz für den Menschen
    if (m.players.size >= MATCH_DEFAULTS.maxPlayers) {
      const bot = [...m.players.values()].find((p) => p.isBot)
      if (bot) m.removePlayer(bot.id)
    }
    const p = m.addPlayer({ name: client.name, skins: client.skins })
    client.playerId = p.id
    sendStart(lobby, client)
    sendRoster(lobby)
  }

  function startMatch(lobby) {
    stopMatch(lobby)
    const st = lobby.settings
    const m = createMatch({
      ...st,
      lagComp: true,
      countdown: MATCH_DEFAULTS.countdown,
      seed: crypto.randomInt(2 ** 31),
      maxInputQueue: NET.maxInputQueue,
    })
    lobby.match = m
    lobby.state = 'playing'
    lobby.results = null
    for (const c of humansIn(lobby)) {
      const p = m.addPlayer({ name: c.name, skins: c.skins })
      c.playerId = p.id
    }
    const free = MATCH_DEFAULTS.maxPlayers - m.players.size
    const names = pickBotNames(Math.min(st.bots, free))
    for (let i = 0; i < Math.min(st.bots, free); i++) {
      m.addPlayer({ name: `[BOT] ${names[i]}`, isBot: true, difficulty: st.difficulty, skins: randomBotSkins(Math.random) })
    }
    m.drainEvents()
    for (const c of humansIn(lobby)) sendStart(lobby, c)
    broadcastLobby(lobby)
    log(`[lobby ${lobby.code}] Match gestartet: ${m.players.size} Spieler (${st.bots} Bots, ${st.difficulty}), Map ${st.map}`)

    // Feste 60-Hz-Schleife mit Zeitakkumulator (setInterval allein ist zu ungenau)
    let last = performance.now()
    let acc = 0
    let pending = []
    let scoreDirty = true
    lobby.loop = setInterval(() => {
      const now = performance.now()
      acc += Math.min(0.25, (now - last) / 1000)
      last = now
      while (acc >= TICK) {
        acc -= TICK
        m.step()
        for (const e of m.drainEvents()) {
          pending.push(e)
          if (e.t === 'kill' || e.t === 'join' || e.t === 'leave') scoreDirty = true
        }
        if (m.tick % SNAPSHOT_EVERY === 0 || m.phase === 'ended') {
          flush()
        }
        if (m.phase === 'ended') {
          finishMatch(lobby)
          return
        }
      }
    }, 4)

    function flush() {
      const members = humansIn(lobby)
      if (pending.length) {
        const msg = { t: 'ev', list: pending }
        for (const c of members) send(c, msg)
        pending = []
      }
      if (scoreDirty || m.tick % TICK_RATE === 0) {
        const msg = { t: 'score', list: m.scoreboard(), timeLeft: m.timeLeft }
        for (const c of members) send(c, msg)
        scoreDirty = false
      }
      for (const c of members) {
        const p = c.playerId ? m.players.get(c.playerId) : null
        sendBinary(c, encodeSnapshot(m, p))
      }
    }
  }

  function finishMatch(lobby) {
    const m = lobby.match
    clearInterval(lobby.loop)
    lobby.loop = null
    const results = m.results()
    const humans = results.filter((r) => !r.isBot).length
    for (const c of humansIn(lobby)) {
      const r = results.find((x) => x.id === c.playerId)
      const reward = r
        ? computeRewards(r, {
            solo: false,
            participants: results.length,
            humanKills: r.humanKills,
            playedRatio: r.playedTicks / Math.max(1, m.tick),
          })
        : { total: 0, items: [] }
      send(c, { t: 'end', reason: m.endReason, results, reward, humans })
    }
    lobby.results = results
    lobby.state = 'lobby'
    lobby.match = null
    for (const c of humansIn(lobby)) c.playerId = null
    broadcastLobby(lobby)
    log(`[lobby ${lobby.code}] Match beendet (${m.endReason}), Sieger: ${results[0]?.name}`)
  }

  function stopMatch(lobby) {
    if (lobby.loop) clearInterval(lobby.loop)
    lobby.loop = null
    lobby.match = null
  }

  // ---------- Verbindungen ----------
  wss.on('connection', (ws, req) => {
    const client = {
      id: nextClientId++,
      ws,
      name: 'Spieler',
      skins: {},
      token: crypto.randomUUID(),
      lobby: null,
      playerId: null,
      connected: true,
      rtt: 0,
      alive: true,
      goneTimer: null,
    }
    let current = client // kann bei Wiederverbindung auf einen alten Client wechseln
    clients.set(client.id, client)
    tokens.set(client.token, client)
    log(`[conn] Client ${client.id} verbunden von ${req.socket.remoteAddress}`)

    ws.on('pong', () => (current.alive = true))

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const view = toView(data)
        if (view.byteLength && view.getUint8(0) === MSG.INPUT) {
          const cmd = decodeInput(view)
          const lobby = lobbies.get(current.lobby)
          if (cmd && lobby?.match && current.playerId) lobby.match.queueInput(current.playerId, cmd)
        }
        return
      }
      let msg
      try {
        msg = JSON.parse(data.toString())
      } catch {
        return
      }
      if (!msg || typeof msg.t !== 'string') return
      handle(msg)
    })

    function handle(msg) {
      const c = current
      const lobby = lobbies.get(c.lobby)
      switch (msg.t) {
        case 'hello': {
          if (msg.version !== NET.protocolVersion) {
            send(c, { t: 'error', code: 'version', message: 'Client und Server haben unterschiedliche Versionen. Bitte Seite neu laden.' })
            return
          }
          // Mit Arcade-Account (Name = Benutzername, nicht frei wählbar) oder als Gast (Name „Gast“)
          const user = accounts.userForToken(msg.auth)
          const guest = !user && msg.guest === true
          if (!user && !guest && requireAccount) {
            send(c, { t: 'error', code: 'auth', message: 'Bitte zuerst im OMGO Arcade anmelden.' })
            return
          }
          // Wiederverbindung mit gültigem Token: alten Spieler übernehmen (nur derselbe Account)
          const old = typeof msg.token === 'string' ? tokens.get(msg.token) : null
          if (old && old !== c && !old.connected && old.userId === (user?.id ?? null)) {
            clearTimeout(old.goneTimer)
            clients.delete(c.id)
            tokens.delete(c.token)
            old.ws = ws
            old.connected = true
            old.alive = true
            current = old
            log(`[conn] ${old.name} hat sich wieder verbunden`)
          }
          current.userId = user?.id ?? null
          if (!guest) current.guestNo = null
          current.guest = guest
          current.name = user ? user.username : guest ? GUEST_NAME : cleanName(msg.name)
          current.skins = cleanSkins(msg.skins)
          send(current, {
            t: 'welcome',
            clientId: current.id,
            token: current.token,
            lan: lanAddresses(),
            port,
            version: NET.protocolVersion,
          })
          const l = lobbies.get(current.lobby)
          if (l) {
            renameGuests(l)
            broadcastLobby(l)
            if (l.match && current.playerId && l.match.players.has(current.playerId)) sendStart(l, current)
          }
          return
        }
        case 'create': {
          const code = newCode()
          const l = {
            code,
            hostId: c.id,
            members: new Set(),
            settings: cleanSettings(msg.settings ?? {}),
            state: 'lobby',
            isPublic: msg.public !== false,
            match: null,
            loop: null,
            results: null,
          }
          lobbies.set(code, l)
          log(`[lobby ${code}] erstellt von ${c.name}`)
          joinLobby(c, l)
          return
        }
        case 'join': {
          const l = lobbies.get(String(msg.code ?? '').toUpperCase().trim())
          if (!l) return send(c, { t: 'error', code: 'notFound', message: 'Lobby nicht gefunden. Ist der Code richtig und läuft die Lobby noch?' })
          joinLobby(c, l)
          return
        }
        case 'leave':
          leaveLobby(c)
          send(c, { t: 'left' })
          return
        case 'list':
          send(c, { t: 'lobbies', list: browseList() })
          return
        case 'visibility':
          if (!lobby || lobby.hostId !== c.id) return
          lobby.isPublic = msg.public !== false
          broadcastLobby(lobby)
          return
        case 'settings':
          if (!lobby || lobby.hostId !== c.id || lobby.match) return
          lobby.settings = cleanSettings(msg.settings ?? {}, lobby.settings)
          broadcastLobby(lobby)
          return
        case 'start':
          if (!lobby || lobby.hostId !== c.id || lobby.match) return
          startMatch(lobby)
          return
        case 'endMatch':
          // Lobby-Leader bricht das laufende Match ab (Ergebnisse werden trotzdem ausgewertet)
          if (lobby?.match && lobby.hostId === c.id) lobby.match.end('host')
          return
        case 'skins':
          c.skins = cleanSkins(msg.skins)
          return
        case 'ping':
          send(c, { t: 'pong', t0: msg.t0 })
          if (Number.isFinite(msg.rtt)) c.rtt = Math.max(0, Math.min(9999, msg.rtt))
          return
        default:
      }
    }

    ws.on('close', () => {
      const c = current
      if (c.ws !== ws) return // bereits durch neue Verbindung ersetzt
      c.connected = false
      c.ws = null
      log(`[conn] ${c.name} getrennt`)
      const lobby = lobbies.get(c.lobby)
      if (lobby) {
        if (lobby.hostId === c.id) {
          const next = humansIn(lobby).find((x) => x.connected)
          if (next) lobby.hostId = next.id
        }
        broadcastLobby(lobby)
      }
      // Nach der Schonfrist endgültig entfernen
      c.goneTimer = setTimeout(() => {
        if (c.connected) return
        if (c.lobby) leaveLobby(c)
        clients.delete(c.id)
        tokens.delete(c.token)
      }, NET.reconnectGrace * 1000)
    })
  })

  // Heartbeat: tote Verbindungen erkennen
  const heartbeat = setInterval(() => {
    for (const c of clients.values()) {
      if (!c.ws) continue
      if (!c.alive) {
        c.ws.terminate()
        continue
      }
      c.alive = false
      c.ws.ping()
    }
  }, 5000)

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      const actual = server.address().port
      resolve({
        port: actual,
        lobbies,
        clients,
        racing,
        close() {
          clearInterval(heartbeat)
          racing.close()
          social.close()
          accounts.close()
          for (const l of lobbies.values()) stopMatch(l)
          for (const c of clients.values()) c.ws?.terminate()
          wss.close()
          return new Promise((r) => server.close(() => r()))
        },
      })
    })
  })
}

// ---------- Statische Dateien (optional, für den späteren Betrieb ohne Vite) ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.webp': 'image/webp', '.gif': 'image/gif', '.eot': 'application/vnd.ms-fontobject',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.glb': 'model/gltf-binary', '.wasm': 'application/wasm',
}

function serveStatic(root, pathname, res) {
  const base = path.resolve(root)
  let file = path.resolve(base, '.' + decodeURIComponent(pathname))
  if (!file.startsWith(base)) {
    res.writeHead(403)
    return res.end()
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(base, 'index.html')
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404)
      return res.end('Nicht gefunden')
    }
    // Vite-Assets tragen einen Hash im Namen und ändern sich nie; index.html immer frisch holen (neue Builds)
    const immutable = path.relative(base, file).startsWith('assets' + path.sep)
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    res.end(data)
  })
}

// Thumbnails für OMGO MEMORY: nur Dateien aus thumbsDir, kein Fallback auf index.html (dann nimmt Memory Platzhalter)
function serveThumb(root, pathname, res) {
  const cors = { 'access-control-allow-origin': '*' }
  let file = null
  if (root) {
    const base = path.resolve(root)
    try {
      file = path.resolve(base, '.' + decodeURIComponent(pathname))
    } catch {
      file = null
    }
    if (file && (!file.startsWith(base + path.sep) || !/\.(webp|json)$/.test(file))) file = null
  }
  if (!file) {
    res.writeHead(404, cors)
    return res.end()
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, cors)
      return res.end()
    }
    res.writeHead(200, {
      ...cors,
      'content-type': MIME[path.extname(file)],
      'cache-control': file.endsWith('.json') ? 'no-cache' : 'public, max-age=86400',
    })
    res.end(data)
  })
}

// ---------- Direkter Start: node server/warfare-server.mjs ----------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, d) => {
    const i = process.argv.indexOf(`--${name}`)
    return i > -1 ? process.argv[i + 1] : d
  }
  const port = Number(arg('port', process.env.WARFARE_PORT ?? NET.defaultPort))
  const host = arg('host', '0.0.0.0')
  const staticDir = arg('static', null)
  const db = arg('db', undefined)
  // Memory-Thumbnails: Standard ist die freigegebene Auswahl thumbs-public/ (liegt nur lokal, nicht im Repository)
  const defaultThumbs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'thumbs-public')
  const thumbsDir = arg('thumbs', fs.existsSync(defaultThumbs) ? defaultThumbs : null)
  createArenaServer({ port, host, staticDir, thumbsDir, db })
    .then((s) => {
      console.log(`\n  OMGO WARFARE Server läuft auf Port ${s.port}`)
      console.log(thumbsDir ? `  Memory-Thumbnails: ${thumbsDir}` : '  Memory-Thumbnails: keine (Memory nutzt Platzhalter)')
      for (const ip of lanAddresses()) console.log(`  LAN: ws://${ip}:${s.port}${NET.path}${staticDir ? `   App: http://${ip}:${s.port}/` : ''}`)
      console.log('')
    })
    .catch((err) => {
      if (err.code === 'EADDRINUSE') console.error(`Port ${port} ist belegt. Läuft der Server schon? Anderer Port: --port 3102`)
      else console.error(err)
      process.exit(1)
    })
}
