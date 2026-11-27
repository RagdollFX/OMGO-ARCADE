import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Blockige Spielfigur mit großem Würfelkopf. Ein geteiltes Mesh pro beweglichem Teil,
// Maße in Metern relativ zum jeweiligen Gelenk. Vorne = -Z.
// Teile auf dem "main"-Material werden mit der Spielerfarbe eingefärbt (Weiß = volle Farbe).
function piece(paint) {
  const parts = []
  function box(x, y, z, w, h, d, tint, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, d)
    if (rz) g.rotateZ(rz)
    g.translate(x, y, z)
    const rgb = new THREE.Color(tint)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(g)
  }
  paint(box)
  const geom = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return geom
}

// Eingefärbte Stoffe (Multiplikator auf die Spielerfarbe)
const cloth = 0xffffff,
  clothShade = 0xd9d9d9,
  pants = 0xbdbdbd,
  pantsShade = 0xa3a3a3,
  helmetTint = 0xa4a4a4,
  helmetShade = 0x8e8e8e
// Ausrüstung und Haut (ungefärbt)
const skin = 0xf8d89c,
  skinShade = 0xe6bf7f,
  blush = 0xf3a48e,
  ink = 0x1c1d20,
  shine = 0xffffff,
  strap = 0x3b4034,
  pouch = 0x4d5641,
  pouchDark = 0x3f4736,
  brass = 0xdcaa45,
  tip = 0x8d969d,
  buckle = 0xc4a35a,
  boot = 0x25292c,
  sole = 0x141618,
  glove = 0x30362f

