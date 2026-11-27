<!--
  Hintergrund der Spielauswahl: Flug durch einen Synthwave-Canyon.
  Wireframe-Berge links und rechts, Neon-Gitter am Boden, gestreifte Sonne am Horizont, Sterne und VHS-Glitches.
  Läuft nur, solange die Auswahl sichtbar ist (die Komponente wird beim Spielstart ausgehängt).
-->
<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import * as THREE from 'three'
import { BAND_COUNT, readBands } from './core/menuMusic.js'
import { BEND_GLSL, bend, pathSlope, pathCurvature, PERIOD } from './menu/canyonPath.js'
import { chaseGame } from './menu/chaseGame.js'

const host = ref(null)

// Position der VHS-Störstreifen [links %, oben %]
const NOISE = [
  [4, 9],
  [78, 9],
  [8, 68],
  [84, 70],
  [30, 79],
  [62, 44],
  [12, 92],
]

let renderer, scene, camera, frame, ro, glitchTimer, onPointerMove, onPointerLeave
let disposeChase = null
let disposeFlag = null
let disposeInput = null
const bars = ref(null)
const disposables = []

// ---------- Maße der Szene ----------
const CRUISE = 32 // Tempo der Kamera, solange die Verfolgungsjagd noch lädt (m/s)
// Drohnenkamera: Abstand hinter dem letzten Auto, Flughöhe (m), Wackeln
const DRONE_BEHIND = 6.5
const CHASE_SPAN = 21 // Abstand Gangster → letzter Streifenwagen (s. chase.js)
// Minispiel: Verfolgerkamera direkt hinter dem Gangster-Auto
const GAME_BEHIND = 9
// Grenzen der Spielkamera relativ zum Spielerauto (m): Abstand nach hinten und seitlicher Versatz
const GAME_NEAR = 5.5
const GAME_FAR = 12.5
const GAME_SIDE = 1.8 // Kamera
const GAME_LOOK_SIDE = 1.2 // Blickpunkt
const GAME_HEIGHT = 2.7
const GAME_PITCH = Math.tan(THREE.MathUtils.degToRad(7))
const INTRO_TIME = 1.4 // Kameraflug vor dem Countdown (s)
const DRONE_HEIGHT = 1.5
const CAM_CLEAR_RANGE = 6 // ab diesem Abstand (m) zur Karosserie weicht die Kamera nach oben aus
const CAM_CLEAR_HEIGHT = 2.9 // Kamerahöhe über einem Auto (Dach + Lichtbalken ≈ 1,75 m)
const DRONE_SHAKE = 0.06
const DRONE_PITCH = Math.tan(THREE.MathUtils.degToRad(22)) // Neigung nach oben
const ROWS = 54 // Reihen pro Bergstück
const ROW_STEP = 3
const PIECE = ROWS * ROW_STEP // Länge eines Bergstücks (162)
const PIECES = 3
const COLS = 26
const PATH = 17 // halbe Breite der Schlucht (Platz für das Karussell in der Mitte)
const SPREAD = 80 // wie weit die Berge seitlich reichen
const RISE_TIME = 2.5 // so lange (s) wächst ein neu vorn angesetztes Bergstück aus dem Boden

const FOG = new THREE.Color('#4a52d6')

// Mauszeiger als Magnet. Abstände sind Winkel (Abstand zum Sichtstrahl / Entfernung), also bildschirmgleich.
const SPIKE_SHARE = 0.35 // Anteil der Gipfelpunkte, die sich als Zacke zum Zeiger lang ziehen können
const SPIKE_SPREAD = 0.07 // wie viele Zacken neben der nächsten mitziehen (größer = mehr)
const MAGNET_RANGE = 10 // Abstand, bei dem die Anziehung der nächsten Zacke auf die Hälfte fällt
const MAGNET_MAX = 0.98 // nächste Zacke reicht bei direktem Kontakt fast bis an den Zeiger
const SOFT_PULL = 1 // weicher Grundzug aller Spitzen in direkter Nähe
const SOFT_RADIUS = 0.14
// Rand der Anziehmaske: innen volle Stärke, am Radius halb, danach schnell aus (höher = härterer Rand)
const MASK_EDGE = 8
const maskFalloff = (x) => 1 / (1 + x ** MASK_EDGE)
// Nur die vorderen Berge reagieren: volle Wirkung bis MAGNET_NEAR, ab MAGNET_FAR (Entfernung zur Kamera) gar keine
const MAGNET_NEAR = 80
const MAGNET_FAR = 145
// Pinke Färbung und Partikel: Größe des Bereichs um den Zeiger (Winkel) und Partikel pro Gipfel und Sekunde
const GLOW_RADIUS = 0.1
// Glättung der Anziehung je Gitterpunkt (1/s): Anziehen und Loslassen gleiten statt zu springen
const MAGNET_ATTACK = 3.5
const MAGNET_RELEASE = 2
const EMIT_RATE = 2.2
const SPARKS = 700

// Nachbearbeitung: Schärfeebene (Entfernung), Unschärfe vorne/hinten (0..1), größte Unschärfe in px, Bewegungsunschärfe
const FOCUS = 80
const NEAR_BLUR = 1
const FAR_BLUR = 0.55
const MAX_BLUR_PX = 9
const MOTION_BLUR = 0.07

// Alle Szenen-Shader geben fertige Bildschirmfarben (sRGB) aus: die Szene läuft durch eigene Nachbearbeitung
// (Tiefenschärfe, Bewegungsunschärfe), die danach nichts mehr umrechnet.
const SRGB_OUT = /* glsl */ `gl_FragColor.rgb = mix(gl_FragColor.rgb * 12.92, 1.055 * pow(max(gl_FragColor.rgb, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), gl_FragColor.rgb));`

// Kleiner deterministischer Zufall, damit die Berge immer gleich aussehen
function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Eine Bergseite als Höhengitter. Die letzte Reihe entspricht der ersten, damit die Stücke nahtlos aneinanderpassen.
function sideGrid(seed) {
  const rand = rng(seed)
  const pick = rng(seed + 1000) // eigener Zufall für die Zacken, damit die Berge selbst gleich bleiben
  const cells = []
  for (let r = 0; r < ROWS; r++) {
    const row = []
    for (let c = 0; c <= COLS; c++) {
      const t = c / COLS
      const x = PATH + SPREAD * Math.pow(t, 1.5)
      const spacing = SPREAD * (Math.pow((c + 1) / COLS, 1.5) - Math.pow(t, 1.5))
      const spike = rand() < 0.12 ? 1.5 : 1
      const h = c === 0 ? -0.4 : (0.5 + 0.5 * rand()) * spike * (0.6 + 44 * Math.pow(t, 1.15))
      row.push({
        x: c === 0 || c === COLS ? x : x + (rand() - 0.5) * spacing * 0.7,
        y: h,
        dz: (rand() - 0.5) * ROW_STEP * 0.6,
        spike: c >= 2 && c < COLS && h > 3 && pick() < SPIKE_SHARE ? 1 : 0,
      })
    }
    cells.push(row)
  }
  return (r, c) => cells[r % ROWS][c]
}

