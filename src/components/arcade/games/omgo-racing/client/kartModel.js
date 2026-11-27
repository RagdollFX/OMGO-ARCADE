// Voxel-Kart mit Fahrerfigur – aus Quadern zusammengesetzt, PBR-Materialien, alle Cosmetics.
//
// Aufbau:  root (Position, Gierwinkel) → chassis (Federung, Neigung) → Karosserie (je Material eine
//          zusammengeführte Geometrie), Räder (vorn mit Lenkdrehpunkt), Lenkrad, Fahrer (Rumpf, Kopf/Helm,
//          Arme), Spoiler, Auspuff, Accessoires.
// Lokale Achsen: +z vorn, +y oben, -x rechts (passt zu yaw aus der Physik: vorwärts = (sin yaw, cos yaw)).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { paintTexture } from './textures.js'
import { noseGeometry, panelGeometry } from './bodyShell.js'
import { damp } from '../shared/math.js'

const WHEELS = [
  { x: 0.84, z: 0.95, r: 0.31, w: 0.3, front: true },
  { x: -0.84, z: 0.95, r: 0.31, w: 0.3, front: true },
  { x: 0.86, z: -0.9, r: 0.37, w: 0.4, front: false },
  { x: -0.86, z: -0.9, r: 0.37, w: 0.4, front: false },
]

// Teile werden nicht mit eigenen Materialien gebaut, sondern mit Material-Klassen + Farbe (Vertex Colors).
// Je Kart gibt es so nur wenige gemeinsame Materialien und je Baugruppe höchstens eine Geometrie pro Klasse
// → wenige Draw Calls auch mit acht Karts.
//   paint      Lack mit Muster/Dekor-Textur (Physical, Clearcoat)
//   solid      einfarbiger Lack (Physical, Werte der Lackierung)
//   matte      Kunststoff, Stoff, Gummi
//   metal      Chrom, Stahl, Felgen
//   gloss      Helm, Visier (Clearcoat)
//   glow       Lichter und Leuchtteile (unbeleuchtet, vom Bloom erfasst)
const D = (k, c) => ({ k, c })

function builder() {
  const byKey = new Map()
  const color = new THREE.Color()
  function add(desc, g) {
    if (!desc) return
    const geo = g.index ? g.toNonIndexed() : g
    if (geo !== g) g.dispose()
    const n = geo.attributes.position.count
    const arr = new Float32Array(n * 3)
    color.set(desc.c ?? '#ffffff')
    if (desc.k === 'glow') color.multiplyScalar(desc.i ?? 2.2)
    for (let i = 0; i < n; i++) {
      arr[i * 3] = color.r
      arr[i * 3 + 1] = color.g
      arr[i * 3 + 2] = color.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
    if (!byKey.has(desc.k)) byKey.set(desc.k, [])
    byKey.get(desc.k).push(geo)
  }
  return {
    add,
    box(desc, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
      const bevel = ['solid', 'gloss', 'metal'].includes(desc.k) && Math.max(w, h, d) >= 0.22
      const g = bevel ? panelGeometry(w, h, d) : new THREE.BoxGeometry(w, h, d)
      if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)))
      g.translate(x, y, z)
      add(desc, g)
    },
    cyl(desc, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg)
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)))
      g.translate(x, y, z)
      add(desc, g)
    },
    build(parent, mats, meshes) {
      for (const [key, geos] of byKey) {
        const geo = mergeGeometries(geos)
        for (const g of geos) g.dispose()
        const m = new THREE.Mesh(geo, mats[key])
        m.castShadow = key !== 'glow' && key !== 'glass'
        m.receiveShadow = true
        parent.add(m)
        meshes.push(m)
      }
      byKey.clear()
    },
  }
}

const col = (c) => new THREE.Color(c)

/**
 * Baut ein Kart. look = resolveLook(...) aus shared/cosmetics.js.
 * @returns { root, update(state, dt), effectPoints, setShadow(), playVictory(), dispose() }
 */
