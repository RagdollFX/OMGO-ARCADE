// Spielkarten: Geometrie, Materialien und Motive.
//
// Jede Karte ist ein dünner Papierkörper mit zwei bedruckten Seiten:
//   - Rückseite (oben, wenn verdeckt): Papier mit violettem Druck und Goldfolie. Die Goldfolie steht auch
//     in einer eigenen ORM-Textur (metallisch, glatter), damit sie im Kerzenlicht wirklich glänzt.
//   - Vorderseite: Papier mit dem Thumbnail des Creatives (aus /thumbs). Das ist die beleuchtete
//     WebGL-Fassung, die beim Umdrehen und Laden zu sehen ist.
// Liegt die Karte offen, blendet darüber das echte, animierte Creative als iframe ein (CSS3DRenderer,
// exakt auf die Kartenfläche gelegt, Rückseite ausgeblendet – es dreht sich also mit der Karte).
import '../../core/fonts.js'
import * as THREE from 'three'
import { thumbsBase } from '../../core/hosting.js'
import { CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js'

export const CARD = { w: 1.0, d: 1.4, t: 0.028, r: 0.075, gap: 0.17 }
const PX_W = 512
const PX_H = Math.round(PX_W * (CARD.d / CARD.w))
const FACE_MARGIN = 34 // Rand um das Motiv auf der Vorderseite (px)

const GOLD = ['#7a4f12', '#f6d27a', '#b8862b', '#fff1b8', '#9a6a1c']

// Lage der Vorderseite: zeigt nach unten (-y), Motiv-Oben Richtung -z. Nach dem Umdrehen um z liegt
// sie aufrecht und nicht gespiegelt vor der Kamera.
const FACE_Q = new THREE.Quaternion()
  .setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI)
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2))

function roundedRect(w, h, r) {
  const s = new THREE.Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

function canvasPath(g, x, y, w, h, r) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}

// Papier als Untergrund, eingefärbt per multiply
function paperBase(g, paper, tint) {
  if (paper) g.drawImage(paper, 0, 0, PX_W, PX_H)
  else {
    g.fillStyle = '#e9dcc0'
    g.fillRect(0, 0, PX_W, PX_H)
  }
  if (tint) {
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = tint
    g.fillRect(0, 0, PX_W, PX_H)
    g.globalCompositeOperation = 'source-over'
  }
}

function makeCanvas() {
  const c = document.createElement('canvas')
  c.width = PX_W
  c.height = PX_H
  return c
}

// Rückseite: Rahmen, Ecken-Ornamente, Medaillon mit Fragezeichen, "OMGO".
// draw(g, ink) zeichnet nur die Formen; ink(type) liefert die Farbe (Albedo oder ORM).
function drawBackLayout(g, ink) {
  const cx = PX_W / 2
  const cy = PX_H / 2
  g.lineJoin = 'round'
  // Doppelter Rahmen
  g.strokeStyle = ink('gold')
  g.lineWidth = 7
  canvasPath(g, 22, 22, PX_W - 44, PX_H - 44, 26)
  g.stroke()
  g.lineWidth = 2.5
  canvasPath(g, 38, 38, PX_W - 76, PX_H - 76, 18)
  g.stroke()
  // Rautenmuster im Innenfeld
  g.save()
  canvasPath(g, 40, 40, PX_W - 80, PX_H - 80, 16)
  g.clip()
  g.strokeStyle = ink('pattern')
  g.lineWidth = 1.5
  for (let i = -PX_H; i < PX_W + PX_H; i += 30) {
    g.beginPath()
    g.moveTo(i, 0)
    g.lineTo(i + PX_H, PX_H)
    g.moveTo(i, PX_H)
    g.lineTo(i + PX_H, 0)
    g.stroke()
  }
  g.restore()
  // Ecken
  g.fillStyle = ink('gold')
  for (const [x, y] of [
    [58, 58],
    [PX_W - 58, 58],
    [58, PX_H - 58],
    [PX_W - 58, PX_H - 58],
  ]) {
    g.beginPath()
    g.moveTo(x, y - 14)
    g.lineTo(x + 10, y)
    g.lineTo(x, y + 14)
    g.lineTo(x - 10, y)
    g.closePath()
    g.fill()
  }
  // Medaillon
  g.fillStyle = ink('medal')
  g.beginPath()
  g.arc(cx, cy, 128, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = ink('gold')
  g.lineWidth = 8
  g.stroke()
  g.lineWidth = 2.5
  g.beginPath()
  g.arc(cx, cy, 112, 0, Math.PI * 2)
  g.stroke()
  // Strahlen um das Medaillon
  g.lineWidth = 3
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    g.beginPath()
    g.moveTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140)
    g.lineTo(cx + Math.cos(a) * (i % 2 ? 158 : 176), cy + Math.sin(a) * (i % 2 ? 158 : 176))
    g.stroke()
  }
  g.fillStyle = ink('gold')
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '190px "Press Start Compact", monospace'
  g.fillText('?', cx, cy + 10)
  g.font = '26px "Press Start 2P", monospace'
  g.fillText('OMGO', cx, 104)
  g.save()
  g.translate(cx, PX_H - 104)
  g.rotate(Math.PI)
  g.fillText('OMGO', 0, 0)
  g.restore()
}