// Beide Bergseiten als ein Stück, Dreiecke ohne Indizes mit Baryzentrik für die Drahtgitter-Linien
function canyonGeometry() {
  const pos = []
  const bary = []
  const gridOf = [] // je Ecke: Index des Gitterpunkts (alle Dreiecke an einem Punkt teilen ihn)
  const N_ROW = ROWS + 1 // letzte Reihe extra: liegt am Anfang des nächsten Stücks
  const N_COL = COLS + 1
  const grid = new Float32Array(2 * N_ROW * N_COL * 4) // x, y, z, Zacke
  const sides = [
    { grid: sideGrid(7), dir: 1 },
    { grid: sideGrid(42), dir: -1 },
  ]
  const B = [1, 0, 0, 0, 1, 0, 0, 0, 1]
  sides.forEach(({ grid: side, dir }, si) => {
    const v = (r, c) => {
      const p = side(r, c)
      const z = -r * ROW_STEP + (r % ROWS === 0 ? 0 : p.dz)
      const id = (si * N_ROW + r) * N_COL + c
      grid.set([p.x * dir, p.y, z, p.spike], id * 4)
      return [p.x * dir, p.y, z, id]
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const a = v(r, c)
        const b = v(r, c + 1)
        const d = v(r + 1, c)
        const e = v(r + 1, c + 1)
        // Diagonale abwechselnd, das wirkt unregelmäßiger
        const tris = (r + c) % 2 ? [a, b, d, b, e, d] : [a, b, e, a, e, d]
        for (let i = 0; i < 6; i += 3) {
          const [p, q, s] = tris.slice(i, i + 3)
          // Wicklung je nach Seite, damit nichts weggeschnitten wird (Material ist ohnehin doppelseitig)
          for (const vert of [p, q, s]) {
            pos.push(vert[0], vert[1], vert[2])
            gridOf.push(vert[3])
          }
          bary.push(...B)
        }
      }
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('bary', new THREE.Float32BufferAttribute(bary, 3))
  g.userData.grid = grid
  g.userData.gridOf = new Int32Array(gridOf)
  return g
}

const mountainMaterial = () =>
  new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uFill: { value: new THREE.Color('#091640') },
      uNear: { value: new THREE.Color('#39f5b0') },
      uFar: { value: new THREE.Color('#2a9bff') },
      uFog: { value: FOG },
      uTime: { value: 0 },
      uRise: { value: 1 },
      uBands: { value: new Float32Array(BAND_COUNT) },
      uRayOrigin: { value: new THREE.Vector3() },
      uRayDir: { value: new THREE.Vector3(0, 0, -1) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 bary;
      attribute float aPull; // Anziehung zum Zeiger (geglättet je Gitterpunkt, s. updateMagnet)
      attribute float aGlow; // pinke Färbung
      uniform float uTime;
      uniform float uRise; // 0..1: Stück wächst nach dem Versetzen aus dem Boden
      uniform float uBands[${BAND_COUNT}];
      uniform vec3 uRayOrigin, uRayDir;
      ${BEND_GLSL}
      varying vec3 vBary;
      varying float vDepth;
      varying float vPulse;
      varying float vMagnet;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vBary = bary;
        vec3 p = position;
        p.y *= uRise;

        // Schlüssel je Gitterpunkt: gleiche Ecke in allen Dreiecken und an der Naht zwischen zwei Stücken
        // (die letzte Reihe entspricht der ersten), sonst reißen die Berge auf
        vec2 key = vec2(p.x, mod(floor(-p.z / ${ROW_STEP.toFixed(1)} + 0.5), ${ROWS.toFixed(1)}));
        float h1 = hash(key);
        float h2 = hash(key + 17.31);

        // Jeder Gipfel hängt an einem Frequenzband und hüpft mit der Musik, dazu leichtes Atmen ohne Musik
        float band = uBands[int(h1 * ${BAND_COUNT.toFixed(1)})];
        float idle = 0.5 + 0.5 * sin(uTime * (0.6 + h2 * 1.2) + h1 * 40.0);
        float lift = max(p.y, 0.0);
        p.y += lift * (band * (0.1 + 0.3 * h2) + idle * 0.04);
        p.x += (h2 - 0.5) * band * 1.5;
        vPulse = band;
        vMagnet = aGlow;

        // Mauszeiger als Magnet, im 3D-Raum: Punkte werden zum nächsten Punkt auf dem Sichtstrahl durch den
        // Zeiger gezogen. Abstände als Winkel (Abstand / Entfernung), damit es vorne wie hinten gleich wirkt.
        vec4 world = modelMatrix * vec4(p, 1.0);
        world.xyz = bendPath(world.xyz); // gerade gebaut, auf die kurvige Strecke gebogen
        // Richtung immer zum aktuellen Sichtstrahl, Stärke aus aPull (gleitet weich, springt nie)
        float along = dot(world.xyz - uRayOrigin, uRayDir);
        if (along > 1.0 && aPull > 0.0005) {
          vec3 closest = uRayOrigin + uRayDir * along;
          world.xyz += (closest - world.xyz) * aPull;
        }

        vec4 mv = viewMatrix * world;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFill, uNear, uFar, uFog;
      varying vec3 vBary;
      varying float vDepth;
      varying float vPulse;
      varying float vMagnet;
      void main() {
        vec3 d = fwidth(vBary);
        vec3 a = smoothstep(vec3(0.0), d * 1.25, vBary);
        float line = 1.0 - min(min(a.x, a.y), a.z);
        vec3 lineCol = mix(uNear, uFar, smoothstep(8.0, 140.0, vDepth)) * (1.35 + vPulse * 1.1);
        // Im Bereich der Maus leuchtend pink (heller als die normalen Linien, die Füllung glimmt leicht mit)
        vec3 pink = vec3(1.0, 0.015, 0.38) * (2.4 + vPulse);
        lineCol = mix(lineCol, pink, vMagnet);
        vec3 fill = mix(uFill, pink * 0.12, vMagnet);
        vec3 col = mix(fill, lineCol, line);
        col = mix(col, uFog, smoothstep(40.0, 300.0, vDepth) * (1.0 - vMagnet * 0.7));
        gl_FragColor = vec4(col, 1.0);
        ${SRGB_OUT}
      }
    `,
  })

const floorMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: {
      uOffset: { value: 0 },
      uPulse: { value: 0 },
      uBase: { value: new THREE.Color('#14042c') },
      uLine: { value: new THREE.Color('#ff2bd6') },
      uFog: { value: new THREE.Color('#9b3cff') },
    },
    vertexShader: /* glsl */ `
      ${BEND_GLSL}
      varying vec3 vWorld;
      varying float vDepth;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz; // Gitter folgt der Strecke
        w.xyz = bendPath(w.xyz);
        vec4 mv = viewMatrix * w;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOffset, uPulse;
      uniform vec3 uBase, uLine, uFog;
      varying vec3 vWorld;
      varying float vDepth;
      void main() {
        vec2 g = vec2(vWorld.x - 1.0, vWorld.z + uOffset) / 2.0;
        vec2 f = abs(fract(g - 0.5) - 0.5) / (fwidth(g) * 1.3);
        float line = 1.0 - min(min(f.x, f.y), 1.0);
        // Gitter blitzt mit dem Bass auf
        vec3 col = mix(uBase, uLine * (1.4 + uPulse * 1.2), line);
        col = mix(col, uFog, smoothstep(20.0, 260.0, vDepth));
        gl_FragColor = vec4(col, 1.0);
        ${SRGB_OUT}
      }
    `,
  })

const sunMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uGlitch: { value: 0 },
      uBand: { value: 0.6 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uGlitch, uBand;
      varying vec2 vUv;
      void main() {
        vec2 uv = vUv;
        // VHS-Riss: ein schmales Band wird kurz seitlich verschoben
        float band = step(abs(uv.y - uBand), 0.035);
        uv.x += uGlitch * band * 0.12;

        float r = length(uv);
        float aa = fwidth(r);
        float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);

        // Streifen in der unteren Hälfte, nach unten immer breiter, langsam nach unten wandernd
        float gap = mix(0.0, 0.55, smoothstep(0.3, -0.95, uv.y));
        float f = fract(uv.y * 9.0 + uTime * 0.35);
        float stripe = smoothstep(gap - 0.04, gap + 0.04, f);
        if (uv.y > 0.3) stripe = 1.0;

        vec3 top = vec3(1.0, 0.93, 0.18);
        vec3 mid = vec3(1.0, 0.55, 0.2);
        vec3 bottom = vec3(1.0, 0.16, 0.6);
        vec3 col = mix(bottom, mid, smoothstep(-0.9, 0.1, uv.y));
        col = mix(col, top, smoothstep(0.0, 0.7, uv.y));

        // Roter Rand wie bei der Vorlage
        col = mix(col, vec3(1.0, 0.12, 0.25), smoothstep(0.86, 1.0, r) * 0.7);

        // Glitch-Band leicht chromatisch verfärben
        col = mix(col, vec3(0.6, 1.0, 0.9), band * uGlitch * 0.5);

        gl_FragColor = vec4(col, disc * stripe);
      }
    `,
  })

// Weiches additives Leuchten; unten Farbe a, oben Farbe b
const glowMaterial = (a = '#ff2673', b = '#ff801f', strength = 0.9, falloff = 2.2) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uA: { value: new THREE.Color(a) },
      uB: { value: new THREE.Color(b) },
      uStrength: { value: strength },
      uFalloff: { value: falloff },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uA, uB;
      uniform float uStrength, uFalloff;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        float g = pow(max(1.0 - r, 0.0), uFalloff);
        vec3 col = mix(uA, uB, smoothstep(-0.6, 0.6, vUv.y));
        gl_FragColor = vec4(col, g * uStrength);
        ${SRGB_OUT}
      }
    `,
  })

function starField() {
  const rand = rng(99)
  const n = 450
  const pos = new Float32Array(n * 3)
  const size = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (rand() - 0.5) * 1400
    pos[i * 3 + 1] = -40 + rand() * 560
    pos[i * 3 + 2] = -470
    size[i] = rand()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('seed', new THREE.BufferAttribute(size, 1))
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float uTime, uScale;
      varying float vAlpha;
      void main() {
        vAlpha = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (1.0 + seed * 3.0) + seed * 40.0));
        gl_PointSize = (1.0 + seed * 1.6) * uScale;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(1.0, 0.95, 1.0, vAlpha * smoothstep(0.5, 0.15, d));
      }
    `,
  })
  return new THREE.Points(g, m)
}

