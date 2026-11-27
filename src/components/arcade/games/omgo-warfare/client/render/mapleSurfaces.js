import { MAT } from '../../shared/maps/builder.js'
import { createRng } from '../../shared/math.js'

// Raised details follow the occupied map cells. Open windows and doors cut
// the siding, and garden growth only appears on exposed lawn.
export function mapleSurfaces(world, block) {
  const random = createRng(48271)
  const v = world.voxelSize
  const siding = new Map([
    [MAT.sidingMint, 0xaed5c1],
    [MAT.sidingBlue, 0x9ebcd2],
    [MAT.sidingSalmon, 0xdca697],
    [MAT.sidingCream, 0xe9d9b7],
  ])
  const foliage = new Map([
    [MAT.mapleGreen, [0x62824a, 0x799747]],
    [MAT.mapleLime, [0xa5b75d, 0x8d9f4e]],
    [MAT.mapleRust, [0xb65336, 0xc96740]],
    [MAT.mapleCopper, [0xe28849, 0xc56d39]],
    [MAT.mapleGold, [0xe3b452, 0xc69746]],
    [MAT.hedge, [0x598246, 0x75934d]],
  ])
  const roofs = [MAT.roofRed, MAT.roofGrey]
  // Each run is one board lip. Sample both sides, including the interior
  // return of a window, without laying a continuous strip across openings.
  for (const acrossX of [true, false]) {
    const rows = acrossX ? world.sz : world.sx,
      cols = acrossX ? world.sx : world.sz
    for (let row = 1; row < rows - 1; row++)
      for (let y = 2; y < 29; y++) {
        for (let col = 1; col < cols - 1; col++) {
          const x = acrossX ? col : row,
            z = acrossX ? row : col
          const material = world.get(x, y, z)
          if (!siding.has(material)) continue
          for (const side of [-1, 1]) {
            const dx = acrossX ? 0 : side,
              dz = acrossX ? side : 0
            if (world.get(x + dx, y, z + dz)) continue
            const prevX = x - Number(acrossX),
              prevZ = z - Number(!acrossX)
            if (world.get(prevX, y, prevZ) === material && !world.get(prevX + dx, y, prevZ + dz))
              continue
            let end = col + 1
            while (end < cols - 1) {
              const nx = acrossX ? end : row,
                nz = acrossX ? row : end
              if (world.get(nx, y, nz) !== material || world.get(nx + dx, y, nz + dz)) break
              end++
            }
            const length = (end - col) * v,
              mid = ((col + end) * v) / 2,
              face = (row + (side > 0 ? 1 : 0)) * v + side * 0.012
            // Individual lapped clapboards have a recessed butt joint and a
            // lower drip edge. The cut follows actual doors and sills.
            const palette = siding.get(material)
            const shade = (palette >> 16) * .91 << 16 | ((palette >> 8 & 255) * .91 << 8) | (palette & 255) * .91
            let covered = 0
            while (covered < length - .001) {
              const span = Math.min(length-covered, covered ? 2.75 : .93 + ((y+row)%4)*.48)
              const along = mid-length/2+covered+span/2
              const center = face+side*.015
              block(acrossX?along:center,(y+.54)*v,acrossX?center:along,
                acrossX?span-.012:.052,v-.018,acrossX?.052:span-.012,palette)
              block(acrossX?along:center+side*.016,(y+.095)*v,acrossX?center+side*.016:along,
                acrossX?span-.012:.046,.032,acrossX?.046:span-.012,shade)
              covered += span
            }
          }
        }
      }
  }

  // Clusters break the canopy outline on the street-facing sides as well as
  // on top. Keep the bottom layers patchy so the branch structure shows.
  for (let y = 3; y < world.sy - 1; y++)
    for (let z = 1; z < world.sz - 1; z++)
      for (let x = 1; x < world.sx - 1; x++) {
        const mat = world.get(x, y, z)
        if (!foliage.has(mat)) continue
        if (random() > (mat === MAT.hedge ? 0.065 : 0.19)) continue
        const colors = foliage.get(mat)
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          if (world.get(x + dx, y, z + dz)) continue
          const cx = (x + 0.5 + dx * 0.5) * v,
            cy = (y + 0.5) * v,
            cz = (z + 0.5 + dz * 0.5) * v
          block(cx, cy, cz, 0.2, 0.15, 0.2, colors[0])
          block(cx + dx * 0.1, cy + 0.038, cz + dz * 0.1, 0.12, 0.073, 0.12, colors[1])
        }
      }

  for (let z = 1; z < world.sz - 1; z++)
    for (let x = 1; x < world.sx - 1; x++) {
      let y = world.sy - 1
      while (y > 0 && !world.get(x, y, z)) y--
      const mat = world.get(x, y, z),
        wx = (x + 0.5) * v,
        wz = (z + 0.5) * v,
        top = (y + 1) * v
      if (foliage.has(mat) && random() < 0.12) {
        const colors = foliage.get(mat)
        for (let i = 0; i < 3; i++) {
          const ox = (random() - 0.5) * v,
            oz = (random() - 0.5) * v
          block(
            wx + ox,
            top + 0.018 + i * 0.027,
            wz + oz,
            0.12 - i * 0.017,
            0.065,
            0.13 - i * 0.012,
            colors[i % 2],
          )
        }
      } else if (mat === MAT.grass && random() < 0.065) {
        for (let k = 0; k < 3; k++) {
          const h = 0.06 + random() * 0.1
          block(
            wx + k * 0.045,
            top + h / 2,
            wz + random() * 0.09,
            0.028,
            h,
            0.036,
            k === 0 ? 0x6b813e : 0x84934a,
            (k - 1) * 0.22,
          )
        }
      } else if (roofs.includes(mat)) {
        const shape = world.shapes[world.shapeAt(x, y, z)]
        const slope = shape ? (shape.hi - shape.lo) * shape.dir : 0
        const surface = shape ? (y + (shape.hi + shape.lo) / 2) * v : top
        const colors =
          mat === MAT.roofRed ? [0x99594a, 0x935347, 0x895146] : [0x687377, 0x626c74, 0x758080]
        block(
          wx,
          surface + 0.016,
          wz,
          v - .008,
          .054,
          (v + .025) * Math.sqrt(1 + slope * slope),
          colors[Math.floor(random() * 3)],
          0,
          0,
          -Math.atan(slope),
        )
      }
    }
}