export function createKartModel(look, { quality = 1, ghost = false, name = null } = {}) {
  const body = look.body
  const o = look.outfit
  const h = look.helmet

  // ---------- Materialien (je Kart) ----------
  const mats = {
    paint: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: paintTexture(body, look.decal),
      metalness: body.metal,
      roughness: body.rough,
      clearcoat: body.clear ?? 0.6,
      clearcoatRoughness: 0.12,
      iridescence: body.iridescence ?? 0,
      iridescenceIOR: 1.6,
      emissive: body.emissive ? col(body.emissive) : new THREE.Color(0),
      emissiveIntensity: body.emissive ? 0.35 : 0,
      emissiveMap: body.emissive ? paintTexture(body, look.decal) : null,
    }),
    solid: new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: body.metal, roughness: body.rough, clearcoat: body.clear ?? 0.6, clearcoatRoughness: 0.12, iridescence: body.iridescence ?? 0 }),
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.92 }),
    gloss: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, metalness: h.style === 'crown' ? 0.85 : 0.15, clearcoat: 1, clearcoatRoughness: 0.06 }),
    glass: new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, opacity: 0.52, depthWrite: false, roughness: 0.12, metalness: 0.14, clearcoat: 1, side: THREE.DoubleSide, forceSinglePass: true }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  }
  if (o.legendary === 'emperor') mats.matte.metalness = 0.05

  // Teile → Material-Klasse + Farbe
  const paint = D('paint', '#ffffff')
  const paintSolid = D('solid', body.paint)
  const paint2 = D('solid', body.paint2)
  const piping = body.emissive ? D('glow', body.emissive) : paint2
  const trim = D('matte', '#24272e')
  const metal = D('metal', '#c9ced6')
  const darkMetal = D('metal', '#4a4f59')
  const headlight = D('glow', '#fff1c4')
  const taillight = D('glow', '#ff2a3a')
  const tire = D('matte', look.tires.color)
  const tireStripe = look.tires.stripe ? D(look.tires.glow ? 'glow' : 'matte', look.tires.stripe) : null
  const rim = look.rims.emissive ? D('glow', look.rims.emissive) : D(look.rims.metal > 0.6 ? 'metal' : 'matte', look.rims.color)
  const spoilerMat = look.spoiler.color ? D('metal', look.spoiler.color) : paintSolid
  const exhaustMat = D('metal', look.exhaust.color)
  const exhaustGlow = look.exhaust.emissive ? D('glow', look.exhaust.emissive) : null
  const suit = D(o.legendary === 'emperor' ? 'metal' : 'matte', o.suit)
  const suit2 = o.emissive ? D('glow', o.emissive) : D('matte', o.suit2)
  const skin = D('matte', o.skin)
  const helmetMat = D('gloss', h.color)
  const helmet2 = D('matte', h.color2)
  const visor = D('gloss', h.visor)
  const eye = D('matte', '#1a1a22')
  const glove = look.gloves.emissive ? D('glow', look.gloves.emissive) : D('matte', look.gloves.color)
  const maskMat = look.mask.style === 'led' ? D('glow', look.mask.color) : D(look.mask.style === 'robot' ? 'metal' : 'matte', look.mask.color)
  const acc = look.accessory.style === 'halo' ? D('glow', look.accessory.color) : D('matte', look.accessory.color)
  const accGlow = D('glow', '#ff7a1e')
  const meshes = []

  if (ghost) {
    for (const m of Object.values(mats)) {
      m.transparent = true
      m.opacity = 0.35
      m.depthWrite = false
    }
  }

  const root = new THREE.Group()
  root.name = name ?? 'kart'
  const chassis = new THREE.Group()
  root.add(chassis)

  // ---------- Karosserie ----------
  const b = builder()
  b.box(trim, 1.5, 0.12, 2.5, 0, 0.27, 0) // Bodenplatte
  const style = body.shell ?? 'gt'
  b.add(paint, noseGeometry(style, quality >= 0.7))
  b.box(trim, 1.7, 0.18, 0.24, 0, 0.3, 1.5) // Frontstoßstange
  b.box(trim, 0.4, 0.12, 0.2, 0, 0.42, 1.6) // Kinn
  for (const s of [1, -1]) {
    b.box(paintSolid, 0.34, 0.38, 1.25, s * 0.71, 0.48, -0.05)
    b.box(paint2, 0.32, 0.1, 1.27, s * 0.72, 0.6, -0.05)
    b.box(paintSolid, 0.28, 0.18, 0.40, s * 0.49, 0.56, 1.48)
    b.box(trim, 0.27, 0.12, 0.04, s * 0.49, 0.56, 1.69)
    for (const offset of [-0.06, 0.06]) b.box(headlight, 0.09, 0.065, 0.035, s * 0.49 + offset, 0.565, 1.72)
    b.box(paintSolid, 0.4, 0.24, 0.62, s * 0.49, 0.62, -1.06)
    b.box(trim, 0.41, 0.15, 0.05, s * 0.49, 0.61, -1.39)
    for (let i = 0; i < 4; i++) b.box(taillight, 0.058, 0.07, 0.035, s * (0.36 + i * 0.085), 0.62, -1.425)
    // Rocker, vented sidepod and raised wheel arch.
    b.box(trim, 0.18, 0.08, 1.35, s * 0.84, 0.30, -0.05)
    b.box(piping, 0.07, 0.045, 1.27, s * 0.90, 0.35, -0.05)
    b.box(paintSolid, 0.24, 0.12, 0.95, s * 0.70, 0.72, -0.04)
    b.box(trim, 0.035, 0.18, 0.42, s * 0.89, 0.48, -0.31)
    for (let i = 0; i < 4; i++) b.box(darkMetal, 0.045, 0.15, 0.035, s * 0.91, 0.49, -0.47 + i * 0.10, -0.25)
    for (let i = -2; i <= 2; i++) {
      const y = 0.82 - Math.abs(i) * 0.065
      b.box(paintSolid, 0.34, 0.085, 0.16, s * 0.86, y, -0.9 + i * 0.16)
    }
    b.box(trim, 0.055, 0.12, 0.16, s * 0.58, 0.85, 0.29)
    b.box(paintSolid, 0.16, 0.10, 0.17, s * 0.65, 0.91, 0.29)
    b.box(metal, 0.12, 0.065, 0.025, s * 0.65, 0.91, 0.20)
    b.box(trim, 0.16, 0.16, 0.5, s * 0.84, 0.36, 0.95) // Achsträger vorn
    b.box(trim, 0.16, 0.16, 0.5, s * 0.86, 0.4, -0.9)
  }
  b.box(trim, 0.62, 0.12, 0.56, 0, 0.42, -0.26) // Sitzfläche
  b.box(trim, 0.64, 0.58, 0.14, 0, 0.72, -0.58) // Lehne
  b.box(paint2, 0.66, 0.1, 0.16, 0, 1.02, -0.58)
  // Motor
  b.box(darkMetal, 0.82, 0.42, 0.52, 0, 0.58, -1.02)
  for (let i = 0; i < 4; i++) b.box(metal, 0.86, 0.04, 0.44, 0, 0.42 + i * 0.1, -1.02) // Kühlrippen
  b.box(metal, 0.3, 0.16, 0.3, 0, 0.86, -1.0) // Luftfilter
  b.box(trim, 1.75, 0.16, 0.2, 0, 0.36, -1.32) // Heckstoßstange
  b.box(paintSolid, 1.23, 0.14, 0.28, 0, 0.76, -1.24)
  b.box(piping, 0.98, 0.035, 0.035, 0, 0.78, -1.39)
  b.box(trim, 0.50, 0.17, 0.07, 0, 0.60, -1.36)
  for (let i = -2; i <= 2; i++) b.box(metal, 0.034, 0.12, 0.032, i * 0.085, 0.60, -1.405)
  for (let i = -3; i <= 3; i++) b.box(darkMetal, 0.045, 0.12, 0.27, i * 0.18, 0.28, -1.37)
  b.box(trim, 0.62, 0.14, 0.07, 0, 0.43, 1.65)
  for (let i = -3; i <= 3; i++) b.box(darkMetal, 0.035, 0.10, 0.035, i * 0.08, 0.43, 1.70)
  const glass = D('glass', '#83c7dc')
  const screenHeight = style === 'prototype' ? 0.19 : 0.31
  b.box(glass, 0.86, screenHeight, 0.024, 0, 0.94, 0.39, -0.48)
  for (const side of [-1, 1]) {
    b.box(trim, 0.037, screenHeight + 0.05, 0.052, side * 0.45, 0.94, 0.39, -0.48)
    b.box(side > 0 ? paintSolid : trim, 0.92, 0.035, 0.055, 0, 0.94 + side * screenHeight * 0.45, 0.39 - side * screenHeight * 0.23, -0.48)
  }
  if (style === 'rally') {
    for (const s of [-1, 1]) {
      b.box(trim, 0.075, 0.96, 0.075, s * 0.48, 1.36, -0.65)
      b.box(trim, 0.075, 0.91, 0.075, s * 0.48, 1.43, 0.22, -0.34)
    }
    b.box(paintSolid, 1.04, 0.08, 0.85, 0, 1.87, -0.30)
  } else if (style === 'prototype') {
    for (const s of [-1, 1]) b.box(paint2, 0.38, 0.065, 0.4, s * 0.71, 0.32, 1.42, 0.1)
  }
  b.box(trim, 0.08, 0.08, 0.5, 0, 0.72, 0.42, -0.55) // Lenksäule
  b.build(chassis, mats, meshes)

  // ---------- Lenkrad ----------
  const steering = new THREE.Group()
  steering.position.set(0, 0.88, 0.24)
  steering.rotation.x = -0.6
  const sw = builder()
  sw.box(trim, 0.42, 0.06, 0.06, 0, 0.17, 0)
  sw.box(trim, 0.42, 0.06, 0.06, 0, -0.17, 0)
  sw.box(trim, 0.06, 0.4, 0.06, 0.19, 0, 0)
  sw.box(trim, 0.06, 0.4, 0.06, -0.19, 0, 0)
  sw.box(paint2, 0.1, 0.1, 0.08, 0, 0, 0)
  sw.build(steering, mats, meshes)
  chassis.add(steering)

  // ---------- Räder ----------
  // Rad-Geometrie relativ zur Radmitte (ox = seitlicher Versatz innerhalb der Gruppe)
  function wheelInto(wb, wd, ox) {
    const chunky = look.tires.tread === 'chunky'
    const rr = wd.r * (chunky ? 1.06 : 1)
    wb.cyl(tire, rr, rr, wd.w, 16, ox, 0, 0, 0, 0, Math.PI / 2)
    if (look.tires.tread !== 'slick') {
      // Profilblöcke
      const n = chunky ? 12 : 16
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        wb.box(tire, wd.w * (chunky ? 1.05 : 0.9), 0.07, 0.1, ox, Math.cos(a) * rr, Math.sin(a) * rr, a)
      }
    }
    const side = Math.sign(wd.x)
    if (tireStripe) wb.cyl(tireStripe, rr * 0.86, rr * 0.86, 0.02, 12, ox + side * (wd.w / 2 + 0.005), 0, 0, 0, 0, Math.PI / 2)
    const rr2 = wd.r * 0.62
    wb.cyl(rim, rr2, rr2, wd.w + 0.02, 10, ox, 0, 0, 0, 0, Math.PI / 2)
    const st = look.rims.style
    if (st !== 'disc') wb.cyl(darkMetal, rr2 * 0.84, rr2 * 0.84, 0.02, 16, ox + side * (wd.w / 2 + 0.017), 0, 0, 0, 0, Math.PI / 2)
    const spokes = st === 'star' ? 5 : st === 'turbine' ? 8 : st === 'disc' ? 0 : 4
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2
      wb.box(st === 'turbine' ? darkMetal : rim, 0.04, rr2 * 1.8, 0.07, ox + side * (wd.w / 2 + 0.02), 0, 0, a, st === 'turbine' ? 0.5 : 0, 0)
    }
    wb.cyl(darkMetal, 0.06, 0.06, wd.w + 0.06, 6, ox, 0, 0, 0, 0, Math.PI / 2)
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4
      wb.box(metal, 0.025, 0.035, 0.035, ox + side * (wd.w / 2 + 0.043), 0.082 * Math.cos(a), 0.082 * Math.sin(a))
    }
  }
  // Vorderräder einzeln (Lenkung), Hinterräder als eine Achse (eine Geometrie, gemeinsame Drehung)
  const wheels = WHEELS.filter((wd) => wd.front).map((wd) => {
    const pivot = new THREE.Group()
    pivot.position.set(wd.x, wd.r, wd.z)
    const spin = new THREE.Group()
    pivot.add(spin)
    const wb = builder()
    wheelInto(wb, wd, 0)
    wb.build(spin, mats, meshes)
    chassis.add(pivot)
    return { ...wd, pivot, spin, angle: 0 }
  })
  {
    const rear = WHEELS.filter((wd) => !wd.front)
    const axle = new THREE.Group()
    axle.position.set(0, rear[0].r, rear[0].z)
    const wb = builder()
    for (const wd of rear) wheelInto(wb, wd, wd.x)
    wb.build(axle, mats, meshes)
    chassis.add(axle)
    wheels.push({ ...rear[0], front: false, pivot: axle, spin: axle, angle: 0 })
  }

  // ---------- Spoiler ----------
  const sp = builder()
  switch (look.spoiler.style) {
    case 'wing':
      sp.box(spoilerMat, 1.3, 0.06, 0.32, 0, 1.08, -1.28)
      for (const s of [1, -1]) sp.box(trim, 0.06, 0.3, 0.12, s * 0.4, 0.92, -1.24)
      break
    case 'duck':
      sp.box(spoilerMat, 1.1, 0.12, 0.24, 0, 0.86, -1.3, 0.35)
      break
    case 'gt':
      sp.box(spoilerMat, 1.6, 0.06, 0.4, 0, 1.25, -1.35, -0.1)
      for (const s of [1, -1]) {
        sp.box(trim, 0.06, 0.48, 0.12, s * 0.45, 1.0, -1.28)
        sp.box(spoilerMat, 0.04, 0.24, 0.46, s * 0.8, 1.22, -1.35)
      }
      break
    case 'twin':
      sp.box(spoilerMat, 1.4, 0.05, 0.3, 0, 1.05, -1.3)
      sp.box(spoilerMat, 1.4, 0.05, 0.28, 0, 1.25, -1.36)
      for (const s of [1, -1]) sp.box(trim, 0.05, 0.42, 0.3, s * 0.68, 1.08, -1.32)
      break
    case 'shark':
      sp.box(spoilerMat, 0.06, 0.5, 0.7, 0, 1.05, -1.0, 0.4)
      sp.box(spoilerMat, 1.2, 0.05, 0.28, 0, 1.0, -1.3)
      break
    case 'jet':
      sp.box(spoilerMat, 1.8, 0.06, 0.42, 0, 1.2, -1.32, -0.12)
      for (const s of [1, -1]) {
        sp.cyl(darkMetal, 0.1, 0.12, 0.42, 8, s * 0.86, 1.18, -1.32, Math.PI / 2)
        sp.cyl(D('glow', look.spoiler.emissive ?? '#ff7a1e'), 0.07, 0.07, 0.04, 8, s * 0.86, 1.18, -1.55, Math.PI / 2)
        sp.box(trim, 0.06, 0.4, 0.12, s * 0.42, 0.98, -1.26)
      }
      break
    default:
  }
  // Spoiler und Auspuff landen in derselben Geometrie wie das Heck (ein Builder)
  if (look.spoiler.style === 'wing') for (const s of [-1, 1]) {
    sp.box(paint2, 0.055, 0.17, 0.37, s * 0.65, 1.11, -1.28)
    sp.box(darkMetal, 0.12, 0.06, 0.23, s * 0.4, 0.79, -1.23)
  }

  // ---------- Auspuff ----------
  const ex = sp
  const exhaustTips = []
  const pipe = (x, y, z, rx = Math.PI / 2, len = 0.4, r = 0.07) => {
    ex.cyl(exhaustMat, r, r * 1.15, len, 8, x, y, z, rx)
    ex.cyl(darkMetal, r * 1.2, r * 1.2, 0.045, 8, x, y + (rx === 0 ? len * 0.28 : 0), z - (rx === 0 ? 0 : len * 0.28), rx)
    ex.cyl(trim, r * 0.79, r * 0.79, 0.018, 8, x, y + (rx === 0 ? len / 2 : 0), z - (rx === 0 ? 0 : len / 2), rx)
    if (exhaustGlow) ex.cyl(exhaustGlow, r * 0.7, r * 0.7, 0.02, 8, x, y + (rx === 0 ? len / 2 : 0), z - (rx === 0 ? 0 : len / 2), rx)
    exhaustTips.push(new THREE.Vector3(x, y + (rx === 0 ? len / 2 : 0), z - (rx === 0 ? 0 : len / 2)))
  }
  switch (look.exhaust.style) {
    case 'quad':
      for (const x of [-0.32, -0.16, 0.16, 0.32]) pipe(x, 0.5, -1.42, Math.PI / 2, 0.35, 0.055)
      break
    case 'stacks':
      for (const x of [-0.24, 0.24]) pipe(x, 1.05, -1.12, 0, 0.6, 0.07)
      break
    case 'side':
      for (const s of [1, -1]) pipe(s * 0.92, 0.42, -0.4, Math.PI / 2, 1.2, 0.07)
      break
    case 'rocket':
      pipe(0, 0.62, -1.45, Math.PI / 2, 0.5, 0.16)
      break
    case 'dragon':
      ex.box(exhaustMat, 0.5, 0.36, 0.36, 0, 0.62, -1.45)
      ex.box(exhaustGlow ?? exhaustMat, 0.34, 0.1, 0.06, 0, 0.58, -1.64)
      for (const s of [1, -1]) ex.box(exhaustMat, 0.08, 0.2, 0.08, s * 0.2, 0.86, -1.5, 0.4)
      exhaustTips.push(new THREE.Vector3(0, 0.6, -1.68))
      break
    default:
      for (const x of [-0.22, 0.22]) pipe(x, 0.52, -1.42)
  }
  ex.build(chassis, mats, meshes)

  // ---------- Fahrer ----------
  const driver = new THREE.Group()
  driver.position.set(0, 0.45, -0.3)
  chassis.add(driver)
  const torso = new THREE.Group()
  torso.position.set(0, 0.1, 0)
  driver.add(torso)
  const db = builder()
  for (const s of [1, -1]) db.box(suit, 0.2, 0.2, 0.68, s * 0.14, 0.08, 0.38) // Beine
  for (const s of [1, -1]) db.box(trim, 0.22, 0.24, 0.14, s * 0.14, 0.12, 0.74) // Schuhe
  db.build(driver, mats, meshes)
  const tb = builder()
  tb.box(suit, 0.52, 0.58, 0.34, 0, 0.36, -0.04)
  tb.box(suit2, 0.54, 0.1, 0.36, 0, 0.3, -0.04)
  tb.box(suit2, 0.12, 0.5, 0.36, 0, 0.38, -0.03)
  for (const s of [-1, 1]) {
    tb.box(trim, 0.07, 0.46, 0.045, s * 0.16, 0.40, 0.15, 0, 0, -s * 0.16)
    tb.box(suit2, 0.16, 0.065, 0.32, s * 0.20, 0.62, -0.04)
  }
  tb.box(metal, 0.15, 0.09, 0.05, 0, 0.24, 0.17)
  if (o.legendary === 'emperor') {
    tb.box(suit2, 0.7, 0.16, 0.4, 0, 0.66, -0.04) // Schulterkragen
    tb.box(helmet2, 0.14, 0.14, 0.04, 0, 0.5, 0.15)
  }
  if (o.legendary === 'phantom') for (const s of [1, -1]) tb.box(suit2, 0.04, 0.56, 0.36, s * 0.2, 0.36, -0.03)
  tb.build(torso, mats, meshes)

  // Kopf
  const head = new THREE.Group()
  head.position.set(0, 0.92, -0.02)
  torso.add(head)
  const hb = builder()
  hb.box(skin, 0.42, 0.4, 0.4, 0, 0, 0)
  const visorStyle = h.style === 'open' || h.style === 'cat' || h.style === 'horns'
  if (visorStyle || look.mask.style !== 'none') {
    // Gesicht: grimmige Augen
    for (const s of [1, -1]) {
      hb.box(eye, 0.1, 0.06, 0.02, s * 0.1, 0.04, 0.21)
      hb.box(eye, 0.12, 0.03, 0.02, s * 0.1, 0.1, 0.21, 0, 0, s * 0.25)
    }
  }
  switch (h.style) {
    case 'open':
      hb.box(helmetMat, 0.5, 0.22, 0.5, 0, 0.16, -0.02)
      hb.box(helmet2, 0.52, 0.06, 0.52, 0, 0.06, -0.02)
      break
    case 'cat':
      hb.box(helmetMat, 0.48, 0.2, 0.48, 0, 0.17, -0.02)
      for (const s of [1, -1]) hb.box(helmetMat, 0.12, 0.16, 0.08, s * 0.16, 0.34, 0, 0, 0, s * 0.3)
      for (const s of [1, -1]) hb.box(helmet2, 0.06, 0.08, 0.02, s * 0.16, 0.33, 0.05, 0, 0, s * 0.3)
      break
    case 'horns':
      hb.box(helmetMat, 0.5, 0.24, 0.5, 0, 0.16, -0.02)
      for (const s of [1, -1]) {
        hb.box(helmet2, 0.1, 0.1, 0.1, s * 0.3, 0.22, 0)
        hb.box(helmet2, 0.08, 0.18, 0.08, s * 0.36, 0.34, 0, 0, 0, -s * 0.3)
      }
      break
    case 'crown':
      hb.box(helmetMat, 0.5, 0.48, 0.5, 0, 0.02, -0.02)
      hb.box(visor, 0.4, 0.16, 0.04, 0, 0.02, 0.24)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2
        hb.box(helmetMat, 0.08, 0.16, 0.08, Math.sin(a) * 0.18, 0.32, Math.cos(a) * 0.18)
      }
      hb.box(h.emissive ? D('glow', h.color2) : helmet2, 0.06, 0.06, 0.06, 0, 0.3, 0.2)
      break
    default:
      hb.box(helmetMat, 0.5, 0.48, 0.5, 0, 0.02, -0.02)
      hb.box(helmet2, 0.12, 0.5, 0.52, 0, 0.04, -0.02)
      hb.box(visor, 0.42, 0.16, 0.04, 0, 0.02, 0.24)
  }
  if (!visorStyle && look.mask.style === 'none') {
    hb.box(helmetMat, 0.44, 0.055, 0.095, 0, 0.127, 0.23)
    hb.box(D('gloss', '#61808e'), 0.32, 0.023, 0.018, -0.022, 0.075, 0.269)
    for (const x of [-0.08, 0, 0.08]) hb.box(eye, 0.042, 0.045, 0.018, x, -0.124, 0.239)
  }
  switch (look.mask.style) {
    case 'bandana':
      hb.box(maskMat, 0.44, 0.16, 0.06, 0, -0.1, 0.2)
      hb.box(maskMat, 0.1, 0.1, 0.18, 0, -0.08, -0.26)
      break
    case 'goggles':
      for (const s of [1, -1]) hb.box(maskMat, 0.16, 0.12, 0.06, s * 0.1, 0.06, 0.24)
      for (const s of [1, -1]) hb.box(visor, 0.12, 0.08, 0.025, s * 0.1, 0.06, 0.278)
      hb.box(maskMat, 0.52, 0.04, 0.5, 0, 0.06, -0.02)
      break
    case 'ninja':
      hb.box(maskMat, 0.46, 0.2, 0.46, 0, -0.1, 0)
      break
    case 'robot':
      hb.box(maskMat, 0.44, 0.14, 0.06, 0, 0.04, 0.24)
      hb.box(eye, 0.36, 0.04, 0.02, 0, 0.04, 0.28)
      break
    case 'led':
      hb.box(eye, 0.4, 0.2, 0.04, 0, -0.08, 0.22)
      for (let i = 0; i < 5; i++) hb.box(maskMat, 0.05, 0.04, 0.02, -0.12 + i * 0.06, -0.12 + Math.abs(i - 2) * 0.025, 0.25)
      break
    default:
  }
  for (const s of [-1, 1]) {
    hb.box(helmetMat, 0.065, 0.16, 0.20, s * 0.245, 0.01, -0.015)
    hb.box(metal, 0.035, 0.07, 0.07, s * 0.286, 0.035, 0.035)
  }
  hb.box(helmetMat, 0.38, 0.07, 0.09, 0, 0.135, -0.275)
  for (const x of [-0.09, 0, 0.09]) hb.box(trim, 0.05, 0.04, 0.035, x, 0.07, -0.277)
  hb.build(head, mats, meshes)

  // Arme mit Schultergelenk
  const arms = [1, -1].map((s) => {
    const shoulder = new THREE.Group()
    shoulder.position.set(s * 0.32, 0.56, -0.02)
    torso.add(shoulder)
    const ab = builder()
    ab.box(suit, 0.16, 0.16, 0.42, 0, 0, 0.2)
    ab.box(glove, 0.18, 0.18, 0.16, 0, 0, 0.46)
    ab.box(suit2, 0.17, 0.17, 0.055, 0, 0, 0.31)
    for (const x of [-0.05, 0, 0.05]) ab.box(trim, 0.033, 0.023, 0.08, x, 0.092, 0.49)
    ab.build(shoulder, mats, meshes)
    shoulder.rotation.x = 0.55
    shoulder.rotation.y = -s * 0.22
    return { shoulder, s }
  })

  // Accessoires
  const accGroup = new THREE.Group()
  torso.add(accGroup)
  let cape = null
  const ac = builder()
  const accStyle = o.legendary === 'emperor' && look.accessory.style === 'none' ? 'cape' : look.accessory.style
  switch (accStyle) {
    case 'scarf':
      ac.box(acc, 0.48, 0.1, 0.38, 0, 0.68, -0.04)
      ac.box(acc, 0.13, 0.27, 0.07, -0.14, 0.53, -0.245, 0.16, 0, -0.19)
      break
    case 'antenna':
      ac.cyl(metal, 0.065, 0.085, 0.10, 8, 0.22, 0.39, -0.30)
      ac.box(darkMetal, 0.03, 0.9, 0.03, 0.22, 0.8, -0.3)
      ac.box(acc, 0.1, 0.1, 0.1, 0.22, 1.27, -0.3)
      break
    case 'jetpack':
      for (const s of [1, -1]) {
        ac.cyl(acc, 0.1, 0.1, 0.5, 8, s * 0.13, 0.38, -0.3)
        for (const y of [0.23, 0.50]) ac.cyl(darkMetal, 0.112, 0.112, 0.055, 8, s * 0.13, y, -0.3)
        ac.cyl(accGlow, 0.07, 0.07, 0.04, 8, s * 0.13, 0.12, -0.3)
      }
      break
    case 'halo':
      ac.add(acc, new THREE.TorusGeometry(0.22, 0.026, 4, 12).rotateX(Math.PI / 2).translate(0, 1.38, -0.02))
      break
    case 'wings':
      for (const s of [1, -1]) {
        ac.box(acc, 0.5, 0.36, 0.05, s * 0.36, 0.56, -0.26, 0.2, s * 0.4, s * 0.3)
        ac.box(acc, 0.36, 0.22, 0.05, s * 0.62, 0.72, -0.34, 0.2, s * 0.5, s * 0.5)
        for (let i = 0; i < 4; i++) ac.box(acc, 0.10, 0.21 + 0.035 * i, 0.045, s * (0.31 + 0.10 * i), 0.39 + 0.06 * i, -0.33, 0.12, 0, -s * 0.38)
      }
      break
    default:
  }
  ac.build(accGroup, mats, meshes)
  if (accStyle === 'cape') {
    cape = new THREE.Group()
    cape.position.set(0, 0.66, -0.2)
    const cb = builder()
    const capeMat = o.legendary === 'emperor' ? suit2 : acc
    for (let i = 0; i < 4; i++) cb.box(capeMat, 0.5 - i * 0.02, 0.18, 0.04, 0, -i * 0.17, -i * 0.05)
    cb.build(cape, mats, meshes)
    torso.add(cape)
  }

  // Namensschild-Platz (für HUD/Sprites) und Effektpunkte
  const effectPoints = {
    rearL: new THREE.Vector3(0.86, 0.02, -0.95),
    rearR: new THREE.Vector3(-0.86, 0.02, -0.95),
    frontL: new THREE.Vector3(0.84, 0.02, 0.95),
    frontR: new THREE.Vector3(-0.84, 0.02, 0.95),
    exhaust: exhaustTips,
    center: new THREE.Vector3(0, 0.6, 0),
  }

  const castsShadow = m => !ghost && m.material !== mats.glow && m.material !== mats.glass && (quality >= 0.6 || m.parent === chassis)
  for (const m of meshes) m.castShadow = castsShadow(m)

  // ---------- Animation ----------
  let bob = 0
  let bobV = 0
  let headTurn = 0
  let victoryT = -1
  let victoryAnim = 'wave'
  let t = 0

  /**
   * @param s  Zustand: v, steer, drift, tilt, grounded, airT, spinT, landFx, boostT, hopT, slip
   */
  function update(s, dt) {
    t += dt
    // Räder drehen und lenken
    for (const w of wheels) {
      w.angle += ((s.v ?? 0) * dt) / w.r
      w.spin.rotation.x = w.angle
      // beim Rutschen zeigen die Vorderräder in die Fahrtrichtung (Gegenlenken), sonst normal einschlagen
      const slip = s.slip ?? 0
      const wheelYaw = Math.abs(slip) > 0.02 ? Math.max(-0.6, Math.min(0.6, slip * 0.85)) - (s.steer ?? 0) * 0.1 : -(s.steer ?? 0) * 0.45
      if (w.front) w.pivot.rotation.y = damp(w.pivot.rotation.y, wheelYaw, 18, dt)
    }
    steering.rotation.z = damp(steering.rotation.z, (s.steer ?? 0) * 1.4, 16, dt)
    // Federung: Landung drückt ein, Feder schwingt nach
    if (s.landFx > 0) bobV -= s.landFx * 3.2
    bobV += (-bob * 140 - bobV * 9) * dt
    bob += bobV * dt
    const hop = s.grounded ? 0 : Math.min(0.12, (s.airT ?? 0) * 0.4)
    chassis.position.y = bob * 0.12 + Math.sin(t * 38) * 0.004 * Math.min(1, Math.abs(s.v ?? 0) / 10)
    // Wanken und Nicken kommen aus dem Fahrzeug-Rig (Federbeine des RaycastVehicle, s. shared/carRig.js);
    // in der Luft und für Landungen ergänzt die Optik etwas Federschwingen
    const roll = (s.roll ?? 0) * 1.6
    chassis.rotation.z = damp(chassis.rotation.z, roll, 14, dt)
    const pitch = (s.pitch ?? 0) * 1.6 + (s.boostT > 0 ? -0.03 : 0) + (s.grounded ? 0 : -0.06 + hop) + bob * 0.2
    chassis.rotation.x = damp(chassis.rotation.x, pitch, 8, dt)
    // Fahrer: lehnt sich in die Kurve, Kopf schaut mit, Arme folgen dem Lenkrad
    headTurn = damp(headTurn, -(s.steer ?? 0) * 0.35 + (s.slip ?? 0) * 0.5, 8, dt) // im Slide in Fahrtrichtung schauen
    head.rotation.y = headTurn
    torso.rotation.z = damp(torso.rotation.z, -(s.tilt ?? 0) * 0.8, 8, dt)
    for (const a of arms) {
      a.shoulder.rotation.x = 0.55 + (s.steer ?? 0) * a.s * 0.18
      a.shoulder.rotation.z = 0
    }
    // Treffer: Fahrer wackelt, Hände hoch
    if (s.spinT > 0) {
      head.rotation.z = Math.sin(t * 30) * 0.3
      for (const a of arms) a.shoulder.rotation.x = -1.2
    } else head.rotation.z = damp(head.rotation.z, 0, 10, dt)
    // Sprung: Arme nach oben (Trick)
    if (s.trick) {
      for (const a of arms) a.shoulder.rotation.x = -2.2
      chassis.rotation.z += dt * 0 // Drehung über root (s. game.js)
    }
    if (cape) cape.rotation.x = -0.3 - Math.min(1.1, Math.abs(s.v ?? 0) / 25) + Math.sin(t * 14) * 0.08
    // Siegerpose
    if (victoryT >= 0) {
      victoryT += dt
      const v = victoryT
      switch (victoryAnim) {
        case 'jump':
          driver.position.y = 0.45 + Math.abs(Math.sin(v * 5)) * 0.3
          for (const a of arms) a.shoulder.rotation.x = -2.6
          break
        case 'spin':
          torso.rotation.y = v * 8
          break
        case 'flex':
          for (const a of arms) {
            a.shoulder.rotation.x = -1.5
            a.shoulder.rotation.z = a.s * (1.2 + Math.sin(v * 6) * 0.2)
          }
          break
        case 'backflip':
          chassis.rotation.x = -Math.min(Math.PI * 2, v * 7)
          chassis.position.y = Math.sin(Math.min(Math.PI, (v * 7) / 2)) * 1.4
          break
        case 'fireworks':
        case 'wave':
        default:
          arms[0].shoulder.rotation.x = -2.6 + Math.sin(v * 9) * 0.4
      }
    }
  }

  function playVictory(anim) {
    victoryAnim = anim
    victoryT = 0
  }

  function dispose() {
    root.traverse((obj) => obj.geometry?.dispose())
    for (const m of Object.values(mats)) m.dispose()
    root.removeFromParent()
  }

  /** Schattenwurf an/aus (entfernte Karts werfen keinen Schatten → weniger Draw Calls) */
  let shadowOn = true
  function setShadow(on) {
    if (on === shadowOn) return
    shadowOn = on
    for (const m of meshes) m.castShadow = on && castsShadow(m)
  }

  return { root, chassis, driver, head, wheels, update, playVictory, setShadow, effectPoints, dispose, look }
}
