// Hintergrundmusik der Spielhalle – läuft durchgehend, solange der Automat offen ist (auch in den Spielen).
//
// Quellen:
//   local    alle Songs aus ../menu-music/ gemischt (Shuffle). Neue Songs einfach in den Ordner legen –
//            sie werden beim Build automatisch eingesammelt. Titel = Dateiname.
//   youtube  eine eingefügte YouTube-Playlist (oder ein einzelnes Video) über die YouTube-IFrame-API.
//
// Spiele, in denen man Geräusche hören muss (z. B. Warfare), drehen die Musik während des Spiels leiser
// (useMusicDuck). Spiele mit eigener Musik schweigen, solange diese Musik läuft (menuMusic.playing).
// Über einen Analyser liest der Hintergrund die Frequenzbänder. Bei YouTube geht das nicht direkt (fremder iframe):
// dort wogen die Berge ruhig (calmBands) – oder, wenn der Spieler den Tab-Ton freigibt (startTabSync), reagieren
// sie auf den mitgehörten Ton des Tabs.
// Einstellungen (an/aus, Quelle, Playlist) liegen im localStorage – kein Spielfortschritt.
//
// Läuft die Musik, wenn der Automat geschlossen wird, spielt sie im Creative Manager weiter (menuMusic.outside,
// Mini-Player im Header: MusicMiniPlayer.vue). Das Desktop Pet tanzt dazu (musicGroove.js liest readSpectrum).
import { reactive, watch, onBeforeUnmount, unref } from 'vue'
import { apiBase, authToken } from './account.js'

// ---------- Lokale Songs ----------
// Öffentliche Versionen (Pages, Artifact, Deploy-Paket): nur Songs, die öffentlich ausgeliefert werden dürfen.
// Bedingung bewusst direkt hier (nicht PUBLIC_BUILD aus hosting.js): nur so entfernt Vite den anderen Zweig beim
// Build, und vite.config.js kann die dann unbenutzten Song-Dateien aus der Ausgabe löschen.
const tracks = Object.entries(
  import.meta.env.VITE_PUBLIC_BUILD === '1'
    ? import.meta.glob('../menu-music/{menu-music,neon-velocity}.mp3', { eager: true, query: '?url', import: 'default' })
    : import.meta.glob('../menu-music/*.{mp3,ogg,oga,wav,m4a,aac,flac,opus,webm}', {
        eager: true,
        query: '?url',
        import: 'default',
      }),
)
  .map(([path, url]) => ({
    url,
    title: path.split('/').pop().replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim(),
  }))
  .sort((a, b) => a.title.localeCompare(b.title, 'de'))

export const BAND_COUNT = 8
export const SPECTRUM_BINS = 512 // Länge für readSpectrum (fftSize 1024)
const SETTINGS_KEY = 'omg-arcade:music'
const LEGACY_KEY = 'omg-arcade:menu-music' // alte An/Aus-Einstellung
const VOLUME = 0.45 // Grundlautstärke (0..1)
const FADE = 0.6 // Sekunden
const DEFAULT_DUCK = 0.3 // Anteil der Lautstärke in Spielen mit wichtigen Geräuschen

function loadSettings() {
  const s = { enabled: true, source: 'local', youtubeUrl: '', youtubeLabel: '' }
  try {
    if (localStorage.getItem(LEGACY_KEY) === 'off') s.enabled = false
    Object.assign(s, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'))
  } catch {
    // Standardwerte
  }
  if (s.source !== 'youtube' || !parseYoutube(s.youtubeUrl)) s.source = 'local'
  return s
}

function saveSettings() {
  try {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        enabled: menuMusic.enabled,
        source: menuMusic.source,
        youtubeUrl: menuMusic.youtube.url,
        youtubeLabel: menuMusic.youtube.label,
      }),
    )
  } catch {
    // nur für diese Sitzung
  }
}

/** Liest Playlist- bzw. Video-ID aus einem YouTube-Link (oder einer nackten ID). */
export function parseYoutube(input) {
  const text = String(input ?? '').trim()
  if (!text) return null
  if (/^(PL|UU|OL|RD|FL|LL)[\w-]{10,}$/.test(text)) return { list: text }
  if (/^[\w-]{11}$/.test(text)) return { video: text }
  let url
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (!/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/i.test(url.hostname)) return null
  const many = (url.searchParams.get('video_ids') ?? '').split(',').filter((id) => /^[\w-]{11}$/.test(id))
  if (many.length) return { list: null, video: many[0], videos: many.slice(0, 50) }
  const list = url.searchParams.get('list')
  let video = url.searchParams.get('v')
  if (url.hostname.toLowerCase().endsWith('youtu.be')) video = url.pathname.slice(1).split('/')[0]
  const m = url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)
  if (m) video = m[1]
  if (video && !/^[\w-]{11}$/.test(video)) video = null
  if (!list && !video) return null
  return { list: list || null, video: video || null }
}

