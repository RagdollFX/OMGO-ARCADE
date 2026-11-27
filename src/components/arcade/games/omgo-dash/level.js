// Level von "OMG Run". Alle Angaben in Blöcken: x = linke Kante, y = Unterkante (0 = Boden).
// Abstände sind auf die Physik in engine.js abgestimmt (Sprung ≈ 2,2 Blöcke hoch, ≈ 4,6 weit).
export function buildLevel() {
  const spikes = []
  const blocks = []
  const pads = []
  const orbs = []

  const spike = (x, y = 0, count = 1) => {
    for (let i = 0; i < count; i++) spikes.push({ x: x + i, y })
  }
  const block = (x, y, w, h) => blocks.push({ x, y, w, h })
  const pad = (x, y = 0) => pads.push({ x, y })
  const orb = (x, y) => orbs.push({ x, y }) // x/y = Mittelpunkt

  // Aufwärmen: einzelne, doppelte, dreifache Spikes
  spike(20)
  spike(28)
  spike(35, 0, 2)
  spike(43, 0, 3)

  // Treppe hinauf und Sprung über die Spikes dahinter
  block(52, 0, 3, 1)
  block(57, 0, 3, 2)
  block(62, 0, 3, 3)
  spike(65, 0, 3)

  // Sprungfeld über eine Mauer
  pad(72)
  block(74, 0, 1, 2)

  // Spike-Grube mit Sprungring
  spike(84, 0, 5)
  orb(85.5, 2.2)

  // Plattformen über Spike-Lücken
  block(94, 0, 4, 1)
  spike(98, 0, 3)
  block(101, 0, 3, 1)
  spike(104, 0, 3)
  block(107, 0, 3, 1)
  spike(110, 0, 3)
  block(113, 0, 4, 1)

  // Spike auf der Plattform, danach Spikes am Boden
  block(122, 0, 8, 1)
  spike(125, 1)
  spike(131, 0, 2)

  // Lange Grube mit zwei Sprungringen
  spike(140, 0, 10)
  orb(141.5, 2.2)
  orb(146.5, 2.5)

  // Finale
  spike(158)
  spike(163, 0, 2)
  spike(169, 0, 3)
  block(176, 0, 2, 1)
  block(178, 0, 2, 2)
  block(180, 0, 2, 3)
  spike(182, 0, 3)
  pad(188)
  spike(190, 0, 3)

  // Gleiches Format wie ein Abschnitt aus endless.js, plus Ziel
  const length = 205
  return { spikes, blocks, pads, orbs, length, end: length + 40, finish: length + 1 }
}