function backCanvases(paper, paperOrm) {
  const albedo = makeCanvas()
  const ga = albedo.getContext('2d')
  paperBase(ga, paper, '#5a2a7e')
  // Leichte Abnutzung zur Mitte hin heller
  const vignette = ga.createRadialGradient(PX_W / 2, PX_H / 2, 40, PX_W / 2, PX_H / 2, PX_H * 0.7)
  vignette.addColorStop(0, 'rgba(255,220,255,0.10)')
  vignette.addColorStop(1, 'rgba(20,0,30,0.35)')
  ga.fillStyle = vignette
  ga.fillRect(0, 0, PX_W, PX_H)
  const goldGrad = ga.createLinearGradient(0, 0, PX_W, PX_H)
  GOLD.forEach((c, i) => goldGrad.addColorStop(i / (GOLD.length - 1), c))
  drawBackLayout(ga, (type) =>
    type === 'gold' ? goldGrad : type === 'medal' ? 'rgba(40,10,60,0.55)' : 'rgba(255,200,120,0.12)',
  )

  // ORM: R = AO, G = Roughness, B = Metalness. Papier stumpf, Goldfolie metallisch und glatt.
  const orm = makeCanvas()
  const go = orm.getContext('2d')
  if (paperOrm) go.drawImage(paperOrm, 0, 0, PX_W, PX_H)
  else {
    go.fillStyle = 'rgb(255,220,0)'
    go.fillRect(0, 0, PX_W, PX_H)
  }
  drawBackLayout(go, (type) =>
    type === 'gold' ? 'rgb(255,85,255)' : type === 'medal' ? 'rgb(235,200,0)' : 'rgb(255,190,0)',
  )
  return { albedo, orm }
}

// Rechteck des Motivs auf der Vorderseite (px), passend zum Seitenverhältnis des Creatives
function motifRect(ratio) {
  const iw = PX_W - FACE_MARGIN * 2
  const ih = PX_H - FACE_MARGIN * 2
  let w = iw
  let h = iw / ratio
  if (h > ih) {
    h = ih
    w = ih * ratio
  }
  return { x: (PX_W - w) / 2, y: (PX_H - h) / 2, w, h }
}

function faceCanvas(paper, image, ratio) {
  const c = makeCanvas()
  const g = c.getContext('2d')
  paperBase(g, paper, '#f4e6c8')
  g.strokeStyle = 'rgba(70,40,15,0.55)'
  g.lineWidth = 3
  canvasPath(g, 14, 14, PX_W - 28, PX_H - 28, 20)
  g.stroke()
  const r = motifRect(ratio)
  // Schatten unter dem Motiv
  g.fillStyle = 'rgba(40,20,5,0.45)'
  g.fillRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8)
  if (image) g.drawImage(image, r.x, r.y, r.w, r.h)
  return c
}

