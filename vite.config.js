import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// Port des lokalen Arena-Servers (server/warfare-server.mjs): Multiplayer, Accounts, Freunde/Chat
const WARFARE_PORT = Number(process.env.WARFARE_PORT ?? 3101)

const root = import.meta.dirname
const FULL_THUMBS = path.join(root, 'public', 'thumbs') // alle Creative-Thumbnails, nur lokal (nicht im Repository)
const PUBLIC_THUMBS = path.join(root, 'thumbs-public') // freigegebene Auswahl (nur lokal), scripts/select-thumbs.mjs

// Thumbnails für OMGO MEMORY:
//   - Builds (Pages, Artifact, Deploy-Paket, npm run build): nie – die Bilder kommen nur vom Arena-Server
//     (server/warfare-server.mjs, Route /thumbs/), ohne Server zeigt Memory Platzhalter
//   - Vite-Dev-Server: public/thumbs, falls vorhanden (aus dem Creative Manager kopiert), sonst thumbs-public/
// Außerdem entfernt der Plugin bei öffentlichen Builds Audio-Dateien, auf die kein Code mehr verweist
// (Vite kopiert Dateien aus einem eager import.meta.glob auch aus wegfallenden Zweigen, siehe core/menuMusic.js).
function arcadeAssets(publicBuild) {
  const useFull = () => !publicBuild && fs.existsSync(FULL_THUMBS)
  let outDir
  return {
    name: 'omgo-arcade-assets',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      if (useFull()) return
      server.middlewares.use('/thumbs', (req, res, next) => {
        const file = path.join(PUBLIC_THUMBS, decodeURIComponent(req.url.split('?')[0]))
        if (!file.startsWith(PUBLIC_THUMBS) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next()
        res.setHeader('content-type', file.endsWith('.json') ? 'application/json' : 'image/webp')
        fs.createReadStream(file).pipe(res)
      })
    },
    writeBundle() {
      // Vite kopiert public/ komplett mit – die Thumbnails dürfen in keinem Build landen
      fs.rmSync(path.join(outDir, 'thumbs'), { recursive: true, force: true })
      if (!publicBuild) return
      const assets = path.join(outDir, 'assets')
      const code = fs
        .readdirSync(assets)
        .filter((f) => /\.(js|css)$/.test(f))
        .map((f) => fs.readFileSync(path.join(assets, f), 'utf8'))
        .join('\n')
      for (const f of fs.readdirSync(assets)) {
        if (!/\.(mp3|ogg|oga|wav|m4a|aac|flac|opus)$/i.test(f)) continue
        if (!code.includes(f) && !code.includes(encodeURI(f)) && !code.includes(encodeURIComponent(f))) {
          fs.rmSync(path.join(assets, f))
        }
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Öffentlich: GitHub Pages (static), Artifact und das Deploy-Paket (setzt VITE_PUBLIC_BUILD=1)
  const publicBuild = mode === 'static' || mode === 'artifact' || process.env.VITE_PUBLIC_BUILD === '1'
  return {
    plugins: [vue(), vueDevTools(), arcadeAssets(publicBuild)],
    define: {
      'import.meta.env.VITE_PUBLIC_BUILD': JSON.stringify(publicBuild ? '1' : ''),
    },
    // Statische Versionen mit relativen Pfaden: laufen so auch unter https://<user>.github.io/<repo>/
    ...((mode === 'static' || mode === 'artifact') && { base: './' }),
    server: {
      proxy: {
        // WebSocket des Arena-Multiplayers: der Browser verbindet sich immer mit derselben Adresse wie die
        // Seite (z. B. http://192.168.1.20:5173/warfare-ws), Vite leitet an den Arena-Server weiter.
        '/warfare-ws': { target: `ws://127.0.0.1:${WARFARE_PORT}`, ws: true },
        '/warfare-health': { target: `http://127.0.0.1:${WARFARE_PORT}` },
        // Arcade-Accounts und Spielstände (server/accounts.mjs)
        '/arcade-api': { target: `http://127.0.0.1:${WARFARE_PORT}` },
        // OMGO CRAWLER: Run-Protokolle für die Spielanalyse (server/crawler-telemetry.mjs)
        '/crawler-api': { target: `http://127.0.0.1:${WARFARE_PORT}` },
        // OMGO RACING nutzt denselben Server-Prozess (eigener WebSocket-Pfad)
        '/racing-ws': { target: `ws://127.0.0.1:${WARFARE_PORT}`, ws: true },
        // Freundesliste, Chat, Einladungen und Anruf-Signalisierung (server/social.mjs)
        '/social-ws': { target: `ws://127.0.0.1:${WARFARE_PORT}`, ws: true },
      },
    },
  }
})
