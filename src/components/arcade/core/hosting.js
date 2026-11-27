// Wo und wie die Arcade ausgeliefert wird (gesetzt beim Build, siehe vite.config.js):
//
//   npm run dev / build      lokal bzw. im LAN, Arena-Server unter derselben Adresse (Vite-Proxy oder --static)
//   npm run build:pages      GitHub Pages (Modus "static"): Arena-Server nur, wenn VITE_ARENA_SERVER gesetzt ist
//   npm run build:artifact   Claude-Artifact (Modus "artifact"): nie ein Server erreichbar (CSP)
//   npm run deploy:build     Deploy-Paket für eine VM: Server unter derselben Adresse
//
// import.meta.env mit ?. – die Tests laden diese Module direkt in Node, dort gibt es kein import.meta.env.
const env = import.meta.env ?? {}

/**
 * Öffentlich ausgelieferte Version (Pages, Artifact, Deploy-Paket): nur die freigegebenen Menü-Songs
 * (core/menuMusic.js) und die öffentliche Thumbnail-Auswahl für OMGO MEMORY (thumbs-public/).
 */
export const PUBLIC_BUILD = env.VITE_PUBLIC_BUILD === '1'

/** Ist ein Arena-Server erreichbar (Login, Spielstände, Multiplayer, Freunde/Chat)? Sonst direkt als Gast. */
export const HAS_ARENA_SERVER =
  env.MODE === 'artifact' ? false : env.MODE === 'static' ? !!env.VITE_ARENA_SERVER : true