const saved = loadSettings()

export const menuMusic = reactive({
  enabled: saved.enabled,
  playing: false,
  blocked: false, // Browser hat Autoplay verhindert: nächster Klick startet die Musik
  source: saved.source, // 'local' | 'youtube'
  title: '',
  cover: '', // Vorschaubild (YouTube)
  time: 0,
  duration: 0,
  duck: 1, // aktueller Lautstärke-Faktor durch Spiele
  tabSync: 'off', // Berge hören den Tab-Ton mit: 'off' | 'starting' | 'on'
  tabSyncError: '',
  tabSyncSupported: typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia,
  outside: false, // Automat geschlossen, Musik läuft im Creative Manager weiter
  // lokal
  tracks: tracks.map((t) => t.title),
  trackCount: tracks.length,
  trackIndex: -1,
  // youtube
  youtube: {
    url: saved.youtubeUrl,
    label: saved.youtubeLabel, // Titel der gewählten Playlist bzw. des Suchergebnisses
    loading: false,
    error: '',
    index: -1,
    count: 0,
  },
})

// ---------- Lautstärke & Überblenden ----------
let level = 0 // aktuell gesetzte Lautstärke 0..1
let fadeTimer = null

function fadeTo(target, then, b = backend()) {
  clearInterval(fadeTimer)
  const from = level
  const t0 = performance.now()
  fadeTimer = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / (FADE * 1000))
    level = from + (target - from) * k
    b.setVolume(level)
    if (k >= 1) {
      clearInterval(fadeTimer)
      then?.()
    }
  }, 30)
}

const targetVolume = () => VOLUME * menuMusic.duck

// ---------- Frequenzbänder aus einem Analyser ----------
function bandEdges(sampleRate, fftSize) {
  // Bänder logarithmisch von 40 Hz bis 12 kHz
  const hzPerBin = sampleRate / fftSize
  return Array.from({ length: BAND_COUNT + 1 }, (_, i) =>
    Math.max(1, Math.round((40 * Math.pow(12000 / 40, i / BAND_COUNT)) / hzPerBin)),
  )
}

/** Zweiter Analyser für die Tanz-Analyse: kaum geglättet (Schläge bleiben scharf), unabhängig vom Hintergrund. */
function createGrooveAnalyser(ctx) {
  const a = ctx.createAnalyser()
  a.fftSize = SPECTRUM_BINS * 2
  a.smoothingTimeConstant = 0.2
  return a
}

/** Auswertung für einen Analyser; jede Quelle hat ihre eigene, damit die Normierung nicht durcheinanderkommt. */
function createBandReader(analyser, sampleRate) {
  const bins = new Uint8Array(analyser.frequencyBinCount)
  const edges = bandEdges(sampleRate, analyser.fftSize)
  const lo = new Float32Array(BAND_COUNT).fill(255)
  const hi = new Float32Array(BAND_COUNT)
  return (out) => {
    analyser.getByteFrequencyData(bins)
    for (let b = 0; b < BAND_COUNT; b++) {
      const from = edges[b]
      const to = Math.max(from + 1, edges[b + 1])
      let sum = 0
      for (let i = from; i < to; i++) sum += bins[i]
      const avg = sum / (to - from)
      // Jedes Band auf seinen eigenen Bereich normieren (Boden steigt langsam, Spitze fällt langsam),
      // so schlagen auch dauerhaft laute Mitten nur bei Spitzen aus – unabhängig von der Abmischung des Songs
      lo[b] = avg < lo[b] ? avg : lo[b] + (avg - lo[b]) * 0.004
      hi[b] = avg > hi[b] ? avg : hi[b] - (hi[b] - lo[b]) * 0.003
      const v = Math.min(1, Math.max(0, (avg - lo[b]) / Math.max(25, hi[b] - lo[b])))
      out[b] = v * v
    }
  }
}

