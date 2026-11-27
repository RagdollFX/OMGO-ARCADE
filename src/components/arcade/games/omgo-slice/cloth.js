// OMGO SLICE: Werbebanner als Stoff, der an Ringen von einer Neon-Stange hängt.
//
// Simulation: Partikelgitter mit Verlet-Integration und Abstandsbedingungen (Position Based Dynamics):
//   - Struktur (Nachbarn waagrecht/senkrecht) hält den Stoff zusammen,
//   - Scherung (Diagonalen) verhindert, dass er sich wie ein Netz verzieht,
//   - Biegung (übernächster Nachbar, weich) macht weiche Falten statt Knicke.
// Die oberste Reihe hängt nur an einzelnen Ringen fest, dazwischen gibt der Stoff etwas nach. Der Saum
// unten ist schwerer, damit das Banner ruhig hängt. Wind wirkt entlang der Normalen (bläht den Stoff),
// Klinge, Explosionen und Safttropfen schubsen ihn an. Saft hinterlässt Flecken in einer Canvas-Textur, die
// im Shader in UV-Koordinaten über dem Bannerbild liegt – die Flecken bewegen sich also mit dem Stoff.
import * as THREE from 'three'
import { createStains } from './fx.js'

const STEP = 1 / 60
const ITERATIONS = 10
const GRAVITY = 9.8

/**
 * @param {THREE.Scene} scene
 * @param {{ texture: THREE.Texture, width?: number, height?: number, segX?: number, segY?: number, rings?: number, z?: number }} options
 */