// Leuchtende Partikel aus dem Bereich der Maus (gleiches Pink wie die Linien). Feste Anzahl, tote haben Leben 0.
function sparkField(n) {
  const g = new THREE.BufferGeometry()
  const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const life = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage)
  const size = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('position', pos)
  g.setAttribute('aLife', life)
  g.setAttribute('aSize', size)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5) // wandern frei, nie wegschneiden
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 1000 } },
    vertexShader: /* glsl */ `
      attribute float aLife, aSize;
      uniform float uScale;
      varying float vLife;
      void main() {
        vLife = aLife;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aLife > 0.0 ? max(aSize * uScale / -mv.z, 1.5) : 0.0;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float core = smoothstep(0.5, 0.0, d);
        // Pink mit hellem Kern, beim Erlöschen ausblenden
        vec3 col = mix(vec3(1.0, 0.12, 0.72), vec3(1.0, 0.7, 0.95), pow(core, 8.0));
        float a = pow(core, 1.4) * smoothstep(0.0, 0.35, vLife) * 2.2;
        gl_FragColor = vec4(col, a);
      }
    `,
  })
  const points = new THREE.Points(g, m)
  points.frustumCulled = false
  points.userData = {
    pos,
    life,
    size,
    vel: new Float32Array(n * 3),
    decay: new Float32Array(n),
    next: 0,
  }
  return points
}

// Himmel als Hintergrund der Szene (vorher CSS), damit er mit durch die Nachbearbeitung läuft
function skyTexture() {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 256
  const x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#160a4a')
  g.addColorStop(0.4, '#2a0f66')
  g.addColorStop(0.62, '#4a1782')
  g.addColorStop(0.75, '#7a2290')
  g.addColorStop(1, '#5a1a86')
  x.fillStyle = g
  x.fillRect(0, 0, 4, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace // Werte sind schon Bildschirmfarben
  return t
}

const fullscreenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Tiefenschärfe: Unschärfe je Pixel aus der Entfernung (vor der Schärfeebene stark, dahinter leicht)
const dofMaterial = () =>
  new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tColor: { value: null },
      tDepth: { value: null },
      uTexel: { value: new THREE.Vector2() },
      uNear: { value: 0.1 },
      uFar: { value: 700 },
      uFocus: { value: FOCUS },
      uMaxPx: { value: MAX_BLUR_PX },
    },
    vertexShader: fullscreenVertex,
    fragmentShader: /* glsl */ `
      uniform sampler2D tColor, tDepth;
      uniform vec2 uTexel;
      uniform float uNear, uFar, uFocus, uMaxPx;
      varying vec2 vUv;

      float viewZ(vec2 uv) {
        float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
        return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
      }
      // Unschärfe-Radius 0..1
      float coc(float z) {
        return z < uFocus
          ? clamp((uFocus - z) / uFocus, 0.0, 1.0) * ${NEAR_BLUR.toFixed(2)}
          : clamp((z - uFocus) / z, 0.0, 1.0) * ${FAR_BLUR.toFixed(2)};
      }

      void main() {
        float c0 = coc(viewZ(vUv));
        vec3 sum = texture2D(tColor, vUv).rgb;
        float wsum = 1.0;
        if (c0 * uMaxPx > 0.6) {
          // Scheibe mit 28 Abtastpunkten (Goldener Winkel)
          for (int i = 0; i < 28; i++) {
            float r = sqrt((float(i) + 0.5) / 28.0);
            float a = float(i) * 2.39996;
            vec2 uv = vUv + vec2(cos(a), sin(a)) * r * c0 * uMaxPx * uTexel;
            float cs = coc(viewZ(uv));
            // Ein Punkt zählt nur, wenn er selbst so unscharf ist, dass er bis hierher streut
            // (scharfe Dinge im Hintergrund verschmieren nicht in unscharfe davor)
            float w = clamp((cs * uMaxPx) / (r * c0 * uMaxPx + 0.5), 0.0, 1.0);
            sum += texture2D(tColor, uv).rgb * w;
            wsum += w;
          }
        }
        gl_FragColor = vec4(sum / wsum, 1.0);
      }
    `,
  })