// ---------- Backend: lokale Dateien (Web Audio, mit Analyser) ----------
const local = (() => {
  let audio = null
  let ctx = null
  let gain = null
  let analyser = null
  let grooveAnalyser = null
  let read = null
  let bag = []
  let history = []
  let pos = -1
  let failedInRow = 0
  // Jeder Song kommt einmal dran, dann wird neu gemischt (ohne denselben Song zweimal hintereinander).
  function drawFromBag() {
    if (!bag.length) {
      bag = tracks.map((_, i) => i)
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[bag[i], bag[j]] = [bag[j], bag[i]]
      }
      if (bag.length > 1 && bag[bag.length - 1] === history[pos]) bag.unshift(bag.pop())
    }
    return bag.pop()
  }

  // Statische Version (Artifact): Die Songs liegen dort evtl. auf einer anderen Origin als die Seite.
  // Über createMediaElementSource bliebe der Ton dann stumm (CORS) – daher erst laden und als Blob abspielen.
  const blobUrls = new Map()
  async function sourceUrl(url) {
    if (import.meta.env.MODE !== 'artifact') return url
    if (!blobUrls.has(url)) {
      blobUrls.set(
        url,
        fetch(url)
          .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
          .then((b) => URL.createObjectURL(b))
          .catch(() => url),
      )
    }
    return blobUrls.get(url)
  }

  let loadSeq = 0
  let pending = null // laufendes Laden (nur Artifact), play() wartet darauf
  async function load(i) {
    const seq = ++loadSeq
    const loading = sourceUrl(tracks[i].url)
    pending = loading
    const src = await loading
    if (pending === loading) pending = null
    if (seq !== loadSeq) return // inzwischen anderer Song gewählt
    audio.src = src
    if (menuMusic.source === 'local') {
      menuMusic.title = tracks[i].title
      menuMusic.trackIndex = i
      menuMusic.time = 0
      menuMusic.duration = 0
    }
    if (menuMusic.playing && menuMusic.source === 'local') audio.play().catch(() => {})
  }

  function pushAndLoad(i) {
    history = history.slice(0, pos + 1)
    history.push(i)
    if (history.length > 50) history.shift()
    pos = history.length - 1
    load(i)
  }

  function next() {
    if (pos < history.length - 1) load(history[++pos])
    else pushAndLoad(drawFromBag())
  }

  function ensure() {
    if (audio) return true
    if (!tracks.length) return false
    audio = new Audio()
    audio.preload = 'auto'
    audio.loop = tracks.length === 1
    audio.addEventListener('ended', next)
    audio.addEventListener('playing', () => (failedInRow = 0))
    audio.addEventListener('timeupdate', () => {
      if (menuMusic.source !== 'local') return
      menuMusic.time = audio.currentTime
      menuMusic.duration = Number.isFinite(audio.duration) ? audio.duration : 0
    })
    audio.addEventListener('error', () => {
      // Defekte Datei überspringen, aber nicht endlos im Kreis, wenn keine abspielbar ist
      if (++failedInRow < tracks.length) next()
    })
    ctx = new (window.AudioContext || window.webkitAudioContext)()
    gain = ctx.createGain()
    gain.gain.value = 0
    analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    analyser.smoothingTimeConstant = 0.55
    const source = ctx.createMediaElementSource(audio)
    source.connect(analyser).connect(gain).connect(ctx.destination)
    // vor der Lautstärke abgegriffen: Überblenden und leiser gedrehte Musik ändern die Tanz-Analyse nicht
    grooveAnalyser = createGrooveAnalyser(ctx)
    source.connect(grooveAnalyser)
    read = createBandReader(analyser, ctx.sampleRate)
    next() // ersten Song laden
    return true
  }

  return {
    ensure,
    async play() {
      await ctx.resume()
      while (pending) await pending
      await audio.play()
    },
    pause() {
      audio?.pause()
      ctx?.suspend().catch(() => {})
    },
    next,
    prev() {
      // Wie bei jedem Player: nach ein paar Sekunden springt "zurück" erst an den Songanfang
      if (audio.currentTime > 3 || pos <= 0) audio.currentTime = 0
      else load(history[--pos])
    },
    playAt(i) {
      if (tracks[i]) pushAndLoad(i)
    },
    seek(t) {
      if (audio) audio.currentTime = t
    },
    setVolume(v) {
      if (gain) gain.gain.value = v
    },
    refreshInfo() {
      const i = history[pos]
      if (i == null) return
      menuMusic.title = tracks[i].title
      menuMusic.trackIndex = i
      menuMusic.cover = ''
      menuMusic.time = audio.currentTime
      menuMusic.duration = Number.isFinite(audio.duration) ? audio.duration : 0
    },
    readBands(out) {
      if (!read) return out.fill(0)
      read(out)
    },
    readSpectrum(out) {
      if (!grooveAnalyser || ctx.state !== 'running') return 0
      grooveAnalyser.getByteFrequencyData(out)
      return ctx.sampleRate
    },
  }
})()

