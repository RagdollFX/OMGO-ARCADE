// Volumetrisches Sonnenlicht (God Rays) durch die Fenster der Taverne.
//
// Ein Quader über dem Tisch wird von innen gerendert. Pro Pixel läuft ein Strahl von der Kamera durch
// den Quader (Raymarching). An jedem Schritt wird analytisch geprüft, ob der Punkt im Sonnenlicht liegt:
// Punkt entgegen der Sonnenrichtung bis zur Wand zurückverfolgen und testen, ob er durch eine
// Fensteröffnung (abzüglich Sprossen, innere und äußere Wandkante) fällt. Das passt exakt zum
// Schattenwurf der Directional Light, ganz ohne Shadow-Map-Lookup. Dazu animiertes 3D-Rauschen für
// wabernden Dunst und Vorwärtsstreuung (heller, wenn man ins Licht blickt).
//
// Staubkörner (Points) nutzen denselben Lichttest und leuchten nur im Lichtschacht auf.
import * as THREE from 'three'
import { ROOM, WINDOWS, MULLION, SUN_DIR, SUN_COLOR, TABLE } from './tavern'

const LIGHT_GLSL = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uWallX;
  uniform float uWallT;
  uniform float uMullion;
  uniform vec4 uWin[${WINDOWS.length}]; // z, y, halbe Breite, halbe Höhe

  float rectMask(vec2 q, vec4 w, float soft) {
    vec2 d = abs(q - w.xy) - w.zw;
    return 1.0 - smoothstep(-soft, soft, max(d.x, d.y));
  }

  // Punkt entlang der Sonnenrichtung bis zur Ebene x = planeX zurückverfolgen (z/y auf der Wand)
  vec2 onWall(vec3 p, float planeX) {
    float t = (p.x - planeX) / uSunDir.x;
    vec3 q = p - uSunDir * t;
    return q.zy;
  }

  float windowLight(vec3 p) {
    if (p.x <= uWallX) return 0.0;
    float dist = (p.x - uWallX) / uSunDir.x;
    float soft = 0.025 + dist * 0.006; // Halbschatten wächst mit der Entfernung
    vec2 qi = onWall(p, uWallX);
    vec2 qm = onWall(p, uWallX - uWallT * 0.5);
    vec2 qo = onWall(p, uWallX - uWallT);
    float total = 0.0;
    for (int i = 0; i < ${WINDOWS.length}; i++) {
      vec4 w = uWin[i];
      float m = rectMask(qi, w, soft) * rectMask(qo, w, soft);
      if (m <= 0.0) continue;
      vec2 l = qm - w.xy;
      float hm = uMullion * 0.5;
      float bars = smoothstep(hm - soft, hm + soft, abs(l.x));
      bars *= smoothstep(hm - soft, hm + soft, abs(l.y - w.w / 3.0));
      bars *= smoothstep(hm - soft, hm + soft, abs(l.y + w.w / 3.0));
      total += m * bars;
    }
    return total;
  }
`

const NOISE_GLSL = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
`

function sharedUniforms() {
  return {
    uSunDir: { value: SUN_DIR.clone() },
    uWallX: { value: ROOM.wallX },
    uWallT: { value: ROOM.wallT },
    uMullion: { value: MULLION },
    uWin: { value: WINDOWS.map((w) => new THREE.Vector4(w.z, w.y, w.w / 2, w.h / 2)) },
    uTime: { value: 0 },
  }
}

