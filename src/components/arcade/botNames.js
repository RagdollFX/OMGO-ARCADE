// Zentrale Liste der Bot-Namen für alle Arcade-Spiele (Offline-Modus und Multiplayer-Server).
// Namen hier einfach ergänzen, ändern oder löschen – jedes Spiel zieht daraus zufällig.

export const BOT_NAMES = [
  'MC Thorsten',
  'SeBARSCHtian',
  'Fabian Arsch',
  'FeLACHS',
  'Hollibaba',
  'Herr Aal',
  'Bolt',
  'Grid Gus',
  'Mika Mint',
  'Rusty',
  'Zippy',
  'Kantig',
  'Lumen',
  'Quader Quinn',
  'Sparky',
  'Vroomba',
  'Neo Nox',
  'Blocky',
  'Neon',
  'Byte',
  'Cubix',
  'Rasterbert',
  'Glitch',
  'Ziegel',
  'Polygon',
  'Chunk',
  'Bitflip',
  'Stack',
  'Gizmo',
  'Nibble',
  'Vertex',
  'Krümel',
]

/**
 * Liefert `count` zufällige, verschiedene Bot-Namen.
 * Gibt es mehr Bots als Namen, bekommen die Wiederholungen eine Nummer ("Bolt 2").
 */
export function pickBotNames(count, rng = Math.random) {
  const pool = [...new Set(BOT_NAMES.map((n) => n.trim()).filter(Boolean))]
  if (!pool.length) pool.push('Bot')
  // Fisher-Yates-Mischen
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return Array.from({ length: count }, (_, i) => {
    const round = Math.floor(i / pool.length)
    const name = pool[i % pool.length]
    return round ? `${name} ${round + 1}` : name
  })
}