// ---------- Berge bei YouTube ----------
// Der YouTube-Player steckt in einem fremden iframe: der Browser lässt seinen Ton nicht in Web Audio
// (Same-Origin-Schutz), es gibt also nichts zu messen.
//   Standard: die Berge wogen ruhig (kein erfundener Takt, der sichtbar nicht zur Musik passt).
//   Tab-Ton freigegeben (startTabSync): der Browser lässt uns den Ton des eigenen Tabs mithören
//   (getDisplayMedia mit "Diesen Tab teilen" + Ton). Der Mitschnitt wird nur ausgewertet, nie abgespielt.
let calmSeed = Math.random() * 1000
export function reseedFakeBands() {
  calmSeed = Math.random() * 1000
}
function calmBands(out) {
  const t = performance.now() / 1000
  for (let b = 0; b < out.length; b++) {
    const k = b / (out.length - 1)
    // zwei langsame, gegeneinander laufende Wellen je Band
    const w =
      0.5 +
      0.3 * Math.sin(t * (0.45 + k * 0.35) + calmSeed + b * 1.3) +
      0.2 * Math.sin(t * (0.23 + k * 0.17) - calmSeed * 0.5 + b * 2.1)
    out[b] = Math.max(0, w) * (0.32 - k * 0.12)
  }
}

let tabStream = null
let tabCtx = null
let tabRead = null
let tabGroove = null

/** Berge auf den echten Ton reagieren lassen: fragt den Browser, ob der Ton dieses Tabs mitgehört werden darf. */
export async function startTabSync() {
  if (!menuMusic.tabSyncSupported || menuMusic.tabSync !== 'off') return
  menuMusic.tabSync = 'starting'
  menuMusic.tabSyncError = ''
  let stream
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true, // Chrome verlangt Video, wird direkt stummgeschaltet
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      surfaceSwitching: 'exclude',
      systemAudio: 'exclude',
    })
  } catch (err) {
    menuMusic.tabSync = 'off'
    menuMusic.tabSyncError = err?.name === 'NotAllowedError' ? '' : 'Freigabe nicht möglich.'
    return
  }
  const audioTrack = stream.getAudioTracks()[0]
  if (!audioTrack) {
    for (const t of stream.getTracks()) t.stop()
    menuMusic.tabSync = 'off'
    menuMusic.tabSyncError = 'Kein Ton freigegeben – im Dialog „Diesen Tab“ wählen und „Tab-Audio teilen“ anhaken.'
    return
  }
  // Bild wird nicht gebraucht: Videospur ganz beenden (der Browser zeichnet um geteilte Tabs einen
  // blauen Rahmen, der hängt am Bild – ohne Bild verschwindet er, der Ton läuft weiter)
  for (const t of stream.getVideoTracks()) t.stop()
  try {
    tabCtx = new (window.AudioContext || window.webkitAudioContext)()
    const analyser = tabCtx.createAnalyser()
    analyser.fftSize = 1024
    analyser.smoothingTimeConstant = 0.55
    const source = tabCtx.createMediaStreamSource(new MediaStream([audioTrack]))
    source.connect(analyser) // nicht an die Lautsprecher
    tabGroove = createGrooveAnalyser(tabCtx)
    source.connect(tabGroove)
    tabRead = createBandReader(analyser, tabCtx.sampleRate)
  } catch {
    for (const t of stream.getTracks()) t.stop()
    menuMusic.tabSync = 'off'
    menuMusic.tabSyncError = 'Ton konnte nicht ausgewertet werden.'
    return
  }
  tabStream = stream
  // Über die Browser-Leiste "Freigabe beenden" beendet – oder der Browser beendet den Ton zusammen mit dem Bild
  const startedAt = performance.now()
  audioTrack.addEventListener('ended', () => {
    stopTabSync()
    if (performance.now() - startedAt < 3000) menuMusic.tabSyncError = 'Der Browser hat die Freigabe sofort wieder beendet.'
  })
  if (audioTrack.readyState === 'ended') {
    stopTabSync()
    menuMusic.tabSyncError = 'Der Browser hat die Freigabe sofort wieder beendet.'
    return
  }
  menuMusic.tabSync = 'on'
}

