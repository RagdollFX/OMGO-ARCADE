// Einmalige Übernahme alter, spielspezifischer Spielstände in den gemeinsamen ArcadeStore.
// Jede Migration läuft genau einmal (ihre id wird in state.migrations vermerkt). Die alten Schlüssel
// bleiben als Sicherung unverändert im Speicher liegen.
//
// Migrationen arbeiten nur mit den Rohdaten: Gegenstände werden nicht gegen die Spielkataloge geprüft,
// weil die Spiele erst beim Start geladen werden. Das passiert in store.registerGame.

const num = (v) => Math.max(0, Math.floor(Number(v) || 0))

export const LEGACY_MIGRATIONS = [
  {
    // OMGO WARFARE vor dem ArcadeStore: { credits, inventory, equipped, stats, history }
    id: 'omgo-warfare-profile-v1',
    legacyKey: 'omg-warfare-profile',
    apply(state, old) {
      const gameId = 'omgo-warfare'
      state.credits += num(old.credits)

      const inv = (state.inventory[gameId] ??= {})
      for (const [itemId, v] of Object.entries(old.inventory ?? {})) {
        const count = Math.max(1, num(v?.count))
        if (inv[itemId]) inv[itemId].count += count
        else inv[itemId] = { count, firstAt: Number(v?.firstAt) || Date.now() }
      }

      const eq = (state.equipped[gameId] ??= {})
      for (const [slot, itemId] of Object.entries(old.equipped ?? {})) {
        if (typeof itemId === 'string' && !eq[slot]) eq[slot] = itemId
      }

      const game = (state.games[gameId] ??= { stats: {}, history: [] })
      const { creditsEarned = 0, casesOpened = 0, ...rest } = old.stats ?? {}
      for (const [k, v] of Object.entries(rest)) {
        game.stats[k] = k.startsWith('best') ? Math.max(game.stats[k] ?? 0, num(v)) : (game.stats[k] ?? 0) + num(v)
      }
      game.stats.creditsEarned = (game.stats.creditsEarned ?? 0) + num(creditsEarned)
      game.stats.casesOpened = (game.stats.casesOpened ?? 0) + num(casesOpened)
      state.stats.creditsEarned += num(creditsEarned)
      state.stats.casesOpened += num(casesOpened)
      state.stats.sessionsPlayed += num(rest.matches)
      if (Array.isArray(old.history)) game.history = [...game.history, ...old.history].slice(0, 20)
    },
  },
]

/** Führt alle noch ausstehenden Migrationen aus. Gibt true zurück, wenn sich etwas geändert hat. */
export function runLegacyMigrations(state, adapter) {
  let changed = false
  for (const m of LEGACY_MIGRATIONS) {
    if (state.migrations.includes(m.id)) continue
    const old = adapter.readLegacy?.(m.legacyKey)
    if (old && typeof old === 'object') m.apply(state, old)
    state.migrations.push(m.id)
    changed = true
  }
  return changed
}