function jokerCanvas(paper) {
  const c = makeCanvas()
  const g = c.getContext('2d')
  paperBase(g, paper, '#f2ddb0')
  const cx = PX_W / 2
  g.strokeStyle = '#8a5a14'
  g.lineWidth = 6
  canvasPath(g, 20, 20, PX_W - 40, PX_H - 40, 24)
  g.stroke()
  // Bierkrug
  const top = 210
  const bottom = 520
  g.fillStyle = '#9b6a35'
  g.strokeStyle = '#3b2210'
  g.lineWidth = 6
  canvasPath(g, cx - 110, top, 220, bottom - top, 18)
  g.fill()
  g.stroke()
  g.lineWidth = 4
  for (let x = cx - 70; x < cx + 110; x += 45) {
    g.beginPath()
    g.moveTo(x, top + 8)
    g.lineTo(x, bottom - 8)
    g.stroke()
  }
  g.fillStyle = '#4b4b4b'
  for (const y of [top + 40, bottom - 60]) g.fillRect(cx - 114, y, 228, 18)
  g.lineWidth = 22
  g.strokeStyle = '#7a4f22'
  g.beginPath()
  g.arc(cx + 112, (top + bottom) / 2, 72, -Math.PI / 2, Math.PI / 2)
  g.stroke()
  // Schaum
  g.fillStyle = '#fff6e0'
  g.strokeStyle = '#3b2210'
  g.lineWidth = 5
  g.beginPath()
  for (let i = 0; i < 6; i++) g.arc(cx - 95 + i * 38, top - 4 + (i % 2) * 8, 34, Math.PI, 0)
  g.fill()
  g.stroke()
  g.fillStyle = '#c2272d'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '30px "Press Start 2P", monospace'
  g.fillText('+1 ♥', cx, 610)
  g.fillStyle = '#5a3412'
  g.font = '28px "Press Start 2P", monospace'
  g.fillText('PROST!', cx, 112)
  return c
}

export function createCardKit(lib) {
  const shape = roundedRect(CARD.w, CARD.d, CARD.r)
  const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: CARD.t, bevelEnabled: false, curveSegments: 6 })
  bodyGeo.translate(0, 0, -CARD.t / 2)
  bodyGeo.rotateX(-Math.PI / 2)

  const sideGeo = new THREE.ShapeGeometry(roundedRect(CARD.w - 0.004, CARD.d - 0.004, CARD.r), 6)
  const uv = sideGeo.attributes.uv
  const pos = sideGeo.attributes.position
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, pos.getX(i) / CARD.w + 0.5, pos.getY(i) / CARD.d + 0.5)
  }
  const backGeo = sideGeo.clone()
  backGeo.rotateX(-Math.PI / 2)
  backGeo.translate(0, CARD.t / 2 + 0.0008, 0)
  const faceGeo = sideGeo.clone()
  faceGeo.applyQuaternion(FACE_Q)
  faceGeo.translate(0, -(CARD.t / 2 + 0.0008), 0)
  sideGeo.dispose()

  const glowGeo = new THREE.PlaneGeometry(CARD.w + 1.4, CARD.d + 1.4)
  glowGeo.rotateX(-Math.PI / 2)

  const paper = lib.image('paper-color')
  const paperOrm = lib.image('paper-orm')
  const paperNormal = lib.texture('paper-normal')
  const paperHeight = lib.texture('paper-height')

  const edgeMat = lib.pbr('paper', { color: 0xcdb894, bumpScale: 0.4 })

  const back = backCanvases(paper, paperOrm)
  const backMap = new THREE.CanvasTexture(back.albedo)
  backMap.colorSpace = THREE.SRGBColorSpace
  backMap.anisotropy = lib.anisotropy
  const backOrm = new THREE.CanvasTexture(back.orm)
  backOrm.anisotropy = lib.anisotropy
  const backMat = lib.withBump(
    new THREE.MeshStandardMaterial({
      map: backMap,
      roughnessMap: backOrm,
      metalnessMap: backOrm,
      aoMap: backOrm,
      normalMap: paperNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      bumpMap: paperHeight,
      bumpScale: 0.8,
      roughness: 1,
      metalness: 1,
      envMapIntensity: 1.6,
    }),
  )

  function faceMaterial(canvas) {
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = lib.anisotropy
    return lib.withBump(
      new THREE.MeshStandardMaterial({
        map,
        roughnessMap: lib.texture('paper-orm'),
        aoMap: lib.texture('paper-orm'),
        normalMap: paperNormal,
        normalScale: new THREE.Vector2(0.35, 0.35),
        bumpMap: paperHeight,
        bumpScale: 0.5,
        roughness: 0.95,
        metalness: 0,
        emissive: 0xffffff, // wird vor der Kamera hochgedreht (engine.js)
        emissiveMap: map,
        emissiveIntensity: 0,
      }),
    )
  }

  // Ein Material pro Paar (beide Karten zeigen dasselbe Motiv)
  function pairFace(pick) {
    const { width, height } = pick.creative.layout
    return faceMaterial(faceCanvas(paper, pick.image, width / height))
  }
  const jokerFace = () => faceMaterial(jokerCanvas(paper))

  function glowMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(1, 0.75, 0.3) },
        uOpacity: { value: 0 },
        uSize: { value: new THREE.Vector2(CARD.w + 1.4, CARD.d + 1.4) },
        uHalf: { value: new THREE.Vector2(CARD.w / 2, CARD.d / 2) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uOpacity; uniform vec2 uSize; uniform vec2 uHalf;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * uSize;
          vec2 d = abs(p) - (uHalf - 0.075);
          float dist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.075;
          float a = exp(-max(dist, 0.0) * 6.0) * smoothstep(-0.05, 0.02, dist);
          gl_FragColor = vec4(uColor * a * uOpacity * 2.2, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  }

  function makeCard(faceMat) {
    const group = new THREE.Group()
    const body = new THREE.Mesh(bodyGeo, edgeMat)
    body.castShadow = true
    body.receiveShadow = true
    const backMesh = new THREE.Mesh(backGeo, backMat)
    backMesh.receiveShadow = true
    const faceMesh = new THREE.Mesh(faceGeo, faceMat)
    faceMesh.receiveShadow = true
    group.add(body, backMesh, faceMesh)
    const glow = new THREE.Mesh(glowGeo, glowMaterial())
    glow.renderOrder = 5
    return { group, body, glow }
  }

  function dispose() {
    ;[bodyGeo, backGeo, faceGeo, glowGeo, backMap, backOrm, backMat].forEach((x) => x.dispose())
  }

  return { makeCard, pairFace, jokerFace, dispose }
}