export function stopTabSync() {
  for (const t of tabStream?.getTracks() ?? []) t.stop()
  tabCtx?.close().catch(() => {})
  tabStream = tabCtx = tabRead = tabGroove = null
  menuMusic.tabSync = 'off'
}

function youtubeBands(out) {
  if (tabRead) tabRead(out)
  else calmBands(out)
}

// Ohne freigegebenen Tab-Ton gibt es bei YouTube nichts zu messen
function youtubeSpectrum(out) {
  if (!tabGroove || tabCtx.state !== 'running') return 0
  tabGroove.getByteFrequencyData(out)
  return tabCtx.sampleRate
}

// ---------- Backend: YouTube (IFrame-API, unsichtbarer Player) ----------
const youtube = (() => {
  let apiPromise = null
  let player = null
  let host = null
  let ready = null // Promise: Player bereit
  let loadedFor = '' // URL, für die der Player gebaut wurde
  let poll = null
  let waiters = [] // play()-Aufrufe, die auf "läuft" warten
  let shuffled = false
  let shuffle = true // nur echte Playlists mischen, Suchergebnisse laufen in ihrer Reihenfolge
  let errorsInRow = 0
  let lastVideo = ''
  let buildFailed = false

  function loadApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT)
    if (apiPromise) return apiPromise
    apiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        prev?.()
        resolve(window.YT)
      }
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      s.async = true
      s.onerror = () => {
        apiPromise = null
        reject(new Error('YouTube nicht erreichbar'))
      }
      document.head.appendChild(s)
    })
    return apiPromise
  }

  function updateInfo() {
    if (!player?.getVideoData || menuMusic.source !== 'youtube') return
    const data = player.getVideoData() || {}
    menuMusic.title = data.title || 'YouTube'
    menuMusic.cover = data.video_id ? `https://i.ytimg.com/vi/${data.video_id}/hqdefault.jpg` : ''
    menuMusic.time = player.getCurrentTime?.() || 0
    menuMusic.duration = player.getDuration?.() || 0
    const list = player.getPlaylist?.()
    menuMusic.youtube.count = list?.length || (data.video_id ? 1 : 0)
    menuMusic.youtube.index = player.getPlaylistIndex?.() ?? -1
  }

  function settle(ok) {
    const w = waiters
    waiters = []
    for (const fn of w) fn(ok)
  }

  function onState({ data }) {
    const S = window.YT.PlayerState
    if (data === S.PLAYING) {
      const vid = player.getVideoData?.()?.video_id
      if (vid && vid !== lastVideo) {
        lastVideo = vid
        reseedFakeBands()
      }
      errorsInRow = 0
      settle(true)
      clearInterval(poll)
      poll = setInterval(updateInfo, 500)
    } else clearInterval(poll)
    if (data === S.CUED || data === S.PLAYING) {
      // Mischen geht erst, wenn die Playlist geladen ist
      if (!shuffled && shuffle && player.getPlaylist?.()?.length > 1) {
        shuffled = true
        player.setShuffle(true)
        player.setLoop(true)
      }
    }
    // Einzelnes Video: von vorne
    if (data === S.ENDED && !(player.getPlaylist?.()?.length > 1)) player.playVideo()
    updateInfo()
  }

  function onError({ data }) {
    // 100: nicht gefunden, 101/150: Einbetten verboten, 2: ungültige ID
    const count = player.getPlaylist?.()?.length || 0
    if (count > 1 && ++errorsInRow < Math.min(count, 10)) {
      player.nextVideo()
      return
    }
    menuMusic.youtube.error =
      data === 101 || data === 150
        ? 'Dieses Video darf nicht eingebettet werden.'
        : 'Video oder Playlist nicht gefunden (privat?).'
    settle(false)
  }

  function build(url) {
    const ids = parseYoutube(url)
    if (!ids) return Promise.reject(new Error('Kein gültiger YouTube-Link'))
    destroy()
    loadedFor = url
    shuffled = false
    shuffle = !!ids.list
    errorsInRow = 0
    menuMusic.youtube.loading = true
    menuMusic.youtube.error = ''
    ready = loadApi().then(
      (YT) =>
        new Promise((resolve) => {
          host = document.createElement('div')
          host.className = 'omg-music-yt'
          // Unsichtbar, aber im Dokument (sonst lädt die IFrame-API nicht)
          Object.assign(host.style, {
            position: 'fixed',
            left: '-400px',
            top: '0',
            width: '200px',
            height: '200px',
            opacity: '0',
            pointerEvents: 'none',
          })
          const el = document.createElement('div')
          host.appendChild(el)
          document.body.appendChild(host)
          const playerVars = { autoplay: 0, controls: 0, disablekb: 1, playsinline: 1, rel: 0 }
          // Ohne Start-Video wird der Player nie fertig: Playlists brauchen 'videoseries' (oder ein Video daraus),
          // Videolisten stehen komplett in 'playlist' (YouTube ersetzt damit das Start-Video)
          if (ids.list) Object.assign(playerVars, { listType: 'playlist', list: ids.list })
          else if (ids.videos?.length > 1) Object.assign(playerVars, { playlist: ids.videos.join(','), loop: 1 })
          player = new YT.Player(el, {
            width: 200,
            height: 200,
            videoId: ids.video || (ids.list ? 'videoseries' : undefined),
            playerVars,
            events: {
              onReady: () => {
                menuMusic.youtube.loading = false
                player.setVolume(0)
                resolve()
              },
              onStateChange: onState,
              onError,
            },
          })
        }),
    )
    // Antwortet YouTube nicht, nicht ewig auf den Player warten
    ready = Promise.race([
      ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error('YouTube antwortet nicht')), 15000)),
    ])
    buildFailed = false
    ready.catch(() => {
      buildFailed = true
      menuMusic.youtube.loading = false
      menuMusic.youtube.error = 'YouTube konnte nicht geladen werden.'
    })
    return ready
  }

  function destroy() {
    clearInterval(poll)
    settle(false)
    try {
      player?.destroy()
    } catch {
      // schon weg
    }
    host?.remove()
    player = host = ready = null
    loadedFor = ''
  }

  return {
    ensure() {
      return !!parseYoutube(menuMusic.youtube.url)
    },
    async play() {
      // Neu aufbauen, wenn noch keiner da ist, der Link gewechselt hat oder der letzte Versuch scheiterte
      if (!ready || loadedFor !== menuMusic.youtube.url || buildFailed) build(menuMusic.youtube.url)
      await ready
      player.setVolume(Math.round(level * 100))
      const started = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('blockiert')), 4000)
        waiters.push((ok) => {
          clearTimeout(timer)
          ok ? resolve() : reject(new Error('Fehler'))
        })
      })
      player.playVideo()
      if (player.getPlayerState?.() === window.YT.PlayerState.PLAYING) settle(true)
      await started
    },
    pause() {
      player?.pauseVideo?.()
    },
    next() {
      if (player?.getPlaylist?.()?.length > 1) player.nextVideo()
      else player?.seekTo?.(0, true)
    },
    prev() {
      if ((player?.getCurrentTime?.() || 0) > 3 || !(player?.getPlaylist?.()?.length > 1)) player?.seekTo?.(0, true)
      else player.previousVideo()
    },
    playAt() {},
    seek(t) {
      player?.seekTo?.(t, true)
      menuMusic.time = t
    },
    setVolume(v) {
      player?.setVolume?.(Math.round(v * 100))
    },
    refreshInfo() {
      menuMusic.title = ''
      menuMusic.cover = ''
      menuMusic.time = menuMusic.duration = 0
      updateInfo()
    },
    destroy,
    readBands: youtubeBands,
    readSpectrum: youtubeSpectrum,
  }
})()

