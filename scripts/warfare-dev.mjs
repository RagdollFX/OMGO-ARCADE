// Startet alles für den lokalen Multiplayer von OMGO WARFARE und OMGO RACING in einem Terminal:
//   1. den Arena-Server (WebSocket, Port 3101)
//   2. den Vite-Entwicklungsserver im LAN (--host), der /warfare-ws an den Arena-Server weiterleitet
// Danach erreichen Mitspieler die App unter http://<LAN-IP>:5173 – siehe Ausgabe.
//
// Aufruf: npm run arena  (derselbe Server bedient OMGO WARFARE und OMGO RACING)
import { spawn } from 'node:child_process'
import { createArenaServer, lanAddresses } from '../server/warfare-server.mjs'

const port = Number(process.env.WARFARE_PORT ?? 3101)

let arena
try {
  arena = await createArenaServer({ port, log: (msg) => console.log(`\x1b[36m[arena]\x1b[0m ${msg}`) })
} catch (err) {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${port} ist belegt – läuft der Arena-Server schon? Anderen Port: WARFARE_PORT=3102 npm run arena`)
  } else console.error(err)
  process.exit(1)
}

// Vite über die lokale Installation starten (funktioniert unter Windows, macOS und Linux)
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host'], {
  stdio: ['inherit', 'pipe', 'inherit'],
  env: { ...process.env, WARFARE_PORT: String(port) },
})

let printed = false
vite.stdout.on('data', (chunk) => {
  process.stdout.write(chunk)
  const text = chunk.toString()
  const m = /Local:\s+https?:\/\/[^:]+:(\d+)/.exec(text.replace(/\x1b\[[0-9;]*m/g, ''))
  if (m && !printed) {
    printed = true
    const vitePort = m[1]
    const ips = lanAddresses()
    console.log('\n  \x1b[33mOMGO WARFARE + OMGO RACING – LAN-Multiplayer bereit\x1b[0m')
    console.log(`  Arena-Server:   Port ${arena.port} (WebSocket über Vite: /warfare-ws, /racing-ws)`)
    if (ips.length) {
      for (const ip of ips) console.log(`  Mitspieler:     http://${ip}:${vitePort}`)
    } else {
      console.log('  Keine LAN-Adresse gefunden – ist der Rechner mit einem Netzwerk verbunden?')
    }
    console.log('  Im Spiel: Arcade → OMGO WARFARE bzw. OMGO RACING → Multiplayer → Lobby erstellen → Link teilen\n')
  }
})

function shutdown() {
  vite.kill()
  arena.close().then(() => process.exit(0))
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
vite.on('exit', (code) => {
  arena.close().then(() => process.exit(code ?? 0))
})
