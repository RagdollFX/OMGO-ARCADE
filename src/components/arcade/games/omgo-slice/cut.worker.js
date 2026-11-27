// OMGO SLICE: Web Worker für Netzschnitte – hält den Hauptthread frei (siehe cutService.js).
import { createCutHandler, transferables } from './cutService.js'

const handle = createCutHandler()

self.onmessage = (event) => {
  const out = handle(event.data)
  if (out) self.postMessage(out, transferables(out))
}