const backend = () => (menuMusic.source === 'youtube' ? youtube : local)

// ---------- Ablauf ----------
// Wer möchte gerade Musik? (der geöffnete Automat)
const holders = new Set()
const wanted = () => holders.size > 0
let releaseTimer = null
let starting = false

// Ohne vorherigen Klick blockiert der Browser die Wiedergabe – dann beim nächsten Klick starten
function retryOnGesture() {
  if (menuMusic.blocked) return
  menuMusic.blocked = true
  const retry = () => {
    window.removeEventListener('pointerdown', retry, true)
    window.removeEventListener('keydown', retry, true)
    menuMusic.blocked = false
    start()
  }
  window.addEventListener('pointerdown', retry, true)
  window.addEventListener('keydown', retry, true)
}

async function start() {
  if (!menuMusic.enabled || !wanted() || menuMusic.playing || starting) return
  const b = backend()
  try {
    if (!b.ensure()) return
  } catch {
    return // kein Web Audio
  }
  starting = true
  try {
    await b.play()
  } catch {
    starting = false
    if (b === backend() && !menuMusic.youtube.error) retryOnGesture()
    return
  }
  starting = false
  if (b !== backend()) return b.pause() // inzwischen Quelle gewechselt
  if (!wanted() || !menuMusic.enabled) return b.pause() // inzwischen wieder verlassen
  menuMusic.playing = true
  b.refreshInfo()
  fadeTo(targetVolume())
}

