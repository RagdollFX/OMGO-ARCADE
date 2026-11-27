// Materialien für alle Voxel-Geometrien (wenige Materialien = wenige Shader-Programme, geteilte Uniforms).
//
//   world      PBR (MeshStandardMaterial) mit Vertex-Farben, Rauheit/Metall je Ecke (aSurf), Voxel-Fasen und
//              -Nuancen aus dem Voxelgitter (DETAIL_GLSL von OMGO FARM), Wind für Laub (aSway), Nässe + Pfützen
//              und Kamera-Durchblick (cutaway): Flächen zwischen Kamera und Spielfigur werden mit einem
//              Dither-Muster ausgespart, so bleibt die Figur hinter Gebäuden sichtbar – ohne CPU-Kosten.
//   glass      Fensterglas: tagsüber spiegelnd (Umgebungs-Map), nachts leuchten Fenster mit aLit in ihrer Farbe
//   emissive   Neon, Laternen, Lichter: aLit = 1 immer an (Neon, Ampeln), 0 nur nachts (Laternen, Fensterlampen)
//   water      Meer, Pools, Brunnen: animierte Normalen, spiegelt Himmel und Lichter
// Jeweils als "world" (mit Durchblick, für Stadt und Props) und "actor" (ohne, für Figuren und Fahrzeuge).
import * as THREE from 'three'
import { DETAIL_GLSL } from '../../omgo-farm/render/materials.js'

