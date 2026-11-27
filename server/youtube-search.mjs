// YouTube-Suche für die Musik-App der Spielhalle (src/components/arcade/phone/MusicApp.vue).
//
//   GET /arcade-api/youtube-search?q=lofi   (angemeldet, Bearer-Token wie die übrige Arcade-API)
//   → { items: [{ type: 'video' | 'playlist', id, title, channel, thumb, duration?, count? }] }
//
// Mit YOUTUBE_API_KEY (Umgebungsvariable) über die offizielle YouTube Data API v3,
// sonst über die normale YouTube-Suchseite (liest die eingebetteten Ergebnisdaten aus – kein Schlüssel nötig,
// kann aber brechen, wenn YouTube die Seite umbaut).
// Ergebnisse werden 10 Minuten zwischengespeichert, pro Account höchstens 30 Suchen pro Minute.

const PATH = '/arcade-api/youtube-search'
const CACHE_MS = 10 * 60 * 1000
const CACHE_MAX = 300
const RATE_PER_MIN = 30
const TIMEOUT_MS = 8000
const MAX_ITEMS = 24

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, OPTIONS',
}

function reply(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS })
  res.end(JSON.stringify(body))
}

const bearer = (req) => /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? null
const text = (t) => t?.simpleText ?? t?.runs?.map((r) => r.text).join('') ?? t?.content ?? ''
const isId = (s, re) => typeof s === 'string' && re.test(s)

// ---------- Offizielle API ----------
async function searchApi(q, key, signal) {
  const url = new URL('https://www.googleapis.com/youtube/v3/search')
  url.search = new URLSearchParams({ part: 'snippet', type: 'video,playlist', maxResults: '20', q, key, videoEmbeddable: 'any' })
  const r = await fetch(url, { signal })
  if (!r.ok) throw new Error(`YouTube API ${r.status}`)
  const data = await r.json()
  return (data.items ?? [])
    .map((it) => {
      const sn = it.snippet ?? {}
      const thumb = sn.thumbnails?.medium?.url ?? sn.thumbnails?.default?.url ?? ''
      if (it.id?.videoId) return { type: 'video', id: it.id.videoId, title: sn.title, channel: sn.channelTitle, thumb }
      if (it.id?.playlistId) return { type: 'playlist', id: it.id.playlistId, title: sn.title, channel: sn.channelTitle, thumb }
      return null
    })
    .filter(Boolean)
}

// ---------- Suchseite (ohne Schlüssel) ----------
function collect(node, out, seen) {
  if (!node || typeof node !== 'object' || out.length >= MAX_ITEMS) return
  if (Array.isArray(node)) {
    for (const n of node) collect(n, out, seen)
    return
  }
  const v = node.videoRenderer
  if (v && isId(v.videoId, /^[\w-]{11}$/) && !seen.has(v.videoId)) {
    seen.add(v.videoId)
    out.push({
      type: 'video',
      id: v.videoId,
      title: text(v.title),
      channel: text(v.ownerText ?? v.longBylineText),
      duration: text(v.lengthText),
      thumb: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
    })
    return
  }
  const p = node.playlistRenderer
  if (p && isId(p.playlistId, /^[\w-]{10,}$/) && !seen.has(p.playlistId)) {
    seen.add(p.playlistId)
    out.push({
      type: 'playlist',
      id: p.playlistId,
      title: text(p.title),
      channel: text(p.shortBylineText ?? p.longBylineText),
      count: Number(p.videoCount) || null,
      thumb: p.thumbnails?.[0]?.thumbnails?.at(-1)?.url ?? p.thumbnail?.thumbnails?.at(-1)?.url ?? '',
    })
    return
  }
  // Neueres Format für Playlists
  const l = node.lockupViewModel
  if (l && l.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST' && isId(l.contentId, /^[\w-]{10,}$/) && !seen.has(l.contentId)) {
    seen.add(l.contentId)
    const meta = l.metadata?.lockupMetadataViewModel
    const image = l.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel
    const badge = JSON.stringify(image?.overlays ?? '').match(/"text":"([^"]*\d[^"]*)"/)?.[1] ?? ''
    out.push({
      type: 'playlist',
      id: l.contentId,
      title: text(meta?.title),
      channel: text(meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text),
      count: Number(badge.replace(/\D/g, '')) || null,
      thumb: image?.image?.sources?.at(-1)?.url ?? '',
    })
    return
  }
  for (const k in node) collect(node[k], out, seen)
}

async function searchPage(q, signal) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=de&gl=DE`
  const r = await fetch(url, {
    signal,
    headers: {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
      'accept-language': 'de-DE,de;q=0.9,en;q=0.8',
      cookie: 'CONSENT=YES+1; SOCS=CAI', // ohne Cookie-Banner-Seite
    },
  })
  if (!r.ok) throw new Error(`YouTube ${r.status}`)
  const html = await r.text()
  // Zuweisung suchen (var ytInitialData = {...} oder window['ytInitialData'] = {...}), nicht irgendeine Erwähnung
  const m = /ytInitialData['"\]]*\s*=\s*\{/.exec(html)
  if (!m) throw new Error('Keine Ergebnisdaten gefunden')
  const open = m.index + m[0].length - 1
  const close = html.indexOf(';</script>', open)
  const data = JSON.parse(html.slice(open, close))
  const out = []
  collect(data?.contents ?? data, out, new Set())
  return out
}

/** @returns { handleHttp(req, res, url) → boolean } */
export function createYoutubeSearch({ accounts, log = console.log } = {}) {
  const cache = new Map() // q → { at, items }
  const rate = new Map() // userId → [Zeitstempel]

  async function search(q) {
    const hit = cache.get(q)
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.items
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    try {
      const key = process.env.YOUTUBE_API_KEY
      const items = (key ? await searchApi(q, key, ctrl.signal) : await searchPage(q, ctrl.signal))
        .filter((it) => it.title)
        .slice(0, MAX_ITEMS)
      cache.set(q, { at: Date.now(), items })
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
      return items
    } finally {
      clearTimeout(timer)
    }
  }

  function handleHttp(req, res, url) {
    if (url.pathname !== PATH) return false
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS)
      res.end()
      return true
    }
    if (req.method !== 'GET') {
      reply(res, 405, { error: 'Nur GET' })
      return true
    }
    const user = accounts?.userForToken(bearer(req))
    if (!user) {
      reply(res, 401, { error: 'Nicht angemeldet', code: 'auth' })
      return true
    }
    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 120)
    if (!q) {
      reply(res, 400, { error: 'Suchbegriff fehlt' })
      return true
    }
    const now = Date.now()
    const uid = user.id ?? user.username
    const recent = (rate.get(uid) ?? []).filter((t) => now - t < 60_000)
    if (recent.length >= RATE_PER_MIN) {
      reply(res, 429, { error: 'Zu viele Suchen – kurz warten.' })
      return true
    }
    recent.push(now)
    rate.set(uid, recent)

    search(q.toLowerCase()).then(
      (items) => reply(res, 200, { items }),
      (err) => {
        log(`[youtube] Suche fehlgeschlagen (${q}): ${err.message}`)
        reply(res, 502, { error: 'YouTube-Suche gerade nicht möglich.' })
      },
    )
    return true
  }

  return { handleHttp }
}