export function createVolumetrics(scene, { steps = 48 } = {}) {
  // Quader vom Fenster bis über die Tischplatte; unten endet er auf dem Tisch
  const boxMin = new THREE.Vector3(ROOM.wallX, 0.0, -TABLE.d / 2)
  const boxMax = new THREE.Vector3(TABLE.w / 2, ROOM.ceilY - 1.2, TABLE.d / 2)
  const size = boxMax.clone().sub(boxMin)
  const center = boxMin.clone().add(boxMax).multiplyScalar(0.5)

  const shaftMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms(),
      uBoxMin: { value: boxMin },
      uBoxMax: { value: boxMax },
      uColor: { value: SUN_COLOR.clone() },
      uIntensity: { value: 0.14 },
      uNear: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${LIGHT_GLSL}
      ${NOISE_GLSL}
      uniform vec3 uBoxMin;
      uniform vec3 uBoxMax;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uNear;
      uniform float uTime;
      varying vec3 vWorld;

      void main() {
        vec3 ro = cameraPosition;
        vec3 rd = normalize(vWorld - ro);
        vec3 inv = 1.0 / rd;
        vec3 t0 = (uBoxMin - ro) * inv;
        vec3 t1 = (uBoxMax - ro) * inv;
        vec3 tmin = min(t0, t1);
        vec3 tmax = max(t0, t1);
        float tn = max(max(tmin.x, tmin.y), max(tmin.z, uNear));
        float tf = min(min(tmax.x, tmax.y), tmax.z);
        if (tf <= tn) discard;

        const int STEPS = ${steps};
        float dt = (tf - tn) / float(STEPS);
        float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        float t = tn + dt * jitter;
        vec3 drift = vec3(uTime * 0.06, -uTime * 0.025, uTime * 0.04);
        float acc = 0.0;
        for (int i = 0; i < STEPS; i++) {
          vec3 p = ro + rd * t;
          float l = windowLight(p);
          if (l > 0.001) {
            float n = noise3(p * 0.45 + drift) * 0.65 + noise3(p * 1.3 - drift * 1.7) * 0.35;
            float dens = 0.35 + 1.3 * n * n;
            float travel = (p.x - uWallX) / uSunDir.x;
            acc += l * dens * exp(-travel * 0.04) * dt;
          }
          t += dt;
        }
        // Vorwärtsstreuung (Henyey-Greenstein, g = 0.45) plus etwas isotrope Streuung
        float g = 0.45;
        float c = dot(rd, uSunDir);
        float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
        float phase = 0.55 + 0.6 * hg;
        gl_FragColor = vec4(uColor * acc * uIntensity * phase, 1.0);
      }`,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  })
  const shafts = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), shaftMat)
  shafts.position.copy(center)
  shafts.renderOrder = 10
  shafts.frustumCulled = false
  scene.add(shafts)

  // ---------- Staub ----------
  const COUNT = 2600
  const positions = new Float32Array(COUNT * 3)
  const seeds = new Float32Array(COUNT)
  for (let i = 0; i < COUNT; i++) {
    positions[i * 3] = THREE.MathUtils.lerp(ROOM.wallX + 0.3, 8, Math.random())
    positions[i * 3 + 1] = THREE.MathUtils.lerp(0.1, ROOM.ceilY - 2, Math.random())
    positions[i * 3 + 2] = THREE.MathUtils.lerp(-6.5, 7.5, Math.random())
    seeds[i] = Math.random()
  }
  const dustGeo = new THREE.BufferGeometry()
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  dustGeo.setAttribute('seed', new THREE.BufferAttribute(seeds, 1))
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { ...sharedUniforms(), uPixel: { value: 1 }, uColor: { value: SUN_COLOR.clone() } },
    vertexShader: /* glsl */ `
      ${LIGHT_GLSL}
      attribute float seed;
      uniform float uTime;
      uniform float uPixel;
      varying float vLight;
      void main() {
        vec3 p = position;
        float s = seed * 6.2831;
        // langsames Schweben und Absinken, oben wieder einsteigen
        p += vec3(sin(uTime * 0.21 + s) * 0.45, 0.0, cos(uTime * 0.17 + s * 1.3) * 0.45);
        p.y = mod(p.y - uTime * (0.05 + seed * 0.08) - 0.1, ${(ROOM.ceilY - 2.2).toFixed(1)}) + 0.1;
        vLight = windowLight(p) * (0.55 + 0.45 * sin(uTime * (1.5 + seed * 3.0) + s));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.6 + seed * 1.6) * uPixel * (14.0 / -mv.z);
        if (vLight < 0.01) gl_PointSize = 0.0;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vLight;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(uColor * 2.2 * a * vLight, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const dust = new THREE.Points(dustGeo, dustMat)
  dust.frustumCulled = false
  dust.renderOrder = 11
  scene.add(dust)

  return {
    update(t) {
      shaftMat.uniforms.uTime.value = t
      dustMat.uniforms.uTime.value = t
    },
    setPixelRatio(ratio) {
      dustMat.uniforms.uPixel.value = ratio
    },
    set nearClip(v) {
      shaftMat.uniforms.uNear.value = v
    },
    set intensity(v) {
      shaftMat.uniforms.uIntensity.value = v
    },
    dispose() {
      scene.remove(shafts, dust)
      shafts.geometry.dispose()
      shaftMat.dispose()
      dustGeo.dispose()
      dustMat.dispose()
    },
  }
}
