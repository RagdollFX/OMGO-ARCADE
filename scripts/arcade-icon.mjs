// Wandelt ein Icon (PNG/GIF mit schwarzem Hintergrund) in ein kleines WebP mit durchsichtigen Ecken um.
// Der schwarze Hintergrund wird vom Bildrand aus entfernt; der Neon-Schein läuft weich ins Durchsichtige aus.
// Animierte GIFs werden zu einem Sprite (alle Bilder untereinander), z. B. für den Burger-Button.
//
//   node scripts/arcade-icon.mjs <eingabe> <ausgabe.webp> [--size 256]
//   node scripts/arcade-icon.mjs src/components/arcade/phone/burger-button.gif src/components/arcade/phone/burger-sprite.webp --size 128
import sharp from 'sharp'

const args = process.argv.slice(2)
const [src, out] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
const sizeArg = args.indexOf('--size')
const SIZE = sizeArg >= 0 ? Number(args[sizeArg + 1]) : 256
if (!src || !out || !(SIZE > 0)) {
  console.error('Aufruf: node scripts/arcade-icon.mjs <eingabe> <ausgabe.webp> [--size 256]')
  process.exit(1)
}

const HARD = 14 // bis zu dieser Helligkeit sicher Hintergrund
const SOFT = 70 // bis hier weicher Übergang

async function cutFrame(page) {
  const { data, info } = await sharp(src, { page }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const W = info.width
  const H = info.height
  const bright = (i) => Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
  // Flutfüllung vom Rand aus über dunkle Pixel
  const bg = new Uint8Array(W * H)
  const stack = []
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return
    const i = y * W + x
    if (bg[i] || bright(i) > SOFT) return
    bg[i] = 1
    stack.push(i)
  }
  for (let x = 0; x < W; x++) push(x, 0), push(x, H - 1)
  for (let y = 0; y < H; y++) push(0, y), push(W - 1, y)
  while (stack.length) {
    const i = stack.pop()
    if (bright(i) > HARD) continue // über Glow-Pixel nicht weiterlaufen
    const x = i % W
    const y = (i / W) | 0
    push(x + 1, y), push(x - 1, y), push(x, y + 1), push(x, y - 1)
  }
  for (let i = 0; i < W * H; i++) {
    if (!bg[i]) continue
    const b = bright(i)
    data[i * 4 + 3] = b <= HARD ? 0 : Math.round(((b - HARD) / (SOFT - HARD)) * 255)
  }
  return sharp(data, { raw: { width: W, height: H, channels: 4 } }).resize(SIZE, SIZE).png().toBuffer()
}

const { pages = 1 } = await sharp(src, { animated: true }).metadata()
const tiles = []
for (let f = 0; f < pages; f++) tiles.push({ input: await cutFrame(f), left: 0, top: f * SIZE })
const info = await sharp({ create: { width: SIZE, height: SIZE * pages, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(tiles)
  .webp({ quality: 90, alphaQuality: 100 })
  .toFile(out)
console.log(`${out}: ${info.width} × ${info.height} px, ${pages} Bild(er), ${(info.size / 1024).toFixed(1)} KB`)
