// PBR-Materialien aus den Texturen in ./textures. Jedes Set hat vier Kanäle:
//   <set>-color   Albedo (sRGB)
//   <set>-orm     R = Ambient Occlusion, G = Roughness, B = Metalness (glTF-Packung)
//   <set>-normal  Normal-Map (OpenGL)
//   <set>-height  Höhenkarte, genutzt als Bump-Map (feine Details) und optional als Displacement
//
// three.js verwendet Normal- und Bump-Map normalerweise nicht gleichzeitig (#elif im Shader).
// withBump() patcht den Shader so, dass die Bump-Map zusätzlich auf die Normal-Map wirkt.
import * as THREE from 'three'

const URLS = import.meta.glob('./textures/*.jpg', { eager: true, query: '?url', import: 'default' })

function withBump(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      THREE.ShaderChunk.normal_fragment_maps.replace(
        '#elif defined( USE_BUMPMAP )',
        '#endif\n#ifdef USE_BUMPMAP',
      ),
    )
  }
  return material
}

export function createMaterials(renderer) {
  const manager = new THREE.LoadingManager()
  const ready = new Promise((resolve) => (manager.onLoad = resolve))
  const loader = new THREE.TextureLoader(manager)
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())

  const cache = {} // "name|repeat" → Textur (das Bild selbst kommt beim zweiten Mal aus dem HTTP-Cache)
  const owned = []

  function tex(name, color, repeat = [1, 1]) {
    const key = `${name}|${repeat.join('x')}`
    if (cache[key]) return cache[key]
    const texture = loader.load(URLS[`./textures/${name}.jpg`])
    texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = anisotropy
    texture.repeat.set(repeat[0], repeat[1])
    cache[key] = texture
    owned.push(texture)
    return texture
  }
  // Papier wird für die Karten-Motive auf Canvas gezeichnet, muss also mit "ready" geladen sein
  tex('paper-color', true)
  tex('paper-orm', false)
  tex('paper-normal', false)
  tex('paper-height', false)

  const materials = []

  /**
   * @param {string} set  table | wood | stone | iron | paper
   * @param {object} o
   */
  function pbr(set, o = {}) {
    const {
      repeat = [1, 1],
      color = 0xffffff,
      normalScale = 1,
      bumpScale = 1,
      displacement = 0,
      roughness = 1,
      metalness = 1,
      aoIntensity = 1,
      envMapIntensity = 1,
      physical = null, // z. B. { clearcoat: 0.2 } für lackiertes Holz
    } = o
    const orm = tex(`${set}-orm`, false, repeat)
    const height = tex(`${set}-height`, false, repeat)
    const params = {
      color,
      map: tex(`${set}-color`, true, repeat),
      normalMap: tex(`${set}-normal`, false, repeat),
      normalScale: new THREE.Vector2(normalScale, normalScale),
      roughnessMap: orm,
      metalnessMap: orm,
      aoMap: orm,
      aoMapIntensity: aoIntensity,
      bumpMap: height,
      bumpScale,
      roughness,
      metalness,
      envMapIntensity,
    }
    if (displacement) {
      params.displacementMap = height
      params.displacementScale = displacement
      params.displacementBias = -displacement // höchste Stelle liegt auf der Geometrie
    }
    const material = physical
      ? new THREE.MeshPhysicalMaterial({ ...params, ...physical })
      : new THREE.MeshStandardMaterial(params)
    materials.push(withBump(material))
    return material
  }

  // Rohbild eines Kanals (z. B. für Karten, die auf Papier gezeichnet werden). Erst nach ready.
  const image = (name) => cache[`${name}|1x1`]?.image ?? null
  const texture = (name, color = false) => tex(name, color)

  function dispose() {
    owned.forEach((t) => t.dispose())
    materials.forEach((m) => m.dispose())
  }

  return { ready, pbr, image, texture, withBump, anisotropy, dispose }
}

// Box-Geometrie, deren UVs zur Größe passen (Kachelgröße in Welteinheiten),
// damit Texturen auf unterschiedlich großen Quadern gleich groß erscheinen.
export function tiledBox(w, h, d, tile, segments = 1) {
  const geo = new THREE.BoxGeometry(w, h, d, segments, segments, segments)
  const uv = geo.attributes.uv
  const per = uv.count / 6
  // Reihenfolge der Seiten in BoxGeometry: +x, -x, +y, -y, +z, -z
  const dims = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ]
  for (let face = 0; face < 6; face++) {
    const [su, sv] = dims[face]
    for (let i = face * per; i < (face + 1) * per; i++) {
      uv.setXY(i, (uv.getX(i) * su) / tile, (uv.getY(i) * sv) / tile)
    }
  }
  return geo
}
