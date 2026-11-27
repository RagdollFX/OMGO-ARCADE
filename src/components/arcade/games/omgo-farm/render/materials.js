// Geteilte Materialien für alle Voxel-Meshes (wenige Materialien = wenige Shader-Programme).
//
//   solid   PBR (MeshStandardMaterial) mit Vertex-Farben; Voxel mit aSway > 0 schwingen im Wind
//   culled  wie solid, aber Schatten beidseitig – für Meshes ohne Rückseiten (mesher cull)
//   glow    Fensterglas: tagsüber spiegelndes Glas, nachts warmes Leuchten (uNight)
//   flame   Flammen/Lampen: unbeleuchtet, nachts heller (Bloom)
//
// PBR-Details (prozedural, ohne Texturen – alles aus dem Voxel-Gitter aVox):
//   • Normal-Detail: jede Voxelkante ist leicht abgerundet (Fase) und jedes Voxel minimal verkippt.
//     Dadurch glitzern Flächen im Streiflicht wie handgemachte Voxel-Kunst. Bei kleinem Zoom wird das
//     Detail weich ausgeblendet (fwidth), damit nichts flimmert.
//   • Rauheit/Metall: je Palettenfarbe (aSurf: METAL/GLOSS-Flags), pro Voxel leicht variiert.
//   • Nässe: bei Regen werden nach oben zeigende Flächen dunkler und glatter – sie spiegeln den Himmel
//     (Umgebungs-Map aus render/environment.js).
// Gemeinsame Uniforms (Zeit, Wind, Nacht, Nässe, Detail) werden einmal pro Frame gesetzt.
import * as THREE from 'three'

/** GLSL: Detail-Normalen + Rauheit aus dem Voxel-Gitter (auch vom Boden genutzt) */
export const DETAIL_GLSL = /* glsl */ `
float farmHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
// Störung der (View-Space-)Normalen über einen Kotangentenrahmen aus Bildschirmableitungen
vec3 farmPerturb(vec3 N, vec3 viewPos, vec2 g, vec2 slope) {
  vec3 q0 = dFdx(viewPos);
  vec3 q1 = dFdy(viewPos);
  vec2 st0 = dFdx(g);
  vec2 st1 = dFdy(g);
  vec3 q1perp = cross(q1, N);
  vec3 q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  return normalize(N + (T * slope.x + B * slope.y) * sc);
}
// Fase an den Voxelkanten (-1…1 je Achse, 0 in der Mitte)
vec2 farmBevel(vec2 g, float width) {
  vec2 f = fract(g) - 0.5;
  return sign(f) * smoothstep(0.5 - width, 0.5, abs(f));
}
// Wie stark Details sichtbar sind: 1 bei großen Voxeln, 0 wenn ein Voxel kleiner als ~2 Pixel ist
float farmDetailFade(vec2 g) {
  vec2 fw = fwidth(g);
  return 1.0 - smoothstep(0.2, 0.55, max(fw.x, fw.y));
}
`

