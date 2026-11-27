// Speicherort der Spielstände: der Arcade-Account (core/account.js → Datenbank des Arena-Servers), mit
// Sicherungskopie. IndexedDB bleibt als Baustein erhalten, wird aber nicht mehr automatisch gewählt.
//
// Jeder Speichervorgang verschiebt den bisherigen Stand nach 'backup' und schreibt dann 'main' – in einer
// Transaktion. Ist 'main' beschädigt (nicht lesbar oder ungültig), lädt der Store die Sicherung.
// Rückfall ohne IndexedDB (z. B. privater Modus): localStorage mit derselben Schnittstelle; in Node: Speicher.
//   load(slot) → Objekt | null      save(data)      clear()      kind
import { SAVE_DB } from '../shared/config.js'
import { progressStorage } from '../../../core/account.js'

const STORE = 'saves'

function openDb(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB blockiert'))
  })
}

function idbStorage(name) {
  let dbp = null
  const db = () => (dbp ??= openDb(name))
  const tx = async (mode, fn) => {
    const d = await db()
    return new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode)
      const s = t.objectStore(STORE)
      let result
      fn(s, (r) => (result = r))
      t.oncomplete = () => resolve(result)
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error ?? new Error('Transaktion abgebrochen'))
    })
  }
  return {
    kind: 'indexeddb',
    load: (slot = 'main') =>
      tx('readonly', (s, done) => {
        const r = s.get(slot)
        r.onsuccess = () => done(r.result ?? null)
      }),
    save: (data) =>
      tx('readwrite', (s) => {
        const r = s.get('main')
        r.onsuccess = () => {
          if (r.result) s.put(r.result, 'backup')
          s.put(data, 'main')
        }
      }),
    clear: () => tx('readwrite', (s) => s.clear()),
    close: async () => (dbp ? (await dbp).close() : undefined),
  }
}

function localStorageStorage(prefix, storage = globalThis.localStorage) {
  const read = (k) => {
    try {
      return JSON.parse(storage.getItem(`${prefix}:${k}`) ?? 'null')
    } catch {
      return null
    }
  }
  return {
    kind: 'localStorage',
    load: async (slot = 'main') => read(slot),
    async save(data) {
      const cur = storage.getItem(`${prefix}:main`)
      if (cur) storage.setItem(`${prefix}:backup`, cur)
      storage.setItem(`${prefix}:main`, JSON.stringify(data))
    },
    async clear() {
      storage.removeItem(`${prefix}:main`)
      storage.removeItem(`${prefix}:backup`)
    },
  }
}

/** Speicher im Arbeitsspeicher (Tests); slots lassen sich vorbelegen */
export function createMemoryStorage(slots = {}) {
  const data = { ...slots }
  return {
    kind: 'memory',
    data,
    load: async (slot = 'main') => (data[slot] === undefined ? null : structuredClone(data[slot])),
    async save(d) {
      if (data.main !== undefined) data.backup = data.main
      data.main = structuredClone(d)
    },
    async clear() {
      delete data.main
      delete data.backup
    },
  }
}

/** Speicher des angemeldeten Arcade-Accounts (im Browser), sonst Arbeitsspeicher */
export async function createSaveStorage(name = SAVE_DB) {
  if (typeof window !== 'undefined') return localStorageStorage(`omg-underworld-${name}`, progressStorage)
  return createMemoryStorage()
}

/** Früheres Verhalten: IndexedDB des Browsers, Rückfall localStorage (nicht mehr automatisch genutzt) */
export async function createBrowserSaveStorage(name = SAVE_DB) {
  if (typeof indexedDB !== 'undefined') {
    try {
      const s = idbStorage(name)
      await s.load('main')
      return s
    } catch {
      // weiter mit localStorage
    }
  }
  if (typeof globalThis.localStorage !== 'undefined')
    return localStorageStorage(`omg-underworld-${name}`)
  return createMemoryStorage()
}
