// Schriften des Arcade:
// - 'Press Start 2P'      Pixel-Schrift für alles (Titel, Buttons, HUD, Labels, Canvas-Texte)
// - 'Press Start Compact' dieselbe Schrift, kleiner gezeichnet (75 %) – für Stellen, deren Größen auf
//                         normale Schriften (Roboto, Impact, Monospace …) abgestimmt waren; Press Start
//                         hat riesige Glyphen (Versalhöhe 0,875 em, jedes Zeichen 1 em breit)
// - 'Arcade Sans'         Pixelify Sans (Stärken 400–700) nur für längere Fließtexte, wo Press Start
//                         unlesbar würde; leicht vergrößert, weil Pixelify eine kleine x-Höhe hat
// Einmal importieren genügt; die Schriften werden sofort geladen, damit Canvas-Texte sie gleich finden.
import '@fontsource/press-start-2p'
import pressLatin from '@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff2?url'
import pressLatinExt from '@fontsource/press-start-2p/files/press-start-2p-latin-ext-400-normal.woff2?url'
import pixLatin from '@fontsource-variable/pixelify-sans/files/pixelify-sans-latin-wght-normal.woff2?url'
import pixLatinExt from '@fontsource-variable/pixelify-sans/files/pixelify-sans-latin-ext-wght-normal.woff2?url'

export const ARCADE_PIXEL = "'Press Start 2P', ui-monospace, monospace"
export const ARCADE_COMPACT = "'Press Start Compact', ui-monospace, monospace"
export const ARCADE_SANS = "'Arcade Sans', system-ui, sans-serif"

const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
const LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'

// [Familie, Datei, Unicode-Bereich, Stärken, size-adjust, sofort laden]
const FACES = [
  ['Press Start Compact', pressLatin, LATIN, '400', '75%', true],
  ['Press Start Compact', pressLatinExt, LATIN_EXT, '400', '75%', false],
  ['Arcade Sans', pixLatin, LATIN, '400 700', '110%', true],
  ['Arcade Sans', pixLatinExt, LATIN_EXT, '400 700', '110%', false],
]

let ready = Promise.resolve()

if (typeof document !== 'undefined' && document.fonts && !document.fonts.__arcadeFonts) {
  document.fonts.__arcadeFonts = true
  const loads = [document.fonts.load("16px 'Press Start 2P'").catch(() => {})]
  for (const [family, url, unicodeRange, weight, sizeAdjust, eager] of FACES) {
    const face = new FontFace(family, `url(${url}) format('woff2')`, {
      weight,
      style: 'normal',
      display: 'swap',
      unicodeRange,
      sizeAdjust,
    })
    document.fonts.add(face)
    if (eager) loads.push(face.load().catch(() => {}))
  }
  ready = Promise.all(loads)
}

/** Erfüllt, sobald die Arcade-Schriften geladen sind (für Canvas-Texte). */
export const arcadeFontsReady = ready
