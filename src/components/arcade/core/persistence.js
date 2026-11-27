// Persistenzschicht des ArcadeStores.
//
// Der Store spricht nur mit einem Adapter. Im Browser schreibt er in progressStorage (core/account.js): den
// Fortschritt des angemeldeten Arcade-Accounts, gespeichert in der Datenbank des Arena-Servers. Tests setzen
// einen Speicher-Adapter (setArcadeAdapter vor dem ersten Store-Zugriff). Schnittstelle:
//
//   load()           → Spielstand-Objekt | null            (darf ein Promise zurückgeben)
//   save(data)       → void                                (darf ein Promise zurückgeben; Fehler → store.syncError)
//   subscribe(cb)?   → unsubscribe                         (optional: Änderungen von außen, z. B. anderer Tab
//                                                           oder Server-Push; cb erhält den neuen Spielstand)
//   readLegacy(key)? → geparster alter Spielstand | null   (optional: nur für die einmalige Migration)
//
// ⚠ Lokaler Prototyp: localStorage ist NICHT manipulationssicher. Im produktiven Betrieb vergibt der Server
// Credits nur für validierte Ergebnisse und würfelt Cases selbst aus. Der Store protokolliert deshalb jede
// Buchung in `transactions` – ein API-Adapter kann diese Liste als Grundlage für den Abgleich verwenden.

import { progressStorage } from './account.js'

export const STORAGE_KEY = 'omg-arcade-store'

function parse(json) {
  try {
    return JSON.parse(json ?? 'null')
  } catch {
    return null
  }
}

export function createLocalStorageAdapter(key = STORAGE_KEY, storage = globalThis.localStorage) {
  let lastWritten = null
  return {
    load() {
      try {
        lastWritten = storage.getItem(key)
        return parse(lastWritten)
      } catch {
        return null
      }
    },
    save(data) {
      const json = JSON.stringify(data)
      if (json === lastWritten) return
      try {
        storage.setItem(key, json)
        lastWritten = json
      } catch {
        // Speicher voll oder gesperrt: Änderungen gelten nur für diese Sitzung
      }
    },
    // Anderer Tab hat den Spielstand geändert → sofort übernehmen
    subscribe(cb) {
      if (typeof storage.subscribe === 'function') {
        return storage.subscribe(key, (value) => {
          lastWritten = value
          const data = parse(value)
          if (data) cb(data)
        })
      }
      if (typeof window === 'undefined') return () => {}
      const onStorage = (e) => {
        if (e.key !== key || e.newValue === lastWritten) return
        lastWritten = e.newValue
        const data = parse(e.newValue)
        if (data) cb(data)
      }
      window.addEventListener('storage', onStorage)
      return () => window.removeEventListener('storage', onStorage)
    },
    readLegacy(legacyKey) {
      try {
        return parse(storage.getItem(legacyKey))
      } catch {
        return null
      }
    },
  }
}

/** Adapter im Arbeitsspeicher, für Tests und Umgebungen ohne localStorage. */
export function createMemoryAdapter(initial = null, legacy = {}) {
  let data = initial ? structuredClone(initial) : null
  return {
    load: () => (data ? structuredClone(data) : null),
    save: (next) => void (data = structuredClone(next)),
    readLegacy: (key) => legacy[key] ?? null,
    get data() {
      return data
    },
  }
}

let adapter = null

/** Adapter festlegen – muss vor dem ersten useArcadeStore() passieren (z. B. in main.js oder in Tests). */
export function setArcadeAdapter(next) {
  adapter = next
}

export function getArcadeAdapter() {
  if (!adapter) {
    adapter = typeof globalThis.localStorage !== 'undefined' ? createLocalStorageAdapter(STORAGE_KEY, progressStorage) : createMemoryAdapter()
  }
  return adapter
}
