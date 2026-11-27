// OMGO RACING – Lobbys und serverautoritative Rennen.
//
// Kein eigener Server: Dieses Modul hängt sich an den bestehenden Arena-Server (server/warfare-server.mjs)
// und bedient dort den WebSocket-Pfad NET.path ('/racing-ws'). Gleicher Prozess, gleicher Port, gleicher
// Startbefehl (npm run warfare), gleiche Konzepte wie OMGO WARFARE: Lobby-Code, Lobby-Leader, Einladungslink,
// Wiederverbindung per Token, Heartbeat, Bots auf dem Host.
//
// Der Server simuliert das Rennen mit derselben Logik wie der Offline-Modus (src/…/omgo-racing/shared).
// Clients schicken nur Eingaben (Tasten + Lenkung); Positionen, Items, Treffer, Runden, Plätze und
// Belohnungen entscheidet der Server.
import crypto from 'node:crypto'
import { WebSocketServer } from 'ws'
import { NET, TICK, TICK_RATE, RACE, RACE_DEFAULTS, RACE_LIMITS, BOT_DIFFICULTY, ITEM_FREQUENCY } from '../src/components/arcade/games/omgo-racing/shared/config.js'
import { pickBotNames } from '../src/components/arcade/botNames.js'
import { TRACK_DEFS } from '../src/components/arcade/games/omgo-racing/shared/tracks/index.js'
import { createRace } from '../src/components/arcade/games/omgo-racing/shared/race.js'
import { encodeSnapshot, decodeInput, toView, MSG, raceStatus } from '../src/components/arcade/games/omgo-racing/shared/protocol.js'
import { computeRaceRewards } from '../src/components/arcade/games/omgo-racing/shared/rewards.js'
import { cleanCosmetics, randomBotCosmetics } from '../src/components/arcade/games/omgo-racing/shared/cosmetics.js'
import { GUEST_NAME, nameGuests, releaseGuest } from './guests.mjs'

const SNAPSHOT_EVERY = Math.round(TICK_RATE / NET.snapshotRate)
const STATUS_EVERY = Math.round(TICK_RATE / NET.statusRate)
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const cleanName = (n) =>
  String(n ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 16) || 'Spieler'

const int = (v, [min, max], d) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v)))) : d)

export function cleanRaceSettings(s = {}, prev = RACE_DEFAULTS) {
  return {
    track: TRACK_DEFS[s.track] ? s.track : prev.track,
    laps: int(s.laps, RACE_LIMITS.laps, prev.laps),
    bots: int(s.bots, RACE_LIMITS.bots, prev.bots),
    difficulty: BOT_DIFFICULTY[s.difficulty] ? s.difficulty : prev.difficulty,
    items: ITEM_FREQUENCY[s.items] ? s.items : prev.items,
    mode: 'race',
  }
}

/**
 * @param lanAddresses  () → [ip] (vom Arena-Server)
 * @returns { handleUpgrade(req, socket, head), stats(), close() }
 */