// ---------- Live-Creative als iframe auf der Kartenfläche ----------
export function createLiveFace(creative) {
  const { width: w, height: h } = creative.layout
  const r = motifRect(w / h)
  const worldW = (r.w / PX_W) * CARD.w

  const el = document.createElement('div')
  el.style.cssText = [
    `width:${w}px`,
    `height:${h}px`,
    'overflow:hidden',
    'pointer-events:none',
    'backface-visibility:hidden',
    '-webkit-backface-visibility:hidden',
    'background:#000',
    'opacity:0',
    'transition:opacity .45s ease',
  ].join(';')
  const iframe = document.createElement('iframe')
  iframe.src = creative.url
  iframe.width = String(w)
  iframe.height = String(h)
  iframe.tabIndex = -1
  iframe.title = `${creative.client} – ${creative.campaignsText}`
  iframe.setAttribute('scrolling', 'no')
  iframe.setAttribute('loading', 'eager')
  // Warm an das Kerzenlicht angepasst
  iframe.style.cssText = 'display:block;border:0;pointer-events:none;filter:sepia(.18) saturate(.95) brightness(.9) contrast(1.05)'
  const shade = document.createElement('div')
  shade.style.cssText = [
    'position:absolute',
    'inset:0',
    'pointer-events:none',
    'background:radial-gradient(ellipse at 50% 45%, rgba(255,190,120,0.06) 30%, rgba(30,12,0,0.38) 100%)',
    'box-shadow:inset 0 0 0 1px rgba(40,20,5,.5)',
  ].join(';')
  el.append(iframe, shade)
  iframe.addEventListener('load', () => setTimeout(() => (el.style.opacity = '1'), 300))

  const object = new CSS3DObject(el)
  el.style.pointerEvents = 'none'
  object.quaternion.copy(FACE_Q)
  object.position.set(0, -(CARD.t / 2 + 0.003), 0)
  object.scale.setScalar(worldW / w)
  return object
}

// ---------- Auswahl der Creatives ----------
const MIN_RATIO = 0.3
const MAX_RATIO = 2.6

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}
export { shuffle }

function usable(c) {
  const l = c.layout
  if (!l || l.fill || c.responsive || !(l.width > 0 && l.height > 0)) return false
  const ratio = l.width / l.height
  return ratio >= MIN_RATIO && ratio <= MAX_RATIO
}