export function characterParts() {
  const g = {
    // ---------- Oberkörper (Ursprung = Hüfte) ----------
    jacket: piece((b) => {
      b(0, 0.26, 0, 0.5, 0.46, 0.3, cloth)
      b(0, 0.49, 0, 0.38, 0.04, 0.26, clothShade)
      b(0, 0.04, 0, 0.51, 0.07, 0.31, clothShade)
      b(0, 0.27, -0.152, 0.025, 0.4, 0.01, clothShade)
      for (const s of [-1, 1]) b(s * 0.14, 0.33, -0.152, 0.13, 0.09, 0.01, clothShade)
    }),
    gear: piece((b) => {
      // Gürtel mit Schnalle und Taschen
      b(0, 0.06, 0, 0.53, 0.07, 0.32, strap)
      b(0, 0.06, -0.163, 0.08, 0.055, 0.015, buckle)
      b(-0.16, 0.06, -0.18, 0.11, 0.11, 0.05, pouch)
      b(-0.16, 0.1, -0.2, 0.11, 0.035, 0.012, pouchDark)
      b(0.17, 0.07, -0.178, 0.1, 0.13, 0.05, pouch)
      b(0.17, 0.12, -0.2, 0.1, 0.035, 0.012, pouchDark)
      b(0.25, 0.04, 0.06, 0.05, 0.12, 0.14, pouch)
      // Patronengurt quer über die Brust (vorne mit Patronen, hinten nur der Riemen)
      const steps = 11
      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1)
        const x = -0.2 + 0.4 * t
        const y = 0.47 - 0.36 * t
        b(x, y, -0.157, 0.065, 0.065, 0.012, strap)
        b(-x, y, 0.157, 0.065, 0.065, 0.012, strap)
        if (i > 0 && i < steps - 1) {
          b(x, y + 0.004, -0.172, 0.03, 0.058, 0.024, brass)
          b(x, y + 0.042, -0.172, 0.022, 0.024, 0.02, tip)
        }
      }
      // Rucksack / Funkgerät
      b(0, 0.27, 0.2, 0.34, 0.32, 0.1, pouch)
      b(0, 0.4, 0.256, 0.34, 0.08, 0.02, pouchDark)
      b(0.12, 0.47, 0.22, 0.02, 0.12, 0.02, ink)
      // Brusttasche
      b(0.12, 0.34, -0.168, 0.09, 0.1, 0.035, pouch)
    }),

    // ---------- Kopf (Ursprung = Hals) ----------
    head: piece((b) => {
      b(0, 0.0, 0, 0.18, 0.06, 0.18, skinShade)
      b(0, 0.29, 0, 0.56, 0.54, 0.52, skin)
      for (const s of [-1, 1]) {
        b(s * 0.285, 0.27, 0.01, 0.03, 0.1, 0.09, skinShade)
        // Augen mit Glanzpunkt, Augenbrauen (innen tiefer), Wangen
        b(s * 0.11, 0.26, -0.264, 0.065, 0.115, 0.012, ink)
        b(s * 0.11 - 0.014, 0.29, -0.271, 0.022, 0.03, 0.004, shine)
        b(s * 0.125, 0.375, -0.264, 0.15, 0.032, 0.012, ink, s * 0.2)
        b(s * 0.19, 0.185, -0.262, 0.08, 0.04, 0.008, blush)
      }
      // Lächeln
      for (const [x, y] of [[-0.08, 0.19], [-0.05, 0.172], [-0.017, 0.165], [0.017, 0.165], [0.05, 0.172], [0.08, 0.19]]) {
        b(x, y, -0.264, 0.036, 0.022, 0.012, ink)
      }
    }),
    helmetShell: piece((b) => {
      b(0, 0.45, 0, 0.65, 0.035, 0.63, helmetShade)
      b(0, 0.535, 0, 0.62, 0.16, 0.6, helmetTint)
      b(0, 0.645, 0, 0.52, 0.07, 0.5, helmetTint)
      b(0, 0.455, -0.315, 0.6, 0.03, 0.04, helmetShade)
    }),
    helmetKit: piece((b) => {
      b(0, 0.5, 0, 0.632, 0.045, 0.612, strap)
      b(0, 0.565, -0.302, 0.085, 0.075, 0.012, buckle)
      b(0, 0.565, -0.307, 0.04, 0.035, 0.006, ink)
      for (const s of [-1, 1]) {
        b(s * 0.29, 0.25, -0.02, 0.016, 0.3, 0.035, strap)
        b(s * 0.31, 0.47, 0, 0.02, 0.05, 0.05, buckle)
      }
    }),

    // ---------- Arme (Länge 0.31, werden vom Arm-IK gestreckt) ----------
    sleeve: piece((b) => {
      b(0, -0.055, 0, 0.165, 0.13, 0.17, clothShade)
      b(0, -0.19, 0, 0.15, 0.25, 0.15, cloth)
    }),
    forearm: piece((b) => {
      b(0, -0.14, 0, 0.14, 0.28, 0.14, cloth)
      b(0, -0.28, 0, 0.15, 0.05, 0.15, clothShade)
    }),

    // ---------- Beine (Hüfte → Knie 0.30, Knie → Sohle 0.30) ----------
    thigh: piece((b) => {
      b(0, -0.15, 0, 0.21, 0.31, 0.23, pants)
      for (const s of [-1, 1]) b(s * 0.11, -0.17, 0.01, 0.02, 0.1, 0.11, pantsShade)
    }),
    shin: piece((b) => {
      b(0, -0.08, 0, 0.2, 0.17, 0.22, pants)
    }),
    boot: piece((b) => {
      b(0, -0.155, 0, 0.215, 0.035, 0.235, strap)
      b(0, -0.215, -0.02, 0.215, 0.13, 0.27, boot)
      b(0, -0.285, -0.025, 0.225, 0.03, 0.285, sole)
      b(0, -0.19, -0.157, 0.08, 0.06, 0.01, 0x3d4246)
    }),
  }
  // Fäuste: Ursprung = Griffpunkt an der Waffe, ausgerichtet wie die Waffe
  for (const side of [-1, 1]) {
    g[side < 0 ? 'supportGlove' : 'gripGlove'] = piece((b) => {
      b(side * 0.012, -0.01, 0, 0.1, 0.1, 0.11, glove)
      b(side * 0.012, -0.01, -0.058, 0.09, 0.08, 0.012, 0x40473f)
    })
  }
  return g
}