export function createMaterials() {
  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uNight: { value: 0 },
    uWet: { value: 0 },
    uPuddle: { value: 0 },
    uDetail: { value: 1 },
    uCutFrom: { value: new THREE.Vector3() },
    uCutTo: { value: new THREE.Vector3() },
    uCutR: { value: 0 },
    uGlassTint: { value: new THREE.Color('#1d2a35') },
    uWindowGain: { value: 2.2 },
    uNeonGain: { value: 1 },
    uLampGain: { value: 0 },
  }

  /** gemeinsame Vertex-Erweiterung: Weltposition, Wind, Detail-Varyings */
  function vertex(shader, { wind }) {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aSurf;
        attribute vec3 aVox;
        attribute float aLit;
        attribute float aSway;
        uniform float uTime;
        uniform float uWind;
        varying vec3 vUwWorld;
        varying vec3 vVox;
        varying vec3 vVoxN;
        varying vec2 vSurf;
        varying float vUp;
        varying float vLit;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${
          wind
            ? `{
          vec3 wb = modelMatrix[3].xyz;
          #ifdef USE_INSTANCING
            wb += instanceMatrix[3].xyz;
          #endif
          float ph = wb.x * 0.37 + wb.z * 0.53;
          float sw = aSway * aSway;
          float gust = 0.6 + 0.4 * sin(uTime * 0.27 + wb.x * 0.05 - wb.z * 0.04);
          transformed.x += sw * uWind * gust * (sin(uTime * 1.3 + ph) * 0.07 + sin(uTime * 2.9 + ph * 1.7) * 0.02);
          transformed.z += sw * uWind * gust * cos(uTime * 1.1 + ph * 1.3) * 0.05;
        }`
            : ''
        }
        {
          vec4 wp = vec4(transformed, 1.0);
          vec3 wn = normal;
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
            wn = mat3(instanceMatrix) * wn;
          #endif
          wp = modelMatrix * wp;
          vUwWorld = wp.xyz;
          vUp = normalize(mat3(modelMatrix) * wn).y;
        }
        vVox = aVox;
        vVoxN = normal;
        vSurf = aSurf;
        vLit = aLit;`,
      )
  }

  const CUT_GLSL = /* glsl */ `
  uniform vec3 uCutFrom;
  uniform vec3 uCutTo;
  uniform float uCutR;
  void uwCutaway() {
    if (uCutR <= 0.0) return;
    vec3 ab = uCutTo - uCutFrom;
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    // Vordergrund: hohe Bauteile nahe der Kamera lösen sich gerastert auf (weicher Übergang statt der harten
    // Schnittkante der Nahebene – keine schwebenden Profile angeschnittener Hochhäuser)
    if (vUwWorld.y > uCutTo.y + 4.0) {
      float D = length(ab);
      float dc = length(vUwWorld - uCutFrom);
      if (smoothstep(D * 0.46, D * 0.66, dc) < n) discard;
    }
    float t = dot(vUwWorld - uCutFrom, ab) / dot(ab, ab);
    if (t <= 0.0 || t >= 0.985 || vUwWorld.y < uCutTo.y + 0.5) return;
    float d = length(vUwWorld - (uCutFrom + ab * t));
    // Kegel: konstante Größe auf dem Bildschirm (Weltradius wächst mit dem Abstand zur Kamera)
    float r = uCutR * pow(t, 0.85);
    if (d < r * (0.72 + 0.28 * n)) discard;
  }`

  const FRAG_HEAD = /* glsl */ `
  uniform float uWet;
  uniform float uPuddle;
  uniform float uDetail;
  uniform float uTime;
  varying vec3 vUwWorld;
  varying vec3 vVox;
  varying vec3 vVoxN;
  varying vec2 vSurf;
  varying float vUp;
  varying float vLit;
  float uwN(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
    float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
    float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  ${DETAIL_GLSL}`

  /** Haupt-PBR-Material */
  function solidMaterial({ cut, wind, key, extra = null }) {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      metalness: 0,
    })
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      vertex(shader, { wind })
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAG_HEAD}\n${cut ? CUT_GLSL : ''}`)
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>\n${cut ? 'uwCutaway();' : ''}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 vAxis = abs(vVoxN);
          vec2 vGrid = vAxis.x > 0.5 ? vVox.zy : (vAxis.y > 0.5 ? vVox.xz : vVox.xy);
          vec3 vCell = floor(vVox - vVoxN * 0.5);
          float vH1 = farmHash(vCell);
          float vH2 = farmHash(vCell + 17.31);
          // Nässe: nach oben zeigende, nicht metallische Flächen werden dunkler und glatter; Pfützen in Senken
          float upF = smoothstep(0.55, 0.95, vUp);
          float wet = uWet * upF * (1.0 - vSurf.y);
          float pud = 0.0;
          if (uPuddle > 0.0 && upF > 0.5) {
            float n = uwN(vUwWorld.xz * 0.23) * 0.65 + uwN(vUwWorld.xz * 0.71 + 3.1) * 0.35;
            pud = smoothstep(0.72 - uPuddle * 0.22, 0.78 - uPuddle * 0.22, n) * upF;
          }
          diffuseColor.rgb *= 1.0 - wet * 0.35 - pud * 0.25;
          diffuseColor.rgb *= 0.955 + vH1 * 0.09;
          // Innenseiten (nur sichtbar, wenn der Durchblick eine Fassade öffnet): dunkler Innenraum
          if (!gl_FrontFacing) diffuseColor.rgb *= 0.18;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = clamp(vSurf.x + (vH2 - 0.5) * 0.12, 0.04, 1.0);
          roughnessFactor = mix(roughnessFactor, 0.22, wet * 0.8);
          roughnessFactor = mix(roughnessFactor, 0.03, pud);`,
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
            float det = farmDetailFade(vGrid) * uDetail * (1.0 - wet * 0.6) * (1.0 - pud) * (vUp > 0.5 ? 0.45 : 1.0);
            if (det > 0.002) {
              vec2 slope = farmBevel(vGrid, 0.16) * 0.8 + (vec2(vH1, vH2) - 0.5) * 0.18;
              normal = farmPerturb(normal, -vViewPosition, vGrid, slope * det);
            }
            if (pud > 0.0) {
              // Regentropfen-Ringe in Pfützen
              vec2 q = vUwWorld.xz * 2.2;
              float rip = sin(length(fract(q) - 0.5) * 40.0 - uTime * 9.0 + floor(q.x) * 3.1 + floor(q.y) * 1.7);
              normal = normalize(normal + vec3(rip * 0.04 * uWet, 0.0, rip * 0.03 * uWet) * pud);
            }
          }`,
        )
    }
    if (extra) {
      const prev = mat.onBeforeCompile
      mat.onBeforeCompile = (shader, r) => {
        prev(shader, r)
        extra(shader)
      }
    }
    mat.customProgramCacheKey = () => `uw-solid-${key}`
    return mat
  }

  /** Glas: Spiegelung tagsüber, Fensterlicht nachts */
  function glassMaterial({ cut, key, tintFromVertex }) {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.06,
      metalness: 0.55,
      emissive: new THREE.Color('#000000'),
    })
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      vertex(shader, { wind: false })
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${FRAG_HEAD}\nuniform vec3 uGlassTint;\nuniform float uNight;\nuniform float uWindowGain;\n${cut ? CUT_GLSL : ''}`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>\n${cut ? 'uwCutaway();' : ''}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 lampColor = diffuseColor.rgb * (gl_FrontFacing ? 1.0 : 0.0);
          ${tintFromVertex ? '' : 'diffuseColor.rgb = uGlassTint * (0.85 + 0.3 * farmHash(floor(vVox * 0.0625)));'}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = 0.05;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          // Innenraumlicht: leicht ungleichmäßig (Vorhänge, Lampen), nachts
          float flick = 0.85 + 0.3 * farmHash(floor(vVox * 0.25));
          totalEmissiveRadiance += lampColor * vLit * smoothstep(0.05, 0.6, uNight) * uWindowGain * flick;`,
        )
    }
    mat.customProgramCacheKey = () => `uw-glass-${key}`
    return mat
  }

  /** Leuchtmittel: Neon (aLit 1) immer, Laternen (aLit 0) nur nachts. gain: eigene Lichtschaltung (Autos) */
  function emissiveMaterial({ cut, key, own = null }) {
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true })
    const local = own ?? { uOn: { value: 1 } }
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, local)
      vertex(shader, { wind: false })
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${FRAG_HEAD}\nuniform float uNeonGain;\nuniform float uLampGain;\nuniform float uOn;\n${cut ? CUT_GLSL : ''}`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>\n${cut ? 'uwCutaway();' : ''}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float gain = vLit > 0.5 ? uNeonGain : uLampGain;
          gain = max(gain * uOn, 0.0);
          diffuseColor.rgb = diffuseColor.rgb * (0.32 + gain);`,
        )
    }
    mat.customProgramCacheKey = () => `uw-emissive-${key}`
    mat.userData.local = local
    return mat
  }

  function waterMaterial() {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.04,
      metalness: 0.15,
    })
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      vertex(shader, { wind: false })
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            vec2 p = vUwWorld.xz;
            float t = uTime;
            vec2 g = vec2(
              sin(p.x * 0.9 + t * 1.1) * 0.5 + sin(p.x * 2.3 - p.y * 1.4 + t * 1.7) * 0.3 + (uwN(p * 1.7 + t * 0.4) - 0.5),
              cos(p.y * 0.8 - t * 0.9) * 0.5 + sin(p.y * 2.1 + p.x * 1.2 - t * 1.5) * 0.3 + (uwN(p * 1.9 - t * 0.35) - 0.5)
            );
            normal = normalize(normal + (viewMatrix * vec4(g.x * 0.08, 0.0, g.y * 0.08, 0.0)).xyz);
          }`,
        )
    }
    mat.customProgramCacheKey = () => 'uw-water'
    return mat
  }

  const world = solidMaterial({ cut: true, wind: true, key: 'world' })
  // Stadt beidseitig: öffnet der Durchblick eine Fassade, verdeckt die Innenseite der Rückwand deren Außendetails
  // (sonst schweben Profile und Simse einer hohlen Hülle im Bild)
  world.side = THREE.DoubleSide
  world.shadowSide = THREE.FrontSide
  const actor = solidMaterial({ cut: false, wind: false, key: 'actor' })
  const glass = glassMaterial({ cut: true, key: 'world' })
  glass.side = THREE.DoubleSide
  glass.shadowSide = THREE.FrontSide
  const actorGlass = glassMaterial({ cut: false, key: 'actor', tintFromVertex: true })
  const emissive = emissiveMaterial({ cut: true, key: 'world' })
  const actorEmissive = emissiveMaterial({ cut: false, key: 'actor' })
  const water = waterMaterial()
  // Geparkte Autos: Leuchten aus
  const parkedLights = emissiveMaterial({ cut: true, key: 'parked', own: { uOn: { value: 0 } } })

  const all = [world, actor, glass, actorGlass, emissive, actorEmissive, water, parkedLights]

  /** Material für eine Gruppe der Stadt bzw. Props */
  function forGroup(group, { actorMode = false } = {}) {
    if (group === 'glass') return actorMode ? actorGlass : glass
    if (group === 'emissive') return actorMode ? actorEmissive : emissive
    if (group === 'water') return water
    return actorMode ? actor : world
  }

  /** Eigene Leuchten-Schaltung (Scheinwerfer eines Autos): neues Material mit eigenem Uniform */
  /** PBR-Material mit zusätzlicher Vertex-Erweiterung (z. B. GPU-animierte Passanten) */
  function customSolid(key, extra) {
    const m = solidMaterial({ cut: false, wind: false, key, extra })
    all.push(m)
    return m
  }

  function lightsMaterial() {
    const own = { uOn: { value: 0 } }
    const m = emissiveMaterial({ cut: false, key: 'actor-own', own })
    all.push(m)
    return m
  }

  return {
    uniforms,
    world,
    actor,
    glass,
    actorGlass,
    emissive,
    actorEmissive,
    water,
    parkedLights,
    forGroup,
    lightsMaterial,
    customSolid,
    all,
    dispose: () => all.forEach((m) => m.dispose()),
  }
}