// ---------- Platzhalter (Server aus oder ohne Thumbnails) ----------
// Erfundene "Creatives" mit eigenem Motiv: Farbe, Form und Nummer, je Paar eindeutig.
const PLACEHOLDER_COUNT = 48
const PLACEHOLDER_SIZES = [
  [300, 250],
  [300, 600],
  [320, 480],
  [336, 280],
  [800, 600],
  [970, 500],
]
const PLACEHOLDER_SHAPES = ['circle', 'triangle', 'square', 'diamond', 'star', 'hexagon', 'ring', 'cross']

function placeholderList() {
  return Array.from({ length: PLACEHOLDER_COUNT }, (_, i) => {
    const [width, height] = PLACEHOLDER_SIZES[i % PLACEHOLDER_SIZES.length]
    return { id: `placeholder-${i}`, url: null, client: '', campaignsText: `placeholder-${i}`, placeholder: i, layout: { width, height } }
  })
}

function shapePath(g, shape, cx, cy, r) {
  g.beginPath()
  const poly = (n, rot = -Math.PI / 2, inner = null) => {
    const pts = inner ? n * 2 : n
    for (let k = 0; k < pts; k++) {
      const a = rot + (k * Math.PI * 2) / pts
      const rr = inner && k % 2 ? r * inner : r
      g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
    }
    g.closePath()
  }
  if (shape === 'circle') g.arc(cx, cy, r, 0, Math.PI * 2)
  else if (shape === 'ring') {
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.arc(cx, cy, r * 0.55, 0, Math.PI * 2, true)
  } else if (shape === 'triangle') poly(3)
  else if (shape === 'square') poly(4, Math.PI / 4)
  else if (shape === 'diamond') poly(4)
  else if (shape === 'hexagon') poly(6)
  else if (shape === 'star') poly(5, -Math.PI / 2, 0.45)
  else {
    const t = r * 0.36
    g.rect(cx - t, cy - r, t * 2, r * 2)
    g.rect(cx - r, cy - t, r * 2, t * 2)
  }
}

function placeholderImage(creative) {
  const i = creative.placeholder
  const { width, height } = creative.layout
  const scale = 360 / Math.max(width, height)
  const w = Math.round(width * scale)
  const h = Math.round(height * scale)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  const hue = (i * 137.508) % 360 // goldener Winkel: benachbarte Nummern haben deutlich andere Farben
  const bg = g.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, `hsl(${hue} 70% 32%)`)
  bg.addColorStop(1, `hsl(${(hue + 40) % 360} 75% 18%)`)
  g.fillStyle = bg
  g.fillRect(0, 0, w, h)
  // feine Diagonalstreifen
  g.strokeStyle = 'rgba(255,255,255,0.06)'
  g.lineWidth = 6
  for (let x = -h; x < w; x += 22) {
    g.beginPath()
    g.moveTo(x, h)
    g.lineTo(x + h, 0)
    g.stroke()
  }
  const r = Math.min(w, h) * 0.28
  const cx = w / 2
  const cy = h / 2 - Math.min(w, h) * 0.06
  shapePath(g, PLACEHOLDER_SHAPES[i % PLACEHOLDER_SHAPES.length], cx, cy, r)
  g.fillStyle = `hsl(${(hue + 180) % 360} 90% 65%)`
  g.shadowColor = 'rgba(0,0,0,0.45)'
  g.shadowBlur = 12
  g.fill('evenodd')
  g.shadowBlur = 0
  g.fillStyle = '#fff'
  g.font = `${Math.round(Math.min(w, h) * 0.11)}px "Press Start 2P", monospace`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(String(i + 1).padStart(2, '0'), cx, Math.min(h - Math.min(w, h) * 0.1, cy + r + Math.min(w, h) * 0.14))
  return c
}