// Bewegungsunschärfe beim Vorwärtsflug: radial vom Fluchtpunkt weg, zum Rand hin stärker
const motionMaterial = () =>
  new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tColor: { value: null },
      uCenter: { value: new THREE.Vector2(0.5, 0.3) },
      uAspect: { value: 1 },
      uStrength: { value: MOTION_BLUR },
    },
    vertexShader: fullscreenVertex,
    fragmentShader: /* glsl */ `
      uniform sampler2D tColor;
      uniform vec2 uCenter;
      uniform float uAspect, uStrength;
      varying vec2 vUv;
      void main() {
        vec2 dir = vUv - uCenter;
        float dist = length(dir * vec2(uAspect, 1.0));
        float amount = uStrength * smoothstep(0.15, 0.9, dist);
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 12; i++) {
          float t = float(i) / 11.0;
          sum += texture2D(tColor, vUv - dir * t * amount).rgb;
        }
        gl_FragColor = vec4(sum / 12.0, 1.0);
      }
    `,
  })

function track(obj) {
  obj.traverse((o) => {
    if (o.geometry) disposables.push(o.geometry)
    if (o.material) disposables.push(o.material)
  })
  return obj
}

onMounted(() => {
  const el = host.value
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    })
  } catch {
    return // Ohne WebGL bleibt der CSS-Himmel stehen
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setClearColor(0x000000, 0)
  el.appendChild(renderer.domElement)

  scene = new THREE.Scene()
  scene.background = skyTexture()
  disposables.push(scene.background)
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 700)
  camera.position.set(0, 2, 0)
  camera.lookAt(0, 30, -100)

  const stars = track(starField())
  scene.add(stars)

  const glow = track(new THREE.Mesh(new THREE.PlaneGeometry(520, 520), glowMaterial()))
  glow.position.set(0, 225, -440)
  scene.add(glow)

  const sun = track(new THREE.Mesh(new THREE.PlaneGeometry(275, 275), sunMaterial()))
  sun.position.set(0, 225, -430)
  scene.add(sun)

  // Heller Dunst am Ende der Schlucht (wird von nahen Bergen verdeckt)
  const haze = track(
    new THREE.Mesh(new THREE.PlaneGeometry(150, 70), glowMaterial('#8fd0ff', '#b06bff', 1.1, 1.6)),
  )
  haze.position.set(0, 4, -260)
  scene.add(haze)

  // Boden fein unterteilt, damit er sich sauber um die Kurven biegt; wandert mit der Kamera (in 2-m-Schritten)
  const floor = track(new THREE.Mesh(new THREE.PlaneGeometry(130, 640, 26, 220), floorMaterial()))
  floor.rotation.x = -Math.PI / 2
  floor.frustumCulled = false
  scene.add(floor)

  const canyonGeo = canyonGeometry()
  const canyonMat = mountainMaterial()
  const grid = canyonGeo.userData.grid
  const gridOf = canyonGeo.userData.gridOf
  const nGrid = grid.length / 4
  disposables.push(canyonGeo, canyonMat)
  const pieces = []
  for (let i = 0; i < PIECES; i++) {
    // Jedes Stück eigene Kopie: Anziehung/Färbung sind je Stück verschieden
    const geo = canyonGeo.clone()
    const n = geo.attributes.position.count
    geo.setAttribute(
      'aPull',
      new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage),
    )
    geo.setAttribute(
      'aGlow',
      new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage),
    )
    disposables.push(geo)
    // Eigenes Material je Stück (gleicher Shader, gemeinsame Uniforms), nur uRise ist je Stück verschieden
    const mat = canyonMat.clone()
    mat.uniforms = { ...canyonMat.uniforms, uRise: { value: 1 } }
    disposables.push(mat)
    const m = new THREE.Mesh(geo, mat)
    m.userData = {
      pull: new Float32Array(nGrid),
      glow: new Float32Array(nGrid),
      world: new Float32Array(nGrid * 3),
      rise: 1,
    }
    m.position.z = -i * PIECE + 20
    m.frustumCulled = false // wird erst im Shader auf die Kurve gebogen
    scene.add(m)
    pieces.push(m)
  }

  const sparks = track(sparkField(SPARKS))
  scene.add(sparks)

  let chase = null
  let disposed = false
  import('./menu/chase.js')
    .then(({ createChase }) => {
      if (disposed) return
      chase = createChase(scene, { srgbOut: SRGB_OUT, fog: FOG, startS: camS + 13 })
      chase.setPixelScale(sparks.material.uniforms.uScale.value)
      disposeChase = () => chase.dispose()
    })
    .catch(() => {}) // ohne Verfolgung läuft der Hintergrund weiter
  disposeFlag = () => (disposed = true)

  // ---------- Nachbearbeitung: Szene mit Tiefe in einen Puffer, dann Tiefenschärfe, dann Bewegungsunschärfe ----------
  const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: 4,
    depthTexture: new THREE.DepthTexture(1, 1),
  })
  const dofTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  const dof = dofMaterial()
  const motion = motionMaterial()
  dof.uniforms.tColor.value = sceneTarget.texture
  dof.uniforms.tDepth.value = sceneTarget.depthTexture
  dof.uniforms.uNear.value = camera.near
  dof.uniforms.uFar.value = camera.far
  motion.uniforms.tColor.value = dofTarget.texture
  const postScene = new THREE.Scene()
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dof)
  quad.frustumCulled = false
  postScene.add(quad)
  disposables.push(sceneTarget, sceneTarget.depthTexture, dofTarget, dof, motion, quad.geometry)

  const vanish = new THREE.Vector3()
  const renderFrame = () => {
    renderer.setRenderTarget(sceneTarget)
    renderer.render(scene, camera)
    quad.material = dof
    renderer.setRenderTarget(dofTarget)
    renderer.render(postScene, postCamera)
    // Fluchtpunkt der Flugrichtung auf dem Bildschirm (Mitte der Bewegungsunschärfe)
    const slope = pathSlope(camS)
    vanish
      .set(camera.position.x + slope * 1000, camera.position.y, camera.position.z - 1000)
      .project(camera)
    motion.uniforms.uCenter.value.set(vanish.x * 0.5 + 0.5, vanish.y * 0.5 + 0.5)
    quad.material = motion
    renderer.setRenderTarget(null)
    renderer.render(postScene, postCamera)
  }

  const resize = () => {
    const w = el.clientWidth
    const h = el.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const pr = renderer.getPixelRatio()
    stars.material.uniforms.uScale.value = pr
    sceneTarget.setSize(Math.round(w * pr), Math.round(h * pr))
    dofTarget.setSize(Math.round(w * pr), Math.round(h * pr))
    dof.uniforms.uTexel.value.set(1 / (w * pr), 1 / (h * pr))
    dof.uniforms.uMaxPx.value = MAX_BLUR_PX * pr
    motion.uniforms.uAspect.value = w / h
    // Partikelgröße in Welteinheiten → Pixel
    sparks.material.uniforms.uScale.value =
      (h * pr) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))
    chase?.setPixelScale(sparks.material.uniforms.uScale.value)
  }
  ro = new ResizeObserver(resize)
  ro.observe(el)
  resize()

  // Gelegentlicher VHS-Riss in der Sonne
  const scheduleGlitch = () => {
    glitchTimer = setTimeout(
      () => {
        sun.material.uniforms.uBand.value = 0.2 + Math.random() * 0.75
        sun.material.uniforms.uGlitch.value = Math.random() < 0.5 ? 1 : -1
        glitchTimer = setTimeout(
          () => {
            sun.material.uniforms.uGlitch.value = 0
            scheduleGlitch()
          },
          90 + Math.random() * 160,
        )
      },
      1500 + Math.random() * 3500,
    )
  }

  // Mauszeiger in Bildschirmkoordinaten (-1..1); die Komponente selbst lässt Klicks durch, darum am Fenster lauschen
  const mouseTarget = new THREE.Vector2()
  let mouseInside = false
  onPointerMove = (e) => {
    const r = el.getBoundingClientRect()
    mouseInside =
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
    mouseTarget.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -(((e.clientY - r.top) / r.height) * 2 - 1),
    )
  }
  onPointerLeave = () => (mouseInside = false)
  window.addEventListener('pointermove', onPointerMove)
  document.documentElement.addEventListener('pointerleave', onPointerLeave)

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const clock = new THREE.Clock()
  const rawBands = new Float32Array(BAND_COUNT)
  const bands = canyonMat.uniforms.uBands.value
  const mouse = new THREE.Vector2()
  const raycaster = new THREE.Raycaster()

  // Drohnenkamera
  let camS = 0
  let camV = CRUISE
  let camU = 0
  let camUV = 0
  let lookU = 0
  let lookUV = 0
  let mouseStrength = 0
  let gameBlend = 0
  let lastDash = 0
  let dashKick = 0

  // ---------- Minispiel: Ablauf, Eingabe, Lebensbalken ----------
  let introT = 0
  let input = null
  let inputLoading = false
  function updateGame(dt) {
    const mode = chaseGame.mode
    if (mode === 'intro') {
      introT += dt
      if (introT > INTRO_TIME) {
        chaseGame.mode = 'countdown'
        chaseGame.countdown = 3
      }
    } else introT = 0
    if (mode === 'countdown') {
      chaseGame.countdown = Math.max(0, chaseGame.countdown - dt)
      if (chaseGame.countdown <= 0) chaseGame.mode = 'play'
    }
    // Tastatur/Controller nur während des Spiels (Eingabe von OMGO RACING, Tastenbelegung aus dessen Einstellungen)
    if (mode !== 'menu' && !input && !inputLoading) {
      inputLoading = true
      import('./games/omgo-racing/client/input.js').then(({ createInput }) => {
        inputLoading = false
        if (disposed || chaseGame.mode === 'menu') return
        input = createInput(window, { onDevice: (d) => (chaseGame.device = d) })
        chase?.setInput(input, (k) => input?.rumble(k, k * 0.6, 120 + k * 200))
      })
    } else if (mode === 'menu' && input) {
      input.dispose()
      input = null
      chase?.setInput(null, null)
    }
    if (input && chase) chase.setInput(input, (k) => input?.rumble(k, k * 0.6, 120 + k * 200))
    updateBars()
  }
  disposeInput = () => input?.dispose()

  const barEls = new Map()
  const barPos = new THREE.Vector3()
  function updateBars() {
    const show = chase && chaseGame.mode !== 'menu' && chaseGame.mode !== 'intro'
    const box = bars.value
    if (!box) return
    const w = box.clientWidth
    const h = box.clientHeight
    const alive = new Set()
    if (show) {
      for (const car of chase.cars) {
        alive.add(car)
        let el = barEls.get(car)
        if (!el) {
          el = document.createElement('div')
          el.className = 'synth__bar' + (car === chase.player ? ' synth__bar--player' : '')
          el.innerHTML = '<i></i>'
          box.appendChild(el)
          barEls.set(car, el)
        }
        barPos.set(car.rx, 2.3, car.rz).project(camera)
        const visible =
          barPos.z < 1 && Math.abs(barPos.x) < 1.2 && Math.abs(barPos.y) < 1.2 && car.wreckT <= 0
        el.style.opacity = visible ? '1' : '0'
        if (!visible) continue
        el.style.transform = `translate(${((barPos.x + 1) / 2) * w}px, ${((1 - barPos.y) / 2) * h}px) translate(-50%, -100%)`
        el.firstChild.style.width = `${Math.max(0, (car.hp / car.hpMax) * 100)}%`
        el.classList.toggle('synth__bar--low', car.hp / car.hpMax < 0.35)
      }
    }
    for (const [car, el] of barEls)
      if (!alive.has(car)) {
        el.remove()
        barEls.delete(car)
      }
  }
  let bank = 0
  let camLift = 0 // Ausweichen nach oben, wenn ein Auto der Kamera zu nahe kommt
  let fallbackS = 0
  const focus = { sRear: 0, sLead: 20, u: 0, uRear: 0, uLead: 0, v: CRUISE }
  const camPos = {}
  const lookAt = {}
  const hazePos = {}

  // Partikel: aus Gipfeln in der Maske der Maus ausstoßen (an der gezogenen Position), aufsteigen und mitfliegen
  const sp = sparks.userData
  const spPos = sp.pos.array
  const spLife = sp.life.array
  const spSize = sp.size.array
  // Anziehung je Gitterpunkt: Ziel aus Abstand zum Sichtstrahl (weicher Grundzug + Zacken zur nächsten Zacke),
  // dann zeitlich geglättet – so gleiten die Berge beim Kommen und Gehen des Zeigers statt zu springen
  const bp = {}
  const updateMagnet = (dt, o, d, strength) => {
    // Weltlage aller Gitterpunkte (gebogen) und nächste Zacke zum Zeiger
    let minAng = Infinity
    for (const m of pieces) {
      const w = m.userData.world
      const mz = m.position.z
      for (let g = 0; g < nGrid; g++) {
        bend(grid[g * 4], grid[g * 4 + 1], -(grid[g * 4 + 2] + mz), bp)
        w[g * 3] = bp.x
        w[g * 3 + 1] = bp.y
        w[g * 3 + 2] = bp.z
        if (!grid[g * 4 + 3]) continue
        const rx = bp.x - o.x
        const ry = bp.y - o.y
        const rz = bp.z - o.z
        const along = rx * d.x + ry * d.y + rz * d.z
        if (along <= 1 || along > MAGNET_FAR * 0.85) continue // nur vordere Zacken
        const ang = Math.sqrt(Math.max(0, rx * rx + ry * ry + rz * rz - along * along)) / along
        if (ang < minAng) minAng = ang
      }
    }
    if (minAng === Infinity) minAng = 10
    const magnet = MAGNET_MAX / (1 + minAng / MAGNET_RANGE) // je näher der Zeiger an der nächsten Zacke, desto stärker
    const up = 1 - Math.exp(-dt * MAGNET_ATTACK)
    const down = 1 - Math.exp(-dt * MAGNET_RELEASE)

    for (const m of pieces) {
      const { world: w, pull, glow } = m.userData
      for (let g = 0; g < nGrid; g++) {
        let target = 0
        let glowT = 0
        const lift = grid[g * 4 + 1]
        if (strength > 0.001 && lift > 0) {
          const rx = w[g * 3] - o.x
          const ry = w[g * 3 + 1] - o.y
          const rz = w[g * 3 + 2] - o.z
          const along = rx * d.x + ry * d.y + rz * d.z
          if (along > 1) {
            const ang = Math.sqrt(Math.max(0, rx * rx + ry * ry + rz * rz - along * along)) / along
            const front = 1 - THREE.MathUtils.smoothstep(along, MAGNET_NEAR, MAGNET_FAR)
            const tip = THREE.MathUtils.smoothstep(lift, 0.3, 10)
            const soft = SOFT_PULL * maskFalloff(ang / SOFT_RADIUS) * tip
            const reach =
              grid[g * 4 + 3] * magnet * maskFalloff(Math.max(ang - minAng, 0) / SPIKE_SPREAD)
            const area = maskFalloff(ang / GLOW_RADIUS)
            target = Math.min(Math.max(soft, reach), 0.98) * front * strength
            glowT = Math.min(1, Math.max(area, reach) * front * strength)
          }
        }
        pull[g] += (target - pull[g]) * (target > pull[g] ? up : down)
        glow[g] += (glowT - glow[g]) * (glowT > glow[g] ? up : down)
      }
      // auf die Ecken verteilen
      const aPull = m.geometry.attributes.aPull
      const aGlow = m.geometry.attributes.aGlow
      const pa = aPull.array
      const ga = aGlow.array
      for (let v = 0; v < gridOf.length; v++) {
        pa[v] = pull[gridOf[v]]
        ga[v] = glow[gridOf[v]]
      }
      aPull.needsUpdate = true
      aGlow.needsUpdate = true
    }
  }

  const updateSparks = (dt, o, d, strength) => {
    if (strength > 0.05) {
      for (const m of pieces) {
        const { world: w, pull, glow } = m.userData
        for (let g = 0; g < nGrid; g++) {
          const py = w[g * 3 + 1]
          const mask = glow[g]
          if (py < 2 || mask < 0.15 || Math.random() > mask * EMIT_RATE * dt) continue
          const px = w[g * 3]
          const pz = w[g * 3 + 2]
          const along = (px - o.x) * d.x + (py - o.y) * d.y + (pz - o.z) * d.z
          if (along <= 2) continue
          const cx = o.x + d.x * along - px
          const cy = o.y + d.y * along - py
          const cz = o.z + d.z * along - pz
          const len = Math.hypot(cx, cy, cz) || 1
          // Startpunkt an der gezogenen Stelle (wie im Shader, ohne Musik-Wackeln)
          const f = pull[g]
          const k = sp.next
          sp.next = (k + 1) % SPARKS
          spPos[k * 3] = px + cx * f + (Math.random() - 0.5) * 0.8
          spPos[k * 3 + 1] = py + cy * f + Math.random() * 0.5
          spPos[k * 3 + 2] = pz + cz * f + (Math.random() - 0.5) * 0.8
          // Aufsteigen, leicht zum Zeiger hin, etwas Streuung
          sp.vel[k * 3] = (Math.random() - 0.5) * 2.5 + (cx / len) * 1.5
          sp.vel[k * 3 + 1] = 1.5 + Math.random() * 3 + (cy / len) * 1.5
          sp.vel[k * 3 + 2] = (Math.random() - 0.5) * 2.5 + (cz / len) * 1.5
          spLife[k] = 1
          sp.decay[k] = 1 / (0.9 + Math.random() * 1.1)
          spSize[k] = 0.6 + Math.random() * 0.8
        }
      }
    }
    // Bewegen und altern
    const drag = 1 - dt * 0.8
    for (let k = 0; k < SPARKS; k++) {
      if (spLife[k] <= 0) continue
      spLife[k] = Math.max(0, spLife[k] - sp.decay[k] * dt)
      sp.vel[k * 3] *= drag
      sp.vel[k * 3 + 1] = sp.vel[k * 3 + 1] * drag + dt * 0.6
      sp.vel[k * 3 + 2] *= drag
      spPos[k * 3] += sp.vel[k * 3] * dt
      spPos[k * 3 + 1] += sp.vel[k * 3 + 1] * dt
      spPos[k * 3 + 2] += sp.vel[k * 3 + 2] * dt
    }
    sp.pos.needsUpdate = true
    sp.life.needsUpdate = true
    sp.size.needsUpdate = true
  }

  const render = () => {
    const dt = Math.min(clock.getDelta(), 0.1)
    const t = clock.elapsedTime
    // Verfolgungsjagd (Rig-Physik) bzw. bis sie geladen ist ein ruhiger Flug
    if (chase) chase.update(dt)
    if (chase) chase.focus(focus)
    else {
      fallbackS += CRUISE * dt
      focus.sRear = fallbackS
      focus.sLead = fallbackS + CHASE_SPAN
      focus.u = focus.uRear = focus.uLead = 0
      focus.v = CRUISE
    }

    // Drohne: knapp über dem Boden hinter der Jagd. Verankert am Gangster-Auto (springt nie, anders als "das
    // hinterste Auto", das beim Überholen oder Neueinsetzen wechselt) und über gedämpfte Federn geführt:
    // Tempo, Spur und Blick gleiten wie bei einer echten Drohne.
    updateGame(dt)
    gameBlend += ((chaseGame.mode !== 'menu' ? 1 : 0) - gameBlend) * (1 - Math.exp(-dt * 1.6))
    const gb = gameBlend
    const mix = (a, b) => a + (b - a) * gb
    const camTarget = focus.sLead - mix(CHASE_SPAN + DRONE_BEHIND, GAME_BEHIND)
    if (Math.abs(camTarget - camS) > 150) {
      camS = camTarget // nur beim allerersten Start
      camV = focus.v
    }
    const w = mix(1.6, 2.4) // Federfrequenz Weg (1/s)
    camV += (w * w * (camTarget - camS) + 2 * w * (focus.v - camV)) * dt
    camS += camV * dt
    // Im Spiel nie am Auto vorbeifliegen (bremst es durch einen Rammstoß abrupt) und nie weit zurückfallen.
    // Die Federn sorgen für die Dynamik, die Grenzen halten das Auto immer nah im Bild. Beim Übergang aus dem
    // Menü (gb steigt) ziehen sich die Grenzen weich zusammen, statt die Kamera springen zu lassen.
    const slack = 1 - gb // 0 im Spiel, 1 im Menü
    if (gb > 0.5) {
      const near = focus.sLead - GAME_NEAR
      if (camS > near) {
        camS = near
        camV = Math.min(camV, focus.v)
      }
    }
    if (gb > 0) {
      const far = focus.sLead - (GAME_FAR + slack * 40)
      if (camS < far) {
        camS = far
        camV = Math.max(camV, focus.v)
      }
    }
    const wu = mix(1.2, 2.6) // Feder seitlich
    camUV += (wu * wu * (mix(focus.u * 0.8, focus.uLead * 0.85) - camU) - 2 * wu * camUV) * dt
    camU += camUV * dt
    const wl = mix(1.4, 2.4) // Feder Blickrichtung
    lookUV +=
      (wl * wl * (mix(focus.uLead * 0.6 + camU * 0.4, focus.uLead) - lookU) - 2 * wl * lookUV) * dt
    lookU += lookUV * dt
    // Seitlich nie zu weit vom Spielerauto weg: Kamera und Blickpunkt hängen höchstens ein Stück hinterher
    if (gb > 0) {
      const camMax = GAME_SIDE + slack * 30
      const lookMax = GAME_LOOK_SIDE + slack * 30
      const du = camU - focus.uLead
      if (Math.abs(du) > camMax) {
        camU = focus.uLead + Math.sign(du) * camMax
        if (camUV * du > 0) camUV = 0
      }
      const dl = lookU - focus.uLead
      if (Math.abs(dl) > lookMax) {
        lookU = focus.uLead + Math.sign(dl) * lookMax
        if (lookUV * dl > 0) lookUV = 0
      }
    }
    const speedK = Math.min(1, focus.v / 45)
    const shake = speedK * DRONE_SHAKE
    const shakeX = (Math.sin(t * 13.1) + Math.sin(t * 23.7) * 0.6) * shake
    const shakeY = (Math.sin(t * 17.3) + Math.sin(t * 29.1) * 0.5) * shake
    const camH = mix(DRONE_HEIGHT, GAME_HEIGHT)
    bend(
      camU + shakeX * (1 - gb * 0.6),
      camH + Math.sin(t * 1.7) * 0.12 * (1 - gb) + shakeY * (1 - gb * 0.6),
      camS,
      camPos,
    )
    // Nie durch ein Auto fliegen: Streifenwagen, die zurückfallen oder hinter der Kamera neu eingesetzt werden,
    // überholen die tief fliegende Drohne. Je näher ein Auto (Abstand zur Karosserie-Box), desto höher steigt sie
    // übers Dach – schnell hoch, langsam wieder runter.
    let liftTarget = 0
    if (chase) {
      for (const c of chase.cars) {
        const dx = camPos.x - c.rx
        const dz = camPos.z - c.rz
        const sy = Math.sin(c.ryaw)
        const cy = Math.cos(c.ryaw)
        const zl = dx * sy + dz * cy
        const xl = dx * cy - dz * sy
        const d = Math.max(Math.abs(xl) - c.hx, Math.abs(zl) - c.hz)
        const near = 1 - Math.min(1, Math.max(0, d / CAM_CLEAR_RANGE))
        if (near <= 0) continue
        const need = c.ry + CAM_CLEAR_HEIGHT - camPos.y
        liftTarget = Math.max(liftTarget, need * near * near * (3 - 2 * near))
      }
    }
    camLift += (liftTarget - camLift) * (1 - Math.exp(-dt * (liftTarget > camLift ? 14 : 2.5)))
    camPos.y += Math.max(0, camLift)
    camera.position.set(camPos.x, camPos.y, camPos.z)
    // Blick nach oben geneigt: Horizont und Autos im unteren Bilddrittel unter dem Karussell, Himmel und Sonne darüber
    bend(lookU, camH + 40 * mix(DRONE_PITCH, GAME_PITCH), camS + 40, lookAt)
    camera.up.set(0, 1, 0)
    camera.lookAt(lookAt.x, lookAt.y, lookAt.z)
    const bankTarget = Math.max(
      -0.24,
      Math.min(0.24, pathCurvature(camS + 15) * focus.v * focus.v * 0.0065),
    )
    bank += (bankTarget - bank) * (1 - Math.exp(-dt * 3))
    camera.rotateZ(bank + Math.sin(t * 19.3) * shake * 0.04)
    // Dash: kurzer Ruck im Bildwinkel; Nitro: deutlich weiter
    if (chaseGame.dash !== lastDash) {
      lastDash = chaseGame.dash
      dashKick = 1
    }
    dashKick = Math.max(0, dashKick - dt * 3)
    // Im Spiel etwas weniger Weitwinkel, sonst wirkt das Spielerauto bei Tempo/Nitro weit weg
    const fov = 62 + speedK * mix(12, 8) + (chaseGame.nitro ? mix(12, 8) : 0) + dashKick * 7
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 2))
      camera.updateProjectionMatrix()
    }

    // Schärfe auf den Autos, Hintergrund stark unscharf
    const focusDist = Math.max(8, focus.sLead - mix(CHASE_SPAN, 0) - camS + mix(5, 0))
    // im Spiel weniger Bewegungsunschärfe, damit man die Strecke sieht
    if (!reduced)
      motion.uniforms.uStrength.value =
        MOTION_BLUR * (1 - gb * 0.5 + (chaseGame.nitro ? 0.6 : 0) + dashKick * 0.5)
    dof.uniforms.uFocus.value += (focusDist - dof.uniforms.uFocus.value) * (1 - Math.exp(-dt * 3))

    // Himmel bleibt in fester Richtung, Dunst am Ende der Schlucht
    sun.position.set(camPos.x, camPos.y + 250, camPos.z - 430)
    glow.position.set(camPos.x, camPos.y + 250, camPos.z - 440)
    stars.position.set(camPos.x, camPos.y, camPos.z)
    bend(0, 4, camS + 260, hazePos)
    haze.position.set(hazePos.x, hazePos.y, hazePos.z)
    haze.quaternion.copy(camera.quaternion)

    // Bergstücke hinter der Kamera nach vorn setzen, Boden mitnehmen
    // und dort innerhalb von RISE_TIME aus dem Boden wachsen lassen
    for (const m of pieces) {
      if (-m.position.z + PIECE < camS - 30) {
        m.position.z -= PIECES * PIECE
        m.userData.rise = 0
      }
      if (m.userData.rise < 1) {
        m.userData.rise = Math.min(1, m.userData.rise + dt / RISE_TIME)
        const k = m.userData.rise
        m.material.uniforms.uRise.value = 1 - Math.pow(1 - k, 4) // schnell raus, am Ende lang und weich auslaufen
      }
    }
    floor.position.z = -(Math.floor(camS / 2) * 2 + 300)

    // Kurve wiederholt sich: alles gemeinsam zurücksetzen, damit die Zahlen klein bleiben
    if (camS > PERIOD) {
      const ds = -PERIOD
      camS += ds
      fallbackS += ds
      for (const m of pieces) m.position.z -= ds
      for (let k = 0; k < SPARKS; k++) spPos[k * 3 + 2] -= ds
      chase?.shift(ds)
    }

    // Musik: schnell ansteigen, langsam abklingen
    readBands(rawBands)
    for (let i = 0; i < BAND_COUNT; i++) {
      const k = rawBands[i] > bands[i] ? 0.55 : 1 - Math.exp(-dt * 4)
      bands[i] += (rawBands[i] - bands[i]) * k
    }
    floor.material.uniforms.uPulse.value = (bands[0] + bands[1]) * 0.5
    canyonMat.uniforms.uTime.value = t

    // Maus: weich folgen, beim Verlassen sanft loslassen
    const follow = 1 - Math.exp(-dt * 6)
    mouse.lerp(mouseTarget, follow)
    mouseStrength += ((mouseInside ? 1 : 0) - mouseStrength) * (1 - Math.exp(-dt * 2))
    sun.material.uniforms.uTime.value = t
    stars.material.uniforms.uTime.value = t
    // Sichtstrahl durch den (geglätteten) Mauszeiger für den Shader
    camera.updateMatrixWorld()
    raycaster.setFromCamera(mouse, camera)
    const o = raycaster.ray.origin
    const d = raycaster.ray.direction
    canyonMat.uniforms.uRayOrigin.value.copy(o)
    canyonMat.uniforms.uRayDir.value.copy(d)

    updateMagnet(dt, o, d, mouseStrength)
    updateSparks(dt, o, d, mouseStrength)
    renderFrame()
    frame = requestAnimationFrame(render)
  }

  if (reduced) {
    motion.uniforms.uStrength.value = 0
    bend(0, 6.2, 0, camPos)
    camera.position.set(camPos.x, camPos.y, camPos.z)
    bend(0, 8.5, 75, lookAt)
    camera.lookAt(lookAt.x, lookAt.y, lookAt.z)
    renderFrame()
  } else {
    scheduleGlitch()
    render()
  }
})

