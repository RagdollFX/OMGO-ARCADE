// Gemeinsame Materialien und Paletten für Tiere, Cosmetics und Futter.
// Materialien werden je Variante nur einmal erzeugt und wiederverwendet (Desktop Pet und Pet Hub teilen sie).
import * as THREE from 'three'
import { ITEM_BY_ID } from '../shared/items.js'

const cache = new Map()

function cached(key, make) {
  let m = cache.get(key)
  if (!m) {
    m = make()
    m.userData.shared = true
    cache.set(key, m)
  }
  return m
}

/** Fertige Farbpalette aus Tierart + Skin. Fehlende Rollen fallen auf die Tierart zurück. */
export function resolvePalette(species, skinId) {
  const skin = skinId ? ITEM_BY_ID[skinId] : null
  const base = species.palette ?? {}
  const p = { ...base, ...(skin?.palette ?? {}) }
  p.dark = p.detail ?? '#2a1a22'
  p.eye = '#120d14'
  p.white = '#ffffff'
  p.blush = new THREE.Color(p.body).lerp(new THREE.Color('#ff5d8f'), 0.45).getStyle()
  p.mouth = new THREE.Color(p.detail ?? '#3a1d2a').lerp(new THREE.Color('#d94f6f'), 0.35).getStyle()
  p.fin = new THREE.Color(p.accent2 ?? p.body).lerp(new THREE.Color('#ffffff'), 0.25).getStyle()
  p.nose = new THREE.Color(p.accent2 ?? '#ff9ab0').getStyle()
  p.spots = p.spots ?? new THREE.Color(p.body).multiplyScalar(0.75).getStyle()
  return { palette: p, material: skin?.material ?? null, spots: !!skin?.palette?.spots, gradient: skin?.palette?.gradient ?? null }
}

/** Körpermaterial: leicht feuchter Glanz (Clearcoat) – Skins können Irisieren, Metall usw. setzen. */
export function bodyMaterial(skinMaterial = null, { wet = true } = {}) {
  const m = skinMaterial ?? {}
  const k = `body:${wet}:${JSON.stringify(m)}`
  return cached(k, () =>
    new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: m.roughness ?? (wet ? 0.58 : 0.82),
      metalness: m.metalness ?? 0,
      clearcoat: m.clearcoat ?? (wet ? 0.18 : 0),
      clearcoatRoughness: 0.35,
      sheen: 0,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#ffffff'),
      iridescence: m.iridescence ?? 0,
      iridescenceIOR: 1.4,
    }),
  )
}

export const eyeMaterial = () =>
  cached('eye', () => new THREE.MeshStandardMaterial({ color: '#201922', roughness: 0.68 }))

export const highlightMaterial = () => cached('eye-hl', () => new THREE.MeshBasicMaterial({ color: '#ffffff' }))

export const glowMaterial = (color = '#ffffff', intensity = 1.6) =>
  cached(`glow:${color}:${intensity}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), toneMapped: false }))

/** Material für Cosmetics und Futter (Vertex-Farben). */
export function propMaterial({ metal = false, emissive = false, pearl = false, transparent = false } = {}) {
  return cached(`prop:${metal}:${emissive}:${pearl}:${transparent}`, () => {
    const mat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: metal ? 0.25 : pearl ? 0.2 : 0.6,
      metalness: metal ? 0.85 : 0,
      clearcoat: pearl ? 1 : 0.15,
      iridescence: pearl ? 0.8 : 0,
      transparent,
      opacity: transparent ? 0.75 : 1,
    })
    if (emissive) {
      mat.emissive = new THREE.Color('#ffffff')
      mat.emissiveIntensity = 0.35
      // Emission übernimmt die Vertex-Farbe (dezentes Leuchten besonderer Cosmetics)
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;',
        )
      }
      mat.customProgramCacheKey = () => 'prop-emissive'
    }
    return mat
  })
}

export const shadowMaterial = () =>
  cached('blob-shadow', () => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31)
    grd.addColorStop(0, 'rgba(0,0,0,0.55)')
    grd.addColorStop(0.6, 'rgba(0,0,0,0.22)')
    grd.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 64, 64)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  })

/** Geometrie (nicht geteilter Materialien) eines Objekts freigeben. */
export function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose()
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
    for (const m of mats) if (!m.userData.shared) m.dispose()
  })
}