async function loadThumb(creative) {
  if (creative.placeholder !== undefined) return placeholderImage(creative)
  const base = thumbsBase()
  if (!base) return null
  for (const src of [`${base}m/${creative.id}.webp`, `${base}${creative.id}.webp`]) {
    try {
      const img = new Image()
      img.decoding = 'async'
      img.crossOrigin = 'anonymous' // Bild vom Arena-Server landet in einer WebGL-Textur
      img.src = src
      await img.decode()
      const ratio = creative.layout.width / creative.layout.height
      // Thumbnail muss zum Format passen, sonst sitzt das iframe nicht auf dem Bild
      if (Math.abs(img.naturalWidth / img.naturalHeight - ratio) / ratio < 0.15) return img
      return null
    } catch {
      // nächste Variante probieren
    }
  }
  return null
}

// Ohne API: Liste der vorhandenen Thumbnails (scripts/thumbs-index.mjs), vom Arena-Server. Gespielt wird dann
// nur mit den Vorschaubildern, ohne iframes. Server aus oder ohne Thumbnails: leere Liste → Platzhalter.
async function thumbIndex() {
  const base = thumbsBase()
  if (!base) return []
  try {
    const res = await fetch(`${base}index.json`, { signal: AbortSignal.timeout?.(5000) })
    if (!res.ok) return []
    const list = await res.json()
    return list.map((t) => ({
      id: t.id,
      url: null,
      client: '',
      campaignsText: t.id,
      layout: { width: t.w, height: t.h },
    }))
  } catch {
    return []
  }
}

// Zieht zufällige Creatives mit Thumbnail. Pro Runde jede Kampagne höchstens einmal,
// über die Runden hinweg möglichst keine Wiederholungen.
// Jede gezogene Karte trägt live = true, wenn sie ein echtes Creative mit URL ist. Ob das iframe dann
// wirklich läuft, entscheidet isLive() beim Aufdecken: nur bei bestehender API-Verbindung, sonst
// bleibt das Thumbnail.
// getCreatives: liefert die aktuelle Liste aus dem Store. Startet das Spiel ohne API (nur /thumbs)
// und kommen die Creatives später doch noch, wechselt der Stapel zur nächsten Runde auf sie.
export async function createDeck(creatives, { getCreatives = null, isLive = () => true } = {}) {
  let source = (creatives ?? []).filter(usable)
  let offline = !source.length
  if (offline) source = (await thumbIndex()).filter(usable)
  if (!source.length) source = placeholderList() // kein Server erreichbar

  let pool = shuffle(source)
  let cursor = 0
  const usedKeys = new Set()
  const keyOf = (c) => `${c.client}|${c.campaignsText}`

  function upgrade() {
    if (!offline || !getCreatives || !isLive()) return
    const fresh = (getCreatives() ?? []).filter(usable)
    if (!fresh.length) return
    pool = shuffle(fresh)
    cursor = 0
    usedKeys.clear()
    offline = false
  }

  async function draw(count) {
    upgrade()
    const picked = []
    const roundKeys = new Set()
    let wraps = 0
    while (picked.length < count) {
      if (cursor >= pool.length) {
        if (!pool.length || ++wraps > 2) break
        shuffle(pool)
        cursor = 0
        usedKeys.clear()
      }
      const batch = []
      const need = count - picked.length
      while (batch.length < need + 2 && cursor < pool.length) {
        const c = pool[cursor++]
        const key = keyOf(c)
        if (usedKeys.has(key) || roundKeys.has(key)) continue
        roundKeys.add(key)
        batch.push(c)
      }
      const results = await Promise.all(
        batch.map(async (c) => ({ creative: c, image: await loadThumb(c), live: !!c.url })),
      )
      for (const r of results) {
        if (r.image && picked.length < count) picked.push(r)
      }
    }
    // Server währenddessen weg (Bilder laden nicht mehr): mit Platzhaltern auffüllen
    if (picked.length < count) {
      const spare = shuffle(placeholderList()).filter((c) => !usedKeys.has(keyOf(c)) && !roundKeys.has(keyOf(c)))
      for (const c of spare.slice(0, count - picked.length)) picked.push({ creative: c, image: placeholderImage(c), live: false })
    }
    if (picked.length < count) throw new Error('Nicht genug Creatives mit Vorschaubild gefunden')
    picked.forEach((p) => usedKeys.add(keyOf(p.creative)))
    return picked
  }

  return {
    draw,
    get size() {
      return pool.length
    },
    get offline() {
      return offline
    },
    // Ohne API-Verbindung nur Vorschaubilder
    get thumbsOnly() {
      return offline || !isLive()
    },
  }
}