onBeforeUnmount(() => {
  disposeFlag?.()
  disposeInput?.()
  disposeChase?.()
  window.removeEventListener('pointermove', onPointerMove)
  document.documentElement.removeEventListener('pointerleave', onPointerLeave)
  cancelAnimationFrame(frame)
  clearTimeout(glitchTimer)
  ro?.disconnect()
  for (const d of disposables) d.dispose()
  renderer?.dispose()
  renderer?.domElement.remove()
})
</script>

<template>
  <div ref="host" class="synth" aria-hidden="true">
    <!-- Lebensbalken über den Autos (Minispiel) -->
    <div ref="bars" class="synth__bars" />
    <!-- VHS-Störstreifen -->
    <div class="synth__noise">
      <i
        v-for="(s, n) in NOISE"
        :key="n"
        :style="{ '--n': n + 1, left: s[0] + '%', top: s[1] + '%' }"
      />
    </div>
  </div>
</template>

<style scoped>
.synth {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  background:
    radial-gradient(ellipse 60% 40% at 50% 62%, rgba(255, 60, 170, 0.35), transparent 70%),
    linear-gradient(180deg, #160a4a 0%, #2a0f66 40%, #3c147a 70%, #5a1a86 100%);
}

.synth :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}

/* Unten leicht abdunkeln, damit Titel und Highscore lesbar bleiben */
.synth::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(5, 2, 15, 0.35),
    transparent 22%,
    transparent 60%,
    rgba(5, 2, 15, 0.55)
  );
}