function stop() {
  const b = backend()
  menuMusic.playing = false
  fadeTo(
    0,
    () => {
      if (!menuMusic.playing) b.pause()
    },
    b,
  )
}

// Weiterspielen im Creative Manager: hält die Musik, nachdem der Automat geschlossen wurde
const OUTSIDE = Symbol('outside')

/** Meldet Musikwunsch an (der Automat ist offen). */
export function holdMenuMusic(key) {
  holders.add(key)
  if (key !== OUTSIDE && holders.delete(OUTSIDE)) menuMusic.outside = false // wieder im Automaten
  clearTimeout(releaseTimer)
  start()
}

/** Nimmt den Musikwunsch zurück; erst wenn niemand mehr Musik möchte, wird ausgeblendet. */
export function releaseMenuMusic(key) {
  if (!holders.delete(key)) return
  clearTimeout(releaseTimer)
  releaseTimer = setTimeout(() => {
    if (wanted()) return
    // Lief die Musik beim Schließen des Automaten, spielt sie im Creative Manager weiter
    if (key !== OUTSIDE && menuMusic.enabled && (menuMusic.playing || starting)) {
      holders.add(OUTSIDE)
      menuMusic.outside = true
      return
    }
    menuMusic.outside = false
    if (menuMusic.playing) stop()
    stopTabSync() // Musik aus: Tab-Ton nicht weiter mithören
  }, 0)
}

/** Musik im Creative Manager beenden (Mini-Player schließen). Die An/Aus-Einstellung bleibt, wie sie ist. */
export function stopOutsideMusic() {
  releaseMenuMusic(OUTSIDE)
}

/** Musik läuft, solange die Komponente eingebunden ist (bzw. `active` wahr ist). */
export function useMenuMusic(active = true) {
  const key = Symbol('menu-music')
  const source = typeof active === 'function' ? active : () => unref(active)
  watch(source, (on) => (on ? holdMenuMusic(key) : releaseMenuMusic(key)), { immediate: true })
  onBeforeUnmount(() => releaseMenuMusic(key))
}

// ---------- Leiser in Spielen ----------
const ducks = new Map()
function applyDuck() {
  menuMusic.duck = ducks.size ? Math.min(...ducks.values()) : 1
  if (menuMusic.playing) fadeTo(targetVolume())
}

/**
 * Für Spiele mit wichtigen Geräuschen: solange `active` wahr ist (das eigentliche Spiel läuft),
 * spielt die Musik nur mit `factor` ihrer Lautstärke.
 */
export function useMusicDuck(active = true, factor = DEFAULT_DUCK) {
  const key = Symbol('music-duck')
  const source = typeof active === 'function' ? active : () => unref(active)
  watch(
    source,
    (on) => {
      if (on) ducks.set(key, factor)
      else ducks.delete(key)
      applyDuck()
    },
    { immediate: true },
  )
  onBeforeUnmount(() => {
    ducks.delete(key)
    applyDuck()
  })
}

// ---------- Bedienung ----------
function setEnabled(on) {
  menuMusic.enabled = on
  saveSettings()
}

export function toggleMenuMusic() {
  setEnabled(!menuMusic.enabled)
  if (menuMusic.enabled) start()
  else if (menuMusic.playing) stop()
}

/** Song wechseln: dir = 1 (nächster) oder -1 (vorheriger). Ist die Musik pausiert, startet sie damit wieder. */
export function skipMenuMusic(dir = 1) {
  const b = backend()
  try {
    if (!b.ensure()) return
  } catch {
    return
  }
  if (dir < 0) b.prev()
  else b.next()
  if (menuMusic.source === 'local') b.refreshInfo()
  if (!menuMusic.enabled) setEnabled(true)
  start()
}

/** Bestimmten lokalen Song abspielen (Index in menuMusic.tracks). */
export function playLocalTrack(i) {
  if (menuMusic.source !== 'local') setMusicSource('local')
  if (!local.ensure()) return
  local.playAt(i)
  local.refreshInfo()
  if (!menuMusic.enabled) setEnabled(true)
  start()
}

export function seekMenuMusic(t) {
  backend().seek(t)
}

