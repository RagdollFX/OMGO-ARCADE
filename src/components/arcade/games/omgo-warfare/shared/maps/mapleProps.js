import { MAT } from './builder.js'

// Alle tragenden Teile liegen im Viertelmeter-Raster. Blüten und Beschriftungen
// sitzen auf expliziten Ankern, sodass auch die gedrehte Straßenhälfte passt.
export function mapleTree(s, x, z, height, autumn) {
  const bark = MAT.trunk
  const dark = autumn ? MAT.mapleRust : MAT.mapleGreen
  const mid = autumn ? MAT.mapleCopper : MAT.mapleLime
  const light = autumn ? MAT.mapleGold : MAT.mapleLime
  s.box(x - .25, 0, z - .25, x + .5, .5, z + .5, bark)
  s.box(x, .5, z, x + .5, height + .75, z + .5, bark)
  for (const [dx, dz] of [[-1, 0], [1, 1], [0, -1]]) {
    for (let k = 1; k <= 4; k++) {
      const bx = x + dx * k * .25, bz = z + dz * k * .25
      s.box(bx, height - 1 + k * .25, bz, bx + .5, height + k * .25, bz + .5, bark)
    }
  }
  function crown(cx, cy, cz, radius, rise, color) {
    const r = Math.ceil(radius * 4)
    for (let iz = -r; iz <= r; iz++) {
      for (let ix = -r; ix <= r; ix++) {
        const edge = radius * (1 + .09 * Math.sin(ix * .67 + iz * .43 + cx))
        const d = (ix * ix + iz * iz) / (16 * edge * edge)
        if (d >= 1) continue
        const half = Math.sqrt(1 - d) * rise
        const nx = cx + ix * .25, nz = cz + iz * .25
        const tuft = .12 * Math.sin(ix * .72 - iz * .94 + cz)
        s.box(nx, cy - half + tuft, nz, nx + .25, cy + half + tuft, nz + .25, color)
      }
    }
  }
  crown(x, height + 1.25, z, 1.65, 1.6, dark)
  crown(x - 1.25, height + .75, z + .25, 1.22, 1.12, dark)
  crown(x + 1, height + 1.25, z + .75, 1.32, 1.25, mid)
  crown(x + .5, height + 1.5, z - 1, 1.4, 1.3, dark)
  crown(x - .5, height + 2.25, z - .25, 1.35, 1.28, mid)
  crown(x + .5, height + 2.75, z + .25, 1.05, .9, light)
}

export function fence(s, x, z, length) {
  s.detail('picketFence', x, 0, z, length, .5)
  for (const y of [.25, .75]) s.proxyBox(x, y, z, x + length, y + .25, z + .25, MAT.wood)
  for (let i = 0; i < length; i += .5) {
    const post = i % 2 === 0
    s.proxyBox(x + i, 0, z + .25, x + i + .25, post ? 1.25 : 1, z + .5, MAT.picket)
  }
}

export function flowerBed(s, x, y, z, w, d, kind, raised = false) {
  if (raised) {
    s.box(x, y, z, x + w, y + .5, z + d, MAT.clay)
    s.box(x - .25, y + .5, z - .25, x + w + .25, y + .75, z + d + .25, MAT.clay)
    y += .75
  }
  s.box(x, y - .25, z, x + w, y, z + d, MAT.soil)
  s.detail(kind, x + w / 2, y, z + d / 2, w, d)
}

export function mailbox(s, x, z, color) {
  s.detail('letterbox', x+.125, 0, z+.125, .75, .75, 0, color)
  s.proxyBox(x, 0, z, x + .25, 1.25, z + .25, MAT.wood)
  s.proxyBox(x - .25, 1, z - .25, x + .5, 1.5, z + .5, color)
  s.proxyBox(x, 1.5, z - .25, x + .25, 1.75, z + .5, color)
  s.proxyBox(x + .5, 1.25, z, x + .75, 1.75, z + .25, MAT.carRed)
  s.proxyBox(x, 1.25, z + .5, x + .25, 1.5, z + .75, MAT.stone)
}

export function bench(s, x, y, z, width) {
  s.detail('parkBench', x+width/2, y, z+.375, width, .75)
  for (const offset of [.25, width - .5]) {
    s.proxyBox(x + offset, y, z, x + offset + .25, y + .5, z + .75, MAT.enamel)
    s.proxyBox(x + offset, y, z + .5, x + offset + .25, y + 1.25, z + .75, MAT.enamel)
  }
  s.proxyBox(x, y + .5, z, x + width, y + .75, z + .75, MAT.wood)
  s.proxyBox(x, y + 1, z + .5, x + width, y + 1.25, z + .75, MAT.wood)
}

export function streetlamp(s, x, z) {
  s.detail('lantern', x+.125, 0, z+.125, 1.5, .75)
  s.proxyBox(x - .25, 0, z - .25, x + .5, .5, z + .5, MAT.stone)
  s.proxyBox(x, .5, z, x + .25, 4.5, z + .25, MAT.enamel)
  s.proxyBox(x, 4.25, z, x + 1.25, 4.5, z + .25, MAT.enamel)
  s.proxyBox(x + .75, 4, z - .25, x + 1.5, 4.25, z + .5, MAT.lamp)
  s.proxyBox(x + .5, 4.25, z - .25, x + 1.5, 4.5, z + .5, MAT.enamel)
}

export function frontWindows(s) {
  for (const [x, y] of [[7, 1], [7, 4.5], [13, 4.5]]) {
    for (const edge of [x - .75, x + 3.25]) {
      s.box(edge, y, 17, edge + .5, y + 1, 17.25, MAT.enamel)
    }
    s.box(x - .25, y - .25, 17, x + 3.25, y, 17.5, MAT.picket)
    s.box(x + .25, y - .5, 17.25, x + 2.75, y - .25, 17.75, MAT.clay)
    s.detail('geranium', x + 1.5, y - .25, 17.56, 2.3, .32)
  }
  // Vordach, Firstkante und Regenfallrohr
  s.box(4.5, 6, 17.25, 17.5, 6.25, 17.75, MAT.picket)
  s.box(5, 0, 17, 5.25, 6.25, 17.25, MAT.enamel)
  s.box(4.75, 0, 17, 5.25, .25, 17.5, MAT.enamel)
  s.proxyBox(13.75, 9.5, 8.75, 15.25, 9.75, 10.25, MAT.clay)
}

export function patio(s) {
  s.detail('gardenTable', 18.125, 0, 51.625, 2.5, 1.5)
  // Tisch mit offenem Untergestell und gestufter, zweifarbiger Schirmbespannung.
  s.proxyBox(17, .75, 51, 19.5, 1, 52.5, MAT.wood)
  for (const x of [17.25, 19]) for (const z of [51.25, 52]) {
    s.proxyBox(x, 0, z, x + .25, .75, z + .25, MAT.enamel)
  }
  s.proxyBox(18, 1, 51.5, 18.25, 3, 51.75, MAT.wood)
  for (let iz = -5; iz <= 5; iz++) {
    for (let ix = -5; ix <= 5; ix++) {
      const ring = Math.max(Math.abs(ix), Math.abs(iz))
      if (Math.abs(ix) + Math.abs(iz) > 8) continue
      const y = 3 - Math.floor(ring / 2) * .25
      const panel = Math.abs(ix) > Math.abs(iz) ? MAT.canvas : MAT.picket
      s.proxyBox(18 + ix * .25, y, 51.5 + iz * .25, 18.25 + ix * .25, y + .25, 51.75 + iz * .25, panel)
    }
  }
  bench(s, 17, 0, 53, 2.5)
}