.synth__bars {
  position: absolute;
  inset: 0;
  z-index: 2;
  overflow: hidden;
  pointer-events: none;
}

.synth__bars :deep(.synth__bar) {
  position: absolute;
  left: 0;
  top: 0;
  width: 54px;
  height: 6px;
  padding: 1px;
  border: 1px solid rgba(255, 255, 255, 0.55);
  border-radius: 2px;
  background: rgba(5, 2, 15, 0.7);
  box-shadow: 0 0 6px rgba(255, 40, 70, 0.5);
  transition: opacity 0.2s;
}

.synth__bars :deep(.synth__bar i) {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #ff2846, #ff6a3d);
  transition: width 0.25s;
}

.synth__bars :deep(.synth__bar--player) {
  width: 70px;
  box-shadow: 0 0 8px rgba(61, 255, 180, 0.6);
}

.synth__bars :deep(.synth__bar--player i) {
  background: linear-gradient(90deg, #39f5b0, #2fd3ff);
}

.synth__bars :deep(.synth__bar--low i) {
  animation: synth-bar-low 0.5s steps(2) infinite;
}

@keyframes synth-bar-low {
  50% {
    opacity: 0.35;
  }
}

.synth__noise i {
  position: absolute;
  width: calc(20px + var(--n) * 9px);
  height: 1px;
  background: rgba(255, 255, 255, 0.75);
  box-shadow: 0 0 4px rgba(180, 220, 255, 0.8);
  opacity: 0;
  animation: synth-noise calc(2.3s + var(--n) * 0.7s) steps(1) infinite;
  animation-delay: calc(var(--n) * -0.9s);
}

@keyframes synth-noise {
  0%,
  100% {
    opacity: 0;
  }
  8% {
    opacity: 0.8;
    transform: translateX(0);
  }
  11% {
    opacity: 0.5;
    transform: translateX(-30px);
  }
  14% {
    opacity: 0;
  }
  52% {
    opacity: 0.6;
    transform: translateX(15px) translateY(12px);
  }
  54% {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .synth__noise {
    display: none;
  }
}
</style>