/** Quelle wechseln: 'local' oder 'youtube'. */
export function setMusicSource(source) {
  if (source === menuMusic.source) return
  if (source === 'youtube' && !parseYoutube(menuMusic.youtube.url)) return
  // Alte Quelle sofort aus (kein Überblenden zwischen zwei Playern)
  const old = backend()
  clearInterval(fadeTimer)
  old.setVolume(0)
  old.pause()
  level = 0
  menuMusic.playing = false
  menuMusic.source = source
  saveSettings()
  menuMusic.title = ''
  menuMusic.cover = ''
  menuMusic.time = menuMusic.duration = 0
  if (source === 'local') {
    stopTabSync() // lokale Songs werden direkt gemessen
    if (local.ensure()) local.refreshInfo()
  }
  if (!menuMusic.enabled) setEnabled(true)
  start()
}

/** YouTube-Playlist (oder Video) übernehmen und abspielen. Gibt false zurück, wenn der Link ungültig ist. */
export function setYoutubeUrl(url, label = '') {
  const text = String(url ?? '').trim()
  if (!parseYoutube(text)) {
    menuMusic.youtube.error = 'Das ist kein gültiger YouTube-Link.'
    return false
  }
  if (menuMusic.source === 'youtube' && menuMusic.playing) {
    menuMusic.playing = false
    level = 0
    youtube.pause()
  }
  youtube.destroy()
  menuMusic.youtube.url = text
  menuMusic.youtube.label = label
  menuMusic.youtube.error = ''
  if (menuMusic.source === 'youtube') {
    saveSettings()
    if (!menuMusic.enabled) setEnabled(true)
    start()
  } else setMusicSource('youtube')
  return true
}

/** YouTube-Playlist entfernen und zu den lokalen Songs zurück. */
export function clearYoutube() {
  if (menuMusic.source === 'youtube') setMusicSource('local')
  youtube.destroy()
  menuMusic.youtube.url = ''
  menuMusic.youtube.label = ''
  menuMusic.youtube.error = ''
  menuMusic.youtube.count = 0
  saveSettings()
}

// ---------- YouTube-Suche (über den Arcade-Server, server/youtube-search.mjs) ----------
/**
 * Sucht auf YouTube nach Videos und Playlists.
 * @returns {Promise<Array<{ type: 'video' | 'playlist', id, title, channel, thumb, duration?, count? }>>}
 */
export async function searchYoutube(query) {
  const q = String(query ?? '').trim()
  if (!q) return []
  const headers = {}
  const token = authToken()
  if (token) headers.authorization = `Bearer ${token}`
  let r
  try {
    r = await fetch(`${apiBase()}/arcade-api/youtube-search?q=${encodeURIComponent(q)}`, { headers })
  } catch {
    throw new Error('Arcade-Server nicht erreichbar.')
  }
  const data = await r.json().catch(() => ({}))
  if (r.status === 404) throw new Error('Der Arcade-Server kennt die Suche noch nicht – Server neu starten.')
  if (!r.ok) throw new Error(data.error ?? 'Suche fehlgeschlagen.')
  return data.items ?? []
}

/**
 * Suchergebnis abspielen. Playlist: wird gemischt. Video: läuft zuerst, danach die übrigen Videos
 * aus den Ergebnissen (wie eine Warteschlange), am Ende wieder von vorn.
 */
export function playYoutubeResult(item, results = []) {
  if (item.type === 'playlist') {
    return setYoutubeUrl(`https://www.youtube.com/playlist?list=${item.id}`, item.title)
  }
  const rest = results.filter((r) => r.type === 'video' && r.id !== item.id).map((r) => r.id)
  const ids = [item.id, ...rest].slice(0, 50)
  return setYoutubeUrl(`https://www.youtube.com/watch_videos?video_ids=${ids.join(',')}`, item.title)
}

/** Schreibt die aktuelle Lautstärke je Frequenzband (0..1) in out; ohne Musik alles 0. */
export function readBands(out) {
  if (!menuMusic.playing) return out.fill(0)
  backend().readBands(out)
}

/**
 * Rohspektrum der laufenden Musik (getByteFrequencyData, SPECTRUM_BINS Werte) für die Tanz-Analyse.
 * Gibt die Abtastrate zurück – oder 0, wenn gerade nichts messbar ist (keine Musik, YouTube ohne Tab-Ton).
 */
export function readSpectrum(out) {
  if (!menuMusic.playing) return 0
  return backend().readSpectrum(out)
}