export function createClothBanner(scene, { texture, width = 7.8, height = 2.6, segX = 48, segY = 16, rings = 9, z = -1.2 }) {
  const group = new THREE.Group()
  group.position.z = z
  scene.add(group)

  // ---------- Partikel ----------
  const geometry = new THREE.PlaneGeometry(width, height, segX, segY)
  const posAttr = geometry.attributes.position
  posAttr.setUsage(THREE.DynamicDrawUsage)
  const cols = segX + 1
  const rows = segY + 1
  const count = cols * rows
  const x = Float32Array.from(posAttr.array)
  const prev = x.slice()
  const rest = x.slice()
  const inv = new Float32Array(count).fill(1)
  for (let i = 0; i < cols; i++) inv[(rows - 1) * cols + i] = 0.35 // schwerer Saum
  const pins = []
  for (let r = 0; r < rings; r++) {
    const i = Math.round((r / (rings - 1)) * segX)
    inv[i] = 0
    pins.push(i)
  }

  // ---------- Bedingungen ----------
  const cons = []
  const add = (a, b, k) => {
    const dx = rest[b * 3] - rest[a * 3]
    const dy = rest[b * 3 + 1] - rest[a * 3 + 1]
    cons.push(a, b, Math.hypot(dx, dy), k)
  }
  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      const i = iy * cols + ix
      if (ix + 1 < cols) add(i, i + 1, 1)
      if (iy + 1 < rows) add(i, i + cols, 1)
      if (ix + 1 < cols && iy + 1 < rows) {
        add(i, i + cols + 1, 0.5)
        add(i + 1, i + cols, 0.5)
      }
      if (ix + 2 < cols) add(i, i + 2, 0.12)
      if (iy + 2 < rows) add(i, i + 2 * cols, 0.12)
    }
  }
  const C = new Float32Array(cons)
  const nCons = C.length / 4

  // ---------- Saftflecken (UV-Raum des Stoffs) ----------
  const stains = createStains(scene, { width, height, resolution: 1024, darken: 0.8, alpha: 0.42, mesh: false })

  // ---------- Darstellung ----------
  const material = new THREE.MeshPhysicalMaterial({
    map: texture,
    emissive: 0xffffff,
    emissiveMap: texture,
    emissiveIntensity: 0.1,
    roughness: 0.8,
    sheen: 1,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(0.3, 0.3, 0.35),
    side: THREE.DoubleSide,
    envMapIntensity: 0.6,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStains = { value: stains.texture }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uStains;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec4 clothStain = texture2D(uStains, vMapUv);
        diffuseColor.rgb = mix(diffuseColor.rgb, clothStain.rgb, clothStain.a);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - clothStain.a;',
      )
  }
  material.customProgramCacheKey = () => 'omgo-slice-cloth'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = false
  mesh.frustumCulled = false
  group.add(mesh)

  // Stange, Endkugeln, Ringe und Seile nach oben
  const top = height / 2
  const poleY = top + 0.13
  const neon = new THREE.MeshStandardMaterial({ color: 0x8a2cff, emissive: 0xb04dff, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.2 })
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc53a, roughness: 0.3, metalness: 0.8 })
  const rope = new THREE.MeshStandardMaterial({ color: 0xf2e6d0, roughness: 0.9 })
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, width + 0.5, 14)
  const capGeo = new THREE.SphereGeometry(0.11, 16, 10)
  const ringGeo = new THREE.TorusGeometry(0.09, 0.02, 8, 18)
  const ropeGeo = new THREE.CylinderGeometry(0.018, 0.018, 8, 6)
  const pole = new THREE.Mesh(poleGeo, neon)
  pole.rotation.z = Math.PI / 2
  pole.position.y = poleY
  pole.castShadow = true
  group.add(pole)
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(capGeo, neon)
    cap.position.set(side * (width / 2 + 0.25), poleY, 0)
    const r = new THREE.Mesh(ropeGeo, rope)
    r.position.set(side * (width / 2 + 0.12), poleY + 4, 0)
    r.castShadow = true
    group.add(cap, r)
  }
  const ringMeshes = pins.map((i) => {
    const ring = new THREE.Mesh(ringGeo, gold)
    ring.rotation.y = Math.PI / 2
    ring.position.set(rest[i * 3], poleY - 0.04, 0)
    ring.castShadow = true
    group.add(ring)
    return ring
  })

  // ---------- Simulation ----------
  let acc = 0
  let time = 0
  const normals = geometry.attributes.normal.array

  function step(dt) {
    time += dt
    const dt2 = dt * dt
    // Wind: Grundbrise nach hinten, Böen, Verwirbelung über die Fläche
    const gust = 0.5 + 0.5 * Math.sin(time * 0.55) * Math.sin(time * 1.37 + 1.3)
    const wx = Math.sin(time * 0.31) * 0.8
    const wz = -(1.2 + gust * 3.2)
    for (let i = 0; i < count; i++) {
      if (inv[i] === 0) continue
      const o = i * 3
      const px = x[o], py = x[o + 1], pz = x[o + 2]
      const turb = Math.sin(time * 2.1 + px * 1.3 + py * 2.2) * 0.9 + Math.sin(time * 3.7 - px * 2.4) * 0.4
      const nx = normals[o], ny = normals[o + 1], nz = normals[o + 2]
      const wn = nx * wx + nz * (wz + turb)
      let ax = nx * wn
      let ay = ny * wn - GRAVITY
      let az = nz * wn
      // Verlet mit Luftwiderstand
      const vx = (px - prev[o]) * 0.985
      const vy = (py - prev[o + 1]) * 0.985
      const vz = (pz - prev[o + 2]) * 0.985
      prev[o] = px
      prev[o + 1] = py
      prev[o + 2] = pz
      x[o] = px + vx + ax * dt2
      x[o + 1] = py + vy + ay * dt2
      x[o + 2] = pz + vz + az * dt2
    }
    for (let it = 0; it < ITERATIONS; it++) {
      for (let c = 0; c < nCons; c++) {
        const a = C[c * 4] * 3
        const b = C[c * 4 + 1] * 3
        const wa = inv[C[c * 4]]
        const wb = inv[C[c * 4 + 1]]
        const w = wa + wb
        if (w === 0) continue
        const dx = x[b] - x[a]
        const dy = x[b + 1] - x[a + 1]
        const dz = x[b + 2] - x[a + 2]
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (d < 1e-9) continue
        const k = ((d - C[c * 4 + 2]) / (d * w)) * C[c * 4 + 3]
        x[a] += dx * k * wa
        x[a + 1] += dy * k * wa
        x[a + 2] += dz * k * wa
        x[b] -= dx * k * wb
        x[b + 1] -= dy * k * wb
        x[b + 2] -= dz * k * wb
      }
    }
  }

  function update(dt) {
    acc = Math.min(acc + dt, STEP * 3)
    let stepped = false
    while (acc >= STEP) {
      step(STEP)
      acc -= STEP
      stepped = true
    }
    if (stepped) {
      posAttr.array.set(x)
      posAttr.needsUpdate = true
      geometry.computeVertexNormals()
    }
    stains.update(dt)
  }

  // ---------- Welt ↔ Stoff ----------
  const s = () => group.scale.x
  const surface = { px: 0, py: 0, pz: 0, scale: 1, width, height, segX, segY, pos: x }
  const localX = (wx) => (wx - group.position.x) / s()
  const localY = (wy) => (wy - group.position.y) / s()

  // Gitterpunkt unter einer Weltposition (Ruhelage), null außerhalb des Banners
  function cellAt(wx, wy) {
    const lx = localX(wx)
    const ly = localY(wy)
    const ix = Math.round(((lx + width / 2) / width) * segX)
    const iy = Math.round(((height / 2 - ly) / height) * segY)
    if (ix < 0 || ix > segX || iy < 0 || iy > segY) return -1
    return iy * cols + ix
  }

  /** Geschwindigkeitsstoß quer zum Stoff (lokal z) um eine Weltposition. */
  function poke(wx, wy, vz, radius = 0.6) {
    const lx = localX(wx)
    const ly = localY(wy)
    const r = radius / s()
    const r2 = r * r
    const dv = (vz / s()) * STEP
    for (let i = 0; i < count; i++) {
      if (inv[i] === 0) continue
      const dx = x[i * 3] - lx
      const dy = x[i * 3 + 1] - ly
      const d2 = dx * dx + dy * dy
      if (d2 > r2 * 4) continue
      prev[i * 3 + 2] -= dv * Math.exp(-d2 / r2)
    }
  }

  /** Druckwelle von einem Punkt vor dem Banner: stößt den Stoff nach hinten und zur Seite. */
  function blast(wx, wy, wz, strength = 10, radius = 4) {
    const lx = localX(wx)
    const ly = localY(wy)
    const lz = (wz - group.position.z) / s()
    const r2 = (radius / s()) ** 2
    for (let i = 0; i < count; i++) {
      if (inv[i] === 0) continue
      const o = i * 3
      const dx = x[o] - lx
      const dy = x[o + 1] - ly
      const dz = x[o + 2] - lz
      const d2 = dx * dx + dy * dy + dz * dz
      const d = Math.sqrt(d2) + 1e-4
      const f = (strength * Math.exp(-d2 / r2) * STEP) / d / s()
      prev[o] -= dx * f * 0.4
      prev[o + 1] -= dy * f * 0.4
      prev[o + 2] -= dz * f
    }
  }

  return {
    group,
    update,
    poke,
    blast,
    /**
     * Oberfläche für die Trefferprüfung der Tropfen (surfaceHit in fluid.js): Lage, Maßstab, Gitter und die
     * aktuellen Partikel (lokal). Dasselbe Objekt wird wiederverwendet.
     */
    surfaceInfo() {
      surface.px = group.position.x
      surface.py = group.position.y
      surface.pz = group.position.z
      surface.scale = s()
      return surface
    },
    segY,
    /** Kantenlänge einer Gitterzelle (Welt) – für das Rinnen haftender Tropfen */
    get cellSize() {
      return (height / segY) * s()
    },
    /**
     * Lage (Welt) und Normale an Gitterkoordinaten (u ∈ [0, segX], v ∈ [0, segY]), bilinear aus den
     * Stoffpartikeln – haftende Tropfen folgen so jeder Falte.
     */
    pointAt(u, v, outP, outN) {
      const ix = Math.min(segX - 1, Math.max(0, Math.floor(u)))
      const iy = Math.min(segY - 1, Math.max(0, Math.floor(v)))
      const fu = Math.min(1, Math.max(0, u - ix))
      const fv = Math.min(1, Math.max(0, v - iy))
      const i00 = (iy * cols + ix) * 3
      const i10 = i00 + 3
      const i01 = i00 + cols * 3
      const i11 = i01 + 3
      const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv
      const sc = s()
      outP.set(
        group.position.x + (x[i00] * w00 + x[i10] * w10 + x[i01] * w01 + x[i11] * w11) * sc,
        group.position.y + (x[i00 + 1] * w00 + x[i10 + 1] * w10 + x[i01 + 1] * w01 + x[i11 + 1] * w11) * sc,
        group.position.z + (x[i00 + 2] * w00 + x[i10 + 2] * w10 + x[i01 + 2] * w01 + x[i11 + 2] * w11) * sc,
      )
      const n = normals
      outN.set(
        n[i00] * w00 + n[i10] * w10 + n[i01] * w01 + n[i11] * w11,
        n[i00 + 1] * w00 + n[i10 + 1] * w10 + n[i01 + 1] * w01 + n[i11 + 1] * w11,
        n[i00 + 2] * w00 + n[i10 + 2] * w10 + n[i01 + 2] * w01 + n[i11 + 2] * w11,
      )
      // Tropfen sitzen auf der Vorderseite (zur Kamera)
      if (outN.z < 0) outN.negate()
      if (outN.lengthSq() < 1e-8) outN.set(0, 0, 1)
      outN.normalize()
      return outP
    },
    /** Welt-z der Stoffoberfläche an (x, y) oder null außerhalb. */
    surfaceZ(wx, wy) {
      const i = cellAt(wx, wy)
      return i < 0 ? null : group.position.z + x[i * 3 + 2] * s()
    },
    /** Saftfleck an Weltposition (x, y). */
    splat(wx, wy, vx, vy, size, color) {
      stains.splat(localX(wx), localY(wy), vx, vy, size / s(), color)
    },
    clearStains() {
      stains.clear()
    },
    /** Banner einpassen: obere Kante (Stange) bei topY, höchstens maxWidth breit. */
    layout(topY, maxWidth) {
      const scale = Math.min(1, maxWidth / (width + 0.6))
      group.scale.setScalar(scale)
      group.position.y = topY - (poleY + 0.1) * scale
    },
    dispose() {
      scene.remove(group)
      for (const g of [geometry, poleGeo, capGeo, ringGeo, ropeGeo]) g.dispose()
      for (const m of [material, neon, gold, rope]) m.dispose()
      stains.dispose()
      ringMeshes.length = 0
    },
  }
}