export function createMaterials() {
  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uNight: { value: 0 },
    uWet: { value: 0 },
    uPuddle: { value: 0 },
    uSkyRefl: { value: new THREE.Color('#9fc6e8') },
    uDetail: { value: 1 },
    uGlowColor: { value: new THREE.Color('#ffc477') },
  }

  function addWind(mat) {
    const prev = mat.onBeforeCompile
    mat.onBeforeCompile = (shader, r) => {
      prev?.(shader, r)
      shader.uniforms.uTime = uniforms.uTime
      shader.uniforms.uWind = uniforms.uWind
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aSway;\nuniform float uTime;\nuniform float uWind;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            vec3 wpBase = modelMatrix[3].xyz;
            #ifdef USE_INSTANCING
              wpBase += instanceMatrix[3].xyz;
            #endif
            float ph = wpBase.x * 0.71 + wpBase.z * 0.93;
            float sw = aSway * aSway;
            float gust = 0.55 + 0.45 * sin(uTime * 0.31 + wpBase.x * 0.07 - wpBase.z * 0.05);
            transformed.x += sw * uWind * gust * (sin(uTime * 1.6 + ph) * 0.045 + sin(uTime * 3.3 + ph * 1.9) * 0.012);
            transformed.z += sw * uWind * gust * (cos(uTime * 1.25 + ph * 1.2) * 0.035);
          }`,
        )
    }
  }

  /** PBR-Details (siehe Kopfkommentar) */
  function addDetail(mat) {
    const prev = mat.onBeforeCompile
    mat.onBeforeCompile = (shader, r) => {
      prev?.(shader, r)
      shader.uniforms.uWet = uniforms.uWet
      shader.uniforms.uDetail = uniforms.uDetail
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec3 aVox;
          attribute vec2 aSurf;
          varying vec3 vVox;
          varying vec3 vVoxN;
          varying vec2 vSurf;
          varying float vUp;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vVox = aVox;
          vVoxN = normal;
          vSurf = aSurf;
          {
            vec3 wN = objectNormal;
            #ifdef USE_INSTANCING
              wN = mat3(instanceMatrix) * wN;
            #endif
            vUp = normalize(mat3(modelMatrix) * wN).y;
          }`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWet;
          uniform float uDetail;
          varying vec3 vVox;
          varying vec3 vVoxN;
          varying vec2 vSurf;
          varying float vUp;
          ${DETAIL_GLSL}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 vAxis = abs(vVoxN);
          vec2 vGrid = vAxis.x > 0.5 ? vVox.zy : (vAxis.y > 0.5 ? vVox.xz : vVox.xy);
          vec3 vCell = floor(vVox - vVoxN * 0.5);
          float vH1 = farmHash(vCell);
          float vH2 = farmHash(vCell + 17.31);
          float vWet = uWet * smoothstep(0.55, 0.95, vUp) * (1.0 - vSurf.y);
          diffuseColor.rgb *= 1.0 - vWet * 0.3;
          diffuseColor.rgb *= 0.96 + vH1 * 0.08;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = clamp(vSurf.x + (vH2 - 0.5) * 0.14, 0.04, 1.0);
          roughnessFactor = mix(roughnessFactor, 0.16, vWet * 0.85);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          metalnessFactor = vSurf.y;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            float det = farmDetailFade(vGrid) * uDetail * (1.0 - vWet * 0.6);
            if (det > 0.002) {
              vec2 slope = farmBevel(vGrid, 0.16) * 0.85 + (vec2(vH1, vH2) - 0.5) * 0.2;
              normal = farmPerturb(normal, -vViewPosition, vGrid, slope * det);
            }
          }`,
        )
    }
  }

  const solid = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0,
  })
  addWind(solid)
  addDetail(solid)
  solid.customProgramCacheKey = () => 'farm-solid-pbr'

  const culled = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0,
    shadowSide: THREE.FrontSide,
  })
  addWind(culled)
  addDetail(culled)
  culled.customProgramCacheKey = () => 'farm-culled-pbr'

  const glow = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.12,
    metalness: 0,
    emissive: new THREE.Color('#000000'),
  })
  glow.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uniforms.uNight
    shader.uniforms.uGlowColor = uniforms.uGlowColor
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uNight;\nuniform vec3 uGlowColor;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        diffuseColor.rgb *= (1.0 - uNight * 0.7);
        totalEmissiveRadiance += uGlowColor * uNight * (0.9 + 0.6 * vColor.g);`,
      )
  }
  glow.customProgramCacheKey = () => 'farm-glow-pbr'

  const flame = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  flame.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uniforms.uNight
    shader.uniforms.uTime = uniforms.uTime
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uNight;\nuniform float uTime;',
      )
      .replace(
        '#include <opaque_fragment>',
        'outgoingLight *= (0.85 + uNight * (1.6 + 0.25 * sin(uTime * 9.0)));\n#include <opaque_fragment>',
      )
  }
  flame.customProgramCacheKey = () => 'farm-flame'

  // Wolken: weich, hell, leicht durchscheinend
  const cloud = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    emissive: new THREE.Color('#8c8ca6'),
    depthWrite: false,
  })

  const ghostOk = new THREE.MeshBasicMaterial({
    color: '#9dffb0',
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  })
  const ghostBad = new THREE.MeshBasicMaterial({
    color: '#ff8a8a',
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  })

  const all = [solid, culled, glow, flame, cloud, ghostOk, ghostBad]
  for (const m of all) m.userData.shared = true

  /** Material für eine Geometriegruppe (solid/glow/flame) */
  function forGroup(group, cull = false) {
    if (group === 'glow') return glow
    if (group === 'flame') return flame
    return cull ? culled : solid
  }

  return {
    uniforms,
    solid,
    culled,
    glow,
    flame,
    cloud,
    ghostOk,
    ghostBad,
    forGroup,
    dispose: () => all.forEach((m) => m.dispose()),
  }
}

/** Meshes eines Assets (alle Teile) als Gruppe – für Einzelobjekte, Vorschau und Icons */
export function assetGroup(asset, materials, { cull = false, ghost = null, shadows = true } = {}) {
  const root = new THREE.Group()
  const parts = {}
  for (const p of asset.parts) {
    const pivot = new THREE.Group()
    pivot.position.copy(p.pos)
    for (const [group, geo] of Object.entries(p.geometries)) {
      if (!geo) continue
      const mesh = new THREE.Mesh(geo, ghost ?? materials.forGroup(group, cull))
      mesh.castShadow = shadows && !ghost && group !== 'flame'
      mesh.receiveShadow = shadows && !ghost
      pivot.add(mesh)
    }
    parts[p.name] = pivot
    root.add(pivot)
  }
  return { root, parts }
}