export function createRacingService({ log = console.log, lanAddresses = () => [], port = 0, accounts = null, requireAccount = false } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 })
  const clients = new Map()
  const tokens = new Map()
  const lobbies = new Map()
  let nextClientId = 1

  const send = (c, msg) => c?.ws?.readyState === 1 && c.ws.send(JSON.stringify(msg))
  const sendBinary = (c, buf) => c?.ws?.readyState === 1 && c.ws.bufferedAmount < 256 * 1024 && c.ws.send(buf)

  function newCode() {
    for (;;) {
      let code = ''
      for (let i = 0; i < 5; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]
      if (!lobbies.has(code)) return code
    }
  }

  const humansIn = (lobby) => [...lobby.members].map((id) => clients.get(id)).filter(Boolean)

  function lobbyView(lobby) {
    return {
      code: lobby.code,
      hostId: lobby.hostId,
      state: lobby.state,
      public: lobby.isPublic,
      settings: lobby.settings,
      maxPlayers: RACE.maxRacers,
      members: humansIn(lobby).map((c) => ({ id: c.id, name: c.name, connected: c.connected, ping: Math.round(c.rtt ?? 0), host: c.id === lobby.hostId })),
      race: lobby.race ? { phase: lobby.race.phase, track: lobby.race.trackId } : null,
    }
  }

  function broadcastLobby(lobby) {
    const view = lobbyView(lobby)
    for (const c of humansIn(lobby)) send(c, { t: 'lobby', lobby: view })
  }

  // Server-Browser: Kurzinfo zu allen öffentlichen Lobbys (keine Client-IDs, keine Tokens)
  function browseList() {
    const list = []
    for (const l of lobbies.values()) {
      if (!l.isPublic) continue
      const members = humansIn(l)
      const players = members.length
      list.push({
        code: l.code,
        host: clients.get(l.hostId)?.name ?? members[0]?.name ?? '?',
        players,
        maxPlayers: RACE.maxRacers,
        bots: Math.min(l.settings.bots, Math.max(0, RACE.maxRacers - players)),
        state: l.race ? 'racing' : 'lobby',
        track: l.settings.track,
        laps: l.settings.laps,
        items: l.settings.items,
        difficulty: l.settings.difficulty,
      })
    }
    // Wartende Lobbys zuerst, dann nach Spielerzahl
    return list.sort((a, b) => (a.state === 'lobby' ? 0 : 1) - (b.state === 'lobby' ? 0 : 1) || b.players - a.players)
  }

  // Mehrere Gäste in einer Lobby: „Gast 1“, „Gast 2“ … (auch im laufenden Rennen)
  function renameGuests(lobby) {
    const changed = nameGuests(humansIn(lobby))
    if (!lobby.race) return
    for (const c of changed) {
      const k = c.kartId != null ? lobby.race.byId.get(c.kartId) : null
      if (k) k.name = c.name
    }
    if (changed.length) sendRoster(lobby)
  }

  function joinLobby(c, lobby) {
    if (c.lobby === lobby.code) return broadcastLobby(lobby)
    if (c.lobby) leaveLobby(c)
    if (lobby.members.size >= RACE.maxRacers) return send(c, { t: 'error', code: 'full', message: 'Die Lobby ist voll (max. 8 Fahrer).' })
    lobby.members.add(c.id)
    c.lobby = lobby.code
    if (!lobby.hostId || !clients.get(lobby.hostId)?.connected) lobby.hostId = c.id
    renameGuests(lobby)
    log(`[racing ${lobby.code}] ${c.name} beigetreten (${lobby.members.size})`)
    broadcastLobby(lobby)
    // Läuft ein Rennen: als Zuschauer dazuschalten (nächstes Rennen fährt man mit)
    if (lobby.race) sendStart(lobby, c)
  }

  function leaveLobby(c) {
    const lobby = lobbies.get(c.lobby)
    c.lobby = null
    if (!lobby) return
    lobby.members.delete(c.id)
    if (lobby.race && c.kartId != null) {
      // Kart bleibt im Rennen und wird von einem Bot übernommen
      lobby.race.setBot(c.kartId, true, 'normal')
      const k = lobby.race.byId.get(c.kartId)
      if (k) k.name = `${c.name} (Bot)`
    }
    c.kartId = null
    log(`[racing ${lobby.code}] ${c.name} hat verlassen`)
    releaseGuest(c)
    if (lobby.hostId === c.id) {
      const next = humansIn(lobby).find((x) => x.connected) ?? humansIn(lobby)[0]
      lobby.hostId = next?.id ?? null
    }
    if (!lobby.members.size) return closeLobby(lobby)
    renameGuests(lobby)
    broadcastLobby(lobby)
    sendRoster(lobby)
  }

  function closeLobby(lobby) {
    stopRace(lobby)
    lobbies.delete(lobby.code)
    log(`[racing ${lobby.code}] geschlossen`)
  }

  // ---------- Rennen ----------
  const rosterOf = (race) => race.karts.map((k) => ({ id: k.id, name: k.name, isBot: k.isBot, color: k.color, cosmetics: k.cosmetics }))

  function sendRoster(lobby) {
    if (!lobby.race) return
    const msg = { t: 'roster', racers: rosterOf(lobby.race) }
    for (const c of humansIn(lobby)) send(c, msg)
  }

  function sendStart(lobby, c) {
    const r = lobby.race
    send(c, {
      t: 'start',
      you: c.kartId ?? null,
      seed: r.seed,
      settings: { track: r.trackId, laps: r.laps, items: r.itemsSetting, mode: 'race', difficulty: lobby.settings.difficulty },
      racers: rosterOf(r),
      tick: r.tick,
    })
  }

  function startRace(lobby) {
    stopRace(lobby)
    const st = lobby.settings
    const humans = humansIn(lobby)
    const racers = []
    // Startaufstellung: Menschen zufällig gemischt, Bots dahinter
    for (const c of humans.slice().sort(() => Math.random() - 0.5)) racers.push({ name: c.name, isBot: false, cosmetics: c.cosmetics, clientId: c.id })
    const free = RACE.maxRacers - racers.length
    const names = pickBotNames(Math.min(st.bots, free))
    for (let i = 0; i < Math.min(st.bots, free); i++) {
      racers.push({ name: `[BOT] ${names[i]}`, isBot: true, difficulty: st.difficulty, cosmetics: randomBotCosmetics(Math.random) })
    }
    racers.forEach((r, i) => (r.id = i + 1))
    const race = createRace({ track: st.track, laps: st.laps, items: st.items, mode: 'race', seed: crypto.randomInt(2 ** 31), racers })
    lobby.race = race
    lobby.state = 'racing'
    for (const r of racers) if (r.clientId) {
      const c = clients.get(r.clientId)
      c.kartId = r.id
      c.inputs = []
      c.ack = 0
    }
    race.drainEvents()
    for (const c of humans) sendStart(lobby, c)
    broadcastLobby(lobby)
    log(`[racing ${lobby.code}] Rennen gestartet: ${st.track}, ${st.laps} Runden, ${racers.length} Fahrer (${racers.length - humans.length} Bots, ${st.difficulty})`)

    let last = performance.now()
    let acc = 0
    let pending = []
    lobby.loop = setInterval(() => {
      const now = performance.now()
      acc += Math.min(0.25, (now - last) / 1000)
      last = now
      while (acc >= TICK) {
        acc -= TICK
        // Je Tick höchstens eine Eingabe pro Spieler verarbeiten (Schutz vor Speedhacks)
        for (const c of humansIn(lobby)) {
          if (c.kartId == null) continue
          const cmd = c.inputs.shift()
          if (cmd) {
            race.setInput(c.kartId, cmd.btn, cmd.steer)
            c.ack = cmd.seq
          }
        }
        race.step()
        for (const e of race.drainEvents()) pending.push(e)
        if (race.tick % SNAPSHOT_EVERY === 0 || race.phase === 'done') flush()
        if (race.phase === 'done') return finishRace(lobby)
      }
    }, 4)

    function flush() {
      const members = humansIn(lobby)
      if (pending.length) {
        const msg = { t: 'ev', list: pending }
        for (const c of members) send(c, msg)
        pending = []
      }
      if (race.tick % STATUS_EVERY < SNAPSHOT_EVERY) {
        const st2 = raceStatus(race)
        for (const c of members) send(c, st2)
      }
      for (const c of members) sendBinary(c, encodeSnapshot(race, c.ack ?? 0))
    }
  }

  function finishRace(lobby) {
    const race = lobby.race
    clearInterval(lobby.loop)
    lobby.loop = null
    const results = race.results()
    const humans = results.filter((r) => !r.isBot).length
    for (const c of humansIn(lobby)) {
      const r = results.find((x) => x.id === c.kartId)
      const reward = r
        ? computeRaceRewards(r, { mode: 'race', participants: results.length, laps: race.laps, humans, difficulty: lobby.settings.difficulty })
        : { total: 0, items: [] }
      send(c, { t: 'end', reason: race.endReason, results, reward, humans, track: race.trackId, laps: race.laps })
      c.kartId = null
    }
    log(`[racing ${lobby.code}] Rennen beendet (${race.endReason}), Sieger: ${results[0]?.name}`)
    lobby.race = null
    lobby.state = 'lobby'
    broadcastLobby(lobby)
  }

  function stopRace(lobby) {
    if (lobby.loop) clearInterval(lobby.loop)
    lobby.loop = null
    lobby.race = null
    lobby.state = 'lobby'
  }

  // ---------- Verbindungen ----------
  wss.on('connection', (ws, req) => {
    const client = {
      id: nextClientId++, ws, name: 'Spieler', cosmetics: {}, token: crypto.randomUUID(), lobby: null,
      kartId: null, inputs: [], ack: 0, connected: true, rtt: 0, alive: true, goneTimer: null,
    }
    let current = client
    clients.set(client.id, client)
    tokens.set(client.token, client)
    log(`[racing] Client ${client.id} verbunden von ${req.socket.remoteAddress}`)
    ws.on('pong', () => (current.alive = true))

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const view = toView(data)
        if (view.byteLength && view.getUint8(0) === MSG.INPUT) {
          const cmd = decodeInput(view)
          if (cmd && current.kartId != null && current.inputs.length < NET.maxInputQueue) current.inputs.push(cmd)
        }
        return
      }
      let msg
      try {
        msg = JSON.parse(data.toString())
      } catch {
        return
      }
      if (msg && typeof msg.t === 'string') handle(msg)
    })

    function handle(msg) {
      const c = current
      const lobby = lobbies.get(c.lobby)
      switch (msg.t) {
        case 'hello': {
          if (msg.version !== NET.protocolVersion) {
            return send(c, { t: 'error', code: 'version', message: 'Client und Server haben unterschiedliche Versionen. Bitte Seite neu laden.' })
          }
          // Mit Arcade-Account (Name = Benutzername, nicht frei wählbar) oder als Gast (Name „Gast“)
          const user = accounts?.userForToken(msg.auth) ?? null
          const guest = !user && msg.guest === true
          if (!user && !guest && requireAccount) {
            return send(c, { t: 'error', code: 'auth', message: 'Bitte zuerst im OMGO Arcade anmelden.' })
          }
          const old = typeof msg.token === 'string' ? tokens.get(msg.token) : null
          if (old && old !== c && !old.connected && old.userId === (user?.id ?? null)) {
            clearTimeout(old.goneTimer)
            clients.delete(c.id)
            tokens.delete(c.token)
            old.ws = ws
            old.connected = true
            old.alive = true
            current = old
            const l = lobbies.get(old.lobby)
            if (l?.race && old.kartId != null) l.race.setBot(old.kartId, false)
            log(`[racing] ${old.name} hat sich wieder verbunden`)
          }
          current.userId = user?.id ?? null
          if (!guest) current.guestNo = null
          current.guest = guest
          current.name = user ? user.username : guest ? GUEST_NAME : cleanName(msg.name)
          current.cosmetics = cleanCosmetics(msg.cosmetics ?? msg.skins)
          send(current, { t: 'welcome', clientId: current.id, token: current.token, lan: lanAddresses(), port, version: NET.protocolVersion })
          const l = lobbies.get(current.lobby)
          if (l) {
            renameGuests(l)
            broadcastLobby(l)
            if (l.race) sendStart(l, current)
          }
          return
        }
        case 'create': {
          const code = newCode()
          const l = { code, hostId: c.id, members: new Set(), settings: cleanRaceSettings(msg.settings ?? {}), state: 'lobby', isPublic: msg.public !== false, race: null, loop: null }
          lobbies.set(code, l)
          log(`[racing ${code}] erstellt von ${c.name}`)
          joinLobby(c, l)
          return
        }
        case 'join': {
          const l = lobbies.get(String(msg.code ?? '').toUpperCase().trim())
          if (!l) return send(c, { t: 'error', code: 'notFound', message: 'Lobby nicht gefunden. Ist der Code richtig und läuft die Lobby noch?' })
          return joinLobby(c, l)
        }
        case 'leave':
          leaveLobby(c)
          return send(c, { t: 'left' })
        case 'list':
          return send(c, { t: 'lobbies', list: browseList() })
        case 'visibility':
          if (!lobby || lobby.hostId !== c.id) return
          lobby.isPublic = msg.public !== false
          return broadcastLobby(lobby)
        case 'settings':
          if (!lobby || lobby.hostId !== c.id || lobby.race) return
          lobby.settings = cleanRaceSettings(msg.settings ?? {}, lobby.settings)
          return broadcastLobby(lobby)
        case 'start':
          if (!lobby || lobby.hostId !== c.id || lobby.race) return
          return startRace(lobby)
        case 'abort':
          // Lobby-Leader bricht das Rennen ab (bisherige Platzierungen werden gewertet)
          if (lobby?.race && lobby.hostId === c.id && lobby.race.phase !== 'done') lobby.race.end('host')
          return
        case 'cosmetics':
          c.cosmetics = cleanCosmetics(msg.cosmetics)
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
      if (c.ws !== ws) return
      c.connected = false
      c.ws = null
      log(`[racing] ${c.name} getrennt`)
      const lobby = lobbies.get(c.lobby)
      if (lobby) {
        // Während der Schonfrist fährt ein Bot das Kart weiter
        if (lobby.race && c.kartId != null) lobby.race.setBot(c.kartId, true, 'normal')
        if (lobby.hostId === c.id) {
          const next = humansIn(lobby).find((x) => x.connected)
          if (next) lobby.hostId = next.id
        }
        broadcastLobby(lobby)
      }
      c.goneTimer = setTimeout(() => {
        if (c.connected) return
        if (c.lobby) leaveLobby(c)
        clients.delete(c.id)
        tokens.delete(c.token)
      }, NET.reconnectGrace * 1000)
      c.goneTimer.unref?.()
    })
  })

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

  return {
    path: NET.path,
    lobbies,
    clients,
    handleUpgrade(req, socket, head) {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
    },
    stats: () => ({ lobbies: lobbies.size, clients: clients.size }),
    close() {
      clearInterval(heartbeat)
      for (const l of lobbies.values()) stopRace(l)
      for (const c of clients.values()) {
        clearTimeout(c.goneTimer)
        c.ws?.terminate()
      }
      wss.close()
    },
  }
}
