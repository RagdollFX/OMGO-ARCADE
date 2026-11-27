// Tanz-Analyse der Hintergrundmusik zur Laufzeit: misst das Rohspektrum (menuMusic.readSpectrum) mehrmals pro
// Sekunde und wertet es mit grooveAnalyzer.js aus. Läuft nur, solange jemand zuhört (acquireGroove), z. B. das
// Desktop Pet – ohne Abnehmer kostet sie nichts.
//
// Messbar ist die Musik bei lokalen Songs immer, bei YouTube nur mit freigegebenem Tab-Ton (startTabSync).
// Sonst meldet readGroove() measured = false: das Tier kennt dann kein Tempo und schunkelt ruhig.
import { menuMusic, readSpectrum, SPECTRUM_BINS } from './menuMusic.js'
import { createGrooveAnalyzer, GROOVE_RATE } from './grooveAnalyzer.js'

const analyzer = createGrooveAnalyzer(GROOVE_RATE)
const bins = new Uint8Array(SPECTRUM_BINS)
let timer = null
let users = 0
let measuring = false
let song = ''

function tick() {
  const sampleRate = readSpectrum(bins)
  if (!sampleRate) {
    if (measuring) analyzer.reset()
    measuring = false
    return
  }
  // Neuer Song: Tempo und Stil frisch bestimmen (die Historie gehört zum alten)
  const key = `${menuMusic.source}:${menuMusic.title}`
  if (key !== song) {
    song = key
    analyzer.reset()
  }
  measuring = true
  analyzer.push(bins, sampleRate, performance.now() / 1000)
}

/**
 * Aktueller Stand der Musik fürs Tanzen.
 * @returns {{ playing: boolean, measured: boolean, ready: boolean, bpm: number, conf: number, beat: number,
 *   energy: number, intensity: number, kick: number, style: string, drops: number }}
 *   beat: fortlaufende Schläge (Nachkommastelle = Position im Schlag), style: sway|bob|groove|rave|headbang|hyper
 */
export function readGroove() {
  const playing = menuMusic.playing && menuMusic.enabled
  const r = analyzer.read(performance.now() / 1000)
  return { ...r, playing, measured: playing && measuring && r.ready }
}

/** Analyse anmelden; release() beendet sie wieder, sobald niemand mehr zuhört. */
export function acquireGroove() {
  if (users++ === 0) timer = setInterval(tick, 1000 / GROOVE_RATE)
  let released = false
  return {
    read: readGroove,
    release() {
      if (released) return
      released = true
      if (--users > 0) return
      clearInterval(timer)
      timer = null
      analyzer.reset()
      measuring = false
      song = ''
    },
  }
}
