// OMGO SLICE: Fruchtsorten – Form (Voxelmodell) und Aussehen (prozedurale PBR-Shader).
//
// Jede Frucht besteht aus Mikro-Voxeln (voxels.js): durchgehend gefüllt, mit Stiel und Blättern aus Voxeln.
// Die Shader färben jede Würfelfläche flach nach der Lage ihres Voxels in der ganzen Frucht ("rest") und
// seiner Tiefe unter der Schale ("depth"). Deshalb passt das Innere an jeder Schnittstelle: Schale, weißer
// Rand, Fruchtfleisch, Segmente, Kerne und Kerngehäuse erscheinen als klare Voxel. Dunkle Kanten und eine
// leichte Fase pro Würfel geben den Voxel-Look.
//
// Look wie im Werbebanner: kräftige, satte Farben, grobe Voxel mit heller Fase statt schwarzer Gitterlinien,
// drei Helligkeitsstufen pro Würfel (Pixel-Art statt Rauschen) und ein bläuliches Randlicht vom Himmel.
//
// Basis ist MeshPhysicalMaterial (PBR, Schatten, Umgebungslicht). Per onBeforeCompile kommen Farbe,
// Rauheit, Relief (Fase aus Bildschirm-Ableitungen), Klarlack (nasses Fruchtfleisch) und Sheen (Flaum bei
// Kiwi und Pfirsich) aus dem Fruchtshader; die Verformung kommt aus dem Softbody-Gitter.
import * as THREE from 'three'
import { buildVoxelModel } from './voxels.js'
import { LATTICE_PARS, createLatticeTexture, writeLatticeTexture } from '../../../../shared/softbody/latticeShader.js'

export { createLatticeTexture, writeLatticeTexture }

const apple = (d) => {
  const top = Math.exp(-(1 - d.y) / 0.045)
  const bottom = Math.exp(-(1 + d.y) / 0.05)
  const lobes = 0.025 * Math.cos(5 * Math.atan2(d.z, d.x)) * Math.max(0, -d.y)
  return (1 + 0.07 * d.y) * (1 - 0.28 * top - 0.12 * bottom) + lobes
}
const lemon = (d) => 1 + 0.32 * Math.pow(Math.abs(d.x), 14)
const peach = (d) => {
  const ang = Math.atan2(d.z, d.x)
  const groove = Math.exp(-(ang * ang) / 0.015) * (1 - d.y * d.y)
  return (1 - 0.07 * groove) * (1 - 0.1 * Math.exp(-(1 - d.y) / 0.05)) + 0.06 * Math.exp(-(1 + d.y) / 0.08)
}

/**
 * radii   Halbachsen in Welteinheiten
 * voxel   Kantenlänge eines Voxels (≈ 9 Voxel über die Frucht – grob wie im Werbebanner; die Melone ≈ 11,
 *         damit Schale und weißer Rand schmal bleiben und das rote Fruchtfleisch überwiegt)
 * juice   Saftfarbe (für Tropfen und Flecken)
 * sheen   Flaum (Charlie-Sheen; bei Voxeln aus, weil die vielen schrägen Würfelflächen sonst weißlich wirken)
 */
export const FRUITS = {
  melon: { radii: [0.86, 0.7, 0.7], voxel: 0.155, juice: 0xc8102a, shape: null, sheen: 0, mist: 1.6 },
  orange: { radii: [0.42, 0.4, 0.42], voxel: 0.093, juice: 0xff8c10, shape: null, sheen: 0, mist: 1 },
  apple: { radii: [0.41, 0.39, 0.41], voxel: 0.091, juice: 0xf3e9b0, shape: apple, sheen: 0, mist: 0.7 },
  kiwi: { radii: [0.34, 0.27, 0.28], voxel: 0.08, juice: 0x86cc22, shape: null, sheen: 0, mist: 0.9 },
  lemon: { radii: [0.4, 0.29, 0.29], voxel: 0.089, juice: 0xffe640, shape: lemon, sheen: 0, mist: 1 },
  peach: { radii: [0.41, 0.41, 0.4], voxel: 0.091, juice: 0xffa040, shape: peach, sheen: 0, mist: 0.9 },
}

/** Liegt ein Punkt (lokaler Raum der ganzen Frucht) im Inneren? */
export function insideFruit(id) {
  const def = FRUITS[id]
  const [a, b, c] = def.radii
  const d = new THREE.Vector3()
  return (x, y, z) => {
    d.set(x / a, y / b, z / c)
    const q = d.length()
    if (q < 1e-9) return true
    d.multiplyScalar(1 / q)
    return q <= (def.shape ? def.shape(d) : 1)
  }
}

const models = new Map()
/** Voxelmodell einer Sorte (einmal gebaut, danach geteilt). */
export function fruitModel(id) {
  if (!models.has(id)) models.set(id, buildVoxelModel(id, FRUITS[id], insideFruit(id)))
  return models.get(id)
}

/**
 * Weichheit des Fruchtfleischs (Softbody, softbody.js): Eigenfrequenz der Würfel in Hertz (niedrig = wabbelig),
 * Zug zur Gesamtform in Hertz, Dämpfung der Verformung pro Sekunde (niedrig = wabbelt länger nach).
 * Gilt für geschnittene Stücke – die dürfen richtig wabbeln.
 */
export const FIRMNESS = {
  melon: { frequency: 2.6, globalFrequency: 0.8, damping: 1.0 },
  orange: { frequency: 3, globalFrequency: 0.8, damping: 1.1 },
  apple: { frequency: 3.8, globalFrequency: 1, damping: 1.3 },
  kiwi: { frequency: 2.6, globalFrequency: 0.7, damping: 1.0 },
  lemon: { frequency: 3.2, globalFrequency: 0.9, damping: 1.1 },
  peach: { frequency: 2.3, globalFrequency: 0.7, damping: 0.9 },
}

/**
 * Ganze Früchte (vor dem ersten Schnitt): deutlich fester, schneller beruhigt und nur wenig verformbar –
 * sie sollen im Flug ihre Form halten, damit man sie gut treffen kann. Nach dem Schnitt übernehmen die
 * Hälften FIRMNESS.
 */
export const WHOLE_FIRMNESS = Object.fromEntries(
  Object.entries(FIRMNESS).map(([id, f]) => [id, {
    frequency: f.frequency * 2.2,
    globalFrequency: f.globalFrequency * 3,
    damping: f.damping * 3,
    strainLimit: 0.14,
  }]),
)

// ---------------------------------------------------------------------------------------------------
// Shader
// ---------------------------------------------------------------------------------------------------

const NOISE = /* glsl */ `
  varying vec3 vRest;
  varying float vInner;
  varying vec2 vFace;
  varying float vDepth;
  uniform vec3 uRadii;
  uniform float uVoxel;

  // Schichten unter der Schale folgen der Voxeltiefe: äußerste Lage = Schale, zweite = Rand/weiße Haut,
  // darunter bestimmt die Lage in der Frucht (Kerne, Kerngehäuse, Stein) – so entstehen klare Voxel-Ringe
  float layerQ(float qc) {
    if (vDepth < 0.5) return 0.995;
    if (vDepth < 1.5) return 0.9;
    return min(qc, 0.82);
  }

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }
  vec3 hash33(vec3 p3) {
    p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yxz + 33.33);
    return fract((p3.xxy + p3.yxx) * p3.zyx);
  }
  float vnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 4; i++) {
      s += a * vnoise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return s;
  }
  // Abstand zum nächsten Zellpunkt (x) und Zufallswert der Zelle (y)
  vec2 cells(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float best = 8.0;
    float id = 0.0;
    for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
    for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(float(x), float(y), float(z));
      vec3 o = hash33(i + g);
      vec3 r = g + o - f;
      float d = dot(r, r);
      if (d < best) { best = d; id = hash13(i + g + 7.31); }
    }
    return vec2(sqrt(best), id);
  }

  struct FruitSurf {
    vec3 color;
    float rough;
    float height; // Relief in Welteinheiten
    float clear;  // Klarlack (nass)
    float sheen;  // Flaum
  };

  FruitSurf stemSurface(vec3 p) {
    FruitSurf s = FruitSurf(vec3(0.5), 0.5, 0.0, 0.0, 0.0);
    s.color = mix(vec3(0.16, 0.07, 0.02), vec3(0.32, 0.17, 0.05), fbm(p * 60.0));
    s.rough = 0.75;
    s.height = fbm(vec3(p.x * 30.0, p.y * 200.0, p.z * 30.0)) * 0.004;
    s.clear = 0.0;
    s.sheen = 0.0;
    return s;
  }

  FruitSurf leafSurface(vec3 p) {
    FruitSurf s = FruitSurf(vec3(0.5), 0.5, 0.0, 0.0, 0.0);
    s.color = mix(vec3(0.05, 0.42, 0.03), vec3(0.2, 0.75, 0.05), hash13(floor(p * 97.0)));
    s.rough = 0.5;
    s.clear = 0.4;
    return s;
  }

  // Fruchtfleisch ist nass: geringe Rauheit plus etwas Klarlack (voller Klarlack spiegelt den hellen Himmel
  // und macht die satten Farben milchig)
  void wet(inout FruitSurf s, float amount) {
    s.rough = mix(s.rough, 0.18, amount);
    s.clear = amount * 0.45;
  }
`

const SURFACES = {
  melon: /* glsl */ `
  FruitSurf fruitSurface(vec3 p, float inner) {
    FruitSurf s = FruitSurf(vec3(0.5), 0.5, 0.0, 0.0, 0.0);
    s.sheen = 0.0;
    vec3 q3 = p / uRadii;
    float q = layerQ(length(q3));
    if (inner < 0.5) {
      float a = atan(p.z, p.y);
      float w = fbm(p * 3.0) * 2.2 + fbm(p * 9.0) * 0.6;
      float stripe = smoothstep(-0.3, 0.4, sin(a * 9.0 + w * 2.0 + p.x * 0.8));
      s.color = mix(vec3(0.2, 0.62, 0.05), vec3(0.025, 0.24, 0.03), stripe);
      s.color *= 0.85 + 0.3 * fbm(p * 18.0);
      float spot = smoothstep(0.45, 0.8, -q3.y * 0.7 - q3.z * 0.5 + (fbm(p * 2.2) - 0.5) * 0.6);
      s.color = mix(s.color, vec3(0.6, 0.62, 0.15), spot * 0.4);
      s.rough = 0.38 + 0.2 * spot;
      s.height = fbm(p * 30.0) * 0.003;
      s.clear = 0.25;
      return s;
    }
    float rind = smoothstep(0.955, 0.975, q);
    float white = smoothstep(0.84, 0.93, q);
    vec3 flesh = mix(vec3(0.92, 0.02, 0.05), vec3(1.0, 0.1, 0.14), fbm(p * 11.0));
    float grain = vnoise(p * 70.0);
    flesh *= 0.88 + 0.22 * grain;
    s.color = mix(flesh, vec3(0.92, 0.96, 0.72), white);
    s.color = mix(s.color, vec3(0.06, 0.42, 0.04), rind);
    s.height = grain * 0.0025;
    s.rough = 0.3;
    // Kerne in einer Schale um die Mitte, tropfenförmig nach außen ausgerichtet
    vec2 c = cells(p * vec3(8.0, 8.0, 8.0));
    float shell = smoothstep(0.3, 0.4, q) * (1.0 - smoothstep(0.7, 0.8, q));
    float seed = (1.0 - smoothstep(0.2, 0.26, c.x)) * step(0.45, c.y) * shell;
    s.color = mix(s.color, mix(vec3(0.01, 0.006, 0.004), vec3(0.12, 0.07, 0.03), smoothstep(0.1, 0.24, c.x)), seed);
    s.height += seed * 0.006;
    wet(s, 1.0 - rind);
    s.rough = mix(s.rough, 0.1, seed);
    return s;
  }`,

  // Zitrusfrüchte (Orange, Zitrone): Achse liegt nach dem Tausch immer in .y
  citrus: /* glsl */ `
  FruitSurf fruitSurface(vec3 p, float inner) {
    FruitSurf s = FruitSurf(vec3(0.5), 0.5, 0.0, 0.0, 0.0);
    s.sheen = 0.0;
    vec3 cp = CITRUS_AXIS(p);
    vec3 cr = CITRUS_AXIS(uRadii);
    float q = layerQ(length(cp / cr) / CITRUS_SHAPE(cp / cr));
    if (inner < 0.5) {
      vec2 c = cells(p * 70.0);
      float pore = smoothstep(0.05, 0.55, c.x);
      s.color = PEEL_COLOR * (0.9 + 0.2 * fbm(p * 7.0)) * (0.92 + 0.08 * pore);
      float pole = smoothstep(0.965, 0.995, abs(cp.y) / (cr.y * CITRUS_SHAPE(vec3(0.0, 1.0, 0.0))));
      s.color = mix(s.color, vec3(0.18, 0.2, 0.04), pole * 0.75);
      s.rough = 0.42;
      s.height = pore * 0.0035;
      s.clear = 0.35;
      return s;
    }
    float zest = smoothstep(0.94, 0.96, q);
    float pith = smoothstep(0.83, 0.88, q);
    float r = length(cp.xz) / cr.x;
    float a = atan(cp.z, cp.x);
    float n = SEGMENTS;
    float t = a / 6.2831853 * n + (fbm(p * 4.0) - 0.5) * 0.15;
    float m = min(fract(t), 1.0 - fract(t)) * 6.2831853 / n * r; // Abstand zur Trennhaut (relativ)
    float membrane = 1.0 - smoothstep(0.006, 0.018, m);
    float core = 1.0 - smoothstep(0.07, 0.11, r);
    float ves = vnoise(vec3(r * 26.0, fract(t) * 5.0, cp.y / cr.y * 9.0));
    vec3 flesh = mix(FLESH_DARK, FLESH_LIGHT, ves) * (0.85 + 0.25 * vnoise(p * 90.0));
    vec3 white = vec3(1.0, 0.94, 0.75);
    s.color = mix(flesh, white, max(max(membrane * 0.85, core), pith));
    s.color = mix(s.color, PEEL_COLOR * 0.9, zest);
    s.rough = 0.22;
    s.height = ves * 0.003 + membrane * 0.0015;
    wet(s, 1.0 - zest);
    return s;
  }`,

  apple: /* glsl */ `
  float appleShape(vec3 d) {
    float top = exp(-(1.0 - d.y) / 0.045);
    float bottom = exp(-(1.0 + d.y) / 0.05);
    float lobes = 0.025 * cos(5.0 * atan(d.z, d.x)) * max(0.0, -d.y);
    return (1.0 + 0.07 * d.y) * (1.0 - 0.28 * top - 0.12 * bottom) + lobes;
  }
  FruitSurf fruitSurface(vec3 p, float inner) {
    if (inner > 1.5) return stemSurface(p);
    FruitSurf s = FruitSurf(vec3(0.5), 0.5, 0.0, 0.0, 0.0);
    s.sheen = 0.0;
    vec3 d = normalize(p / uRadii);
    float q = layerQ(length(p / uRadii) / appleShape(d));
    vec2 dir = normalize(p.xz + 1e-5);
    if (inner < 0.5) {
      float streak = vnoise(vec3(dir * 16.0, p.y * 2.5));
      float blush = smoothstep(0.25, 0.75, fbm(p * 2.0) + d.y * 0.35 + 0.15);
      vec3 red = mix(vec3(0.6, 0.01, 0.02), vec3(0.9, 0.05, 0.04), streak);
      s.color = mix(vec3(0.75, 0.55, 0.04), red, blush * (0.7 + 0.3 * streak));
      vec2 c = cells(p * 45.0);
      s.color = mix(s.color, vec3(0.8, 0.7, 0.35), (1.0 - smoothstep(0.04, 0.09, c.x)) * 0.6);
      float cavity = exp(-(1.0 - d.y) / 0.06);
      s.color = mix(s.color, vec3(0.3, 0.25, 0.05), cavity * 0.7);
      s.rough = 0.32;
      s.height = fbm(p * 25.0) * 0.0015;
      s.clear = 0.8;
      return s;
    }
    float skin = smoothstep(0.975, 0.99, q);
    vec3 flesh = mix(vec3(0.85, 0.72, 0.3), vec3(0.98, 0.88, 0.45), fbm(p * 9.0));
    flesh = mix(flesh, vec3(0.6, 0.52, 0.16), smoothstep(0.7, 0.95, q) * 0.4);
    float r = length(p.xz) / uRadii.x;
    float a = atan(p.z, p.x);
    float star = 0.2 + 0.06 * cos(5.0 * a);
    float coreY = abs(p.y / uRadii.y);
    float core = (1.0 - smoothstep(star - 0.02, star, r)) * (1.0 - smoothstep(0.5, 0.6, coreY));
    float coreLine = core * smoothstep(star - 0.035, star - 0.015, r);
    s.color = mix(flesh, vec3(0.5, 0.48, 0.26), core * 0.7);
    s.color = mix(s.color, vec3(0.35, 0.3, 0.12), coreLine * 0.6);
    // fünf Kerne im Kerngehäuse
    float ak = floor(a / 1.2566371 + 0.5) * 1.2566371;
    vec3 sp = vec3(cos(ak) * 0.12 * uRadii.x, 0.03, sin(ak) * 0.12 * uRadii.x);
    vec3 e = (p - sp) / vec3(0.022, 0.045, 0.022);
    float seed = 1.0 - smoothstep(0.85, 1.0, length(e));
    s.color = mix(s.color, vec3(0.12, 0.05, 0.015), seed);
    s.color = mix(s.color, vec3(0.8, 0.03, 0.03), skin);
    s.rough = 0.3;
    s.height = vnoise(p * 60.0) * 0.0015 + seed * 0.004;
    wet(s, 1.0 - skin);
    return s;
  }`,

  kiwi: /* glsl */ `
  FruitSurf fruitSurface(vec3 p, float inner) {
    FruitSurf s = FruitSurf(vec3(0.5), 0.5, 0.0, 0.0, 0.0);
    vec3 q3 = p / uRadii;
    float q = layerQ(length(q3));
    if (inner < 0.5) {
      float f = fbm(p * 40.0);
      s.color = mix(vec3(0.2, 0.09, 0.025), vec3(0.42, 0.24, 0.08), f) * (0.85 + 0.25 * fbm(p * 5.0));
      s.rough = 0.85;
      s.height = fbm(p * 140.0) * 0.003;
      s.clear = 0.0;
      s.sheen = 1.0;
      return s;
    }
    s.sheen = 0.0;
    float skin = smoothstep(0.965, 0.98, q);
    float r = length(p.yz) / uRadii.y;
    vec2 dir = normalize(p.yz + 1e-5);
    float rays = vnoise(vec3(dir * 22.0, r * 2.5 + p.x * 3.0));
    vec3 flesh = mix(vec3(0.2, 0.6, 0.02), vec3(0.45, 0.85, 0.05), smoothstep(0.25, 0.9, r));
    flesh = mix(flesh, flesh * 1.35 + 0.03, rays * 0.5);
    float core = 1.0 - smoothstep(0.22, 0.3, r);
    s.color = mix(flesh, vec3(0.95, 0.97, 0.65), core);
    // Ring aus kleinen schwarzen Kernen
    vec2 c = cells(p * 34.0);
    float ring = smoothstep(0.28, 0.33, r) * (1.0 - smoothstep(0.46, 0.52, r));
    float seed = (1.0 - smoothstep(0.18, 0.26, c.x)) * step(0.25, c.y) * ring;
    s.color = mix(s.color, vec3(0.01, 0.008, 0.005), seed);
    s.color = mix(s.color, vec3(0.2, 0.15, 0.06), skin);
    s.rough = 0.28;
    s.height = rays * 0.002 + seed * 0.003;
    wet(s, 1.0 - skin);
    s.rough = mix(s.rough, 0.1, seed);
    return s;
  }`,

  peach: /* glsl */ `
  float peachShape(vec3 d) {
    float ang = atan(d.z, d.x);
    float groove = exp(-(ang * ang) / 0.015) * (1.0 - d.y * d.y);
    return (1.0 - 0.07 * groove) * (1.0 - 0.1 * exp(-(1.0 - d.y) / 0.05)) + 0.06 * exp(-(1.0 + d.y) / 0.08);
  }
  FruitSurf fruitSurface(vec3 p, float inner) {
    FruitSurf s = FruitSurf(vec3(0.5), 0.5, 0.0, 0.0, 0.0);
    vec3 d = normalize(p / uRadii);
    float q = layerQ(length(p / uRadii) / peachShape(d));
    if (inner < 0.5) {
      float blush = smoothstep(0.05, 0.6, fbm(p * 2.4) + d.x * 0.5 + d.y * 0.25);
      vec3 base = mix(vec3(1.0, 0.38, 0.05), vec3(1.0, 0.56, 0.1), fbm(p * 6.0));
      vec3 red = mix(vec3(0.85, 0.07, 0.08), vec3(1.0, 0.18, 0.15), fbm(p * 12.0));
      s.color = mix(base, red, blush);
      s.rough = 0.7;
      s.height = fbm(p * 120.0) * 0.0015;
      s.clear = 0.0;
      s.sheen = 1.0;
      return s;
    }
    s.sheen = 0.0;
    float skin = smoothstep(0.975, 0.99, q);
    float stone = 1.0 - smoothstep(0.36, 0.38, q);
    vec3 flesh = mix(vec3(0.85, 0.15, 0.04), vec3(1.0, 0.6, 0.1), smoothstep(0.38, 0.6, q));
    flesh *= 0.85 + 0.25 * fbm(p * 20.0);
    float ridge = abs(fbm(p * 16.0) - 0.5) * 2.0;
    vec3 stoneCol = mix(vec3(0.12, 0.04, 0.015), vec3(0.35, 0.16, 0.06), ridge);
    s.color = mix(flesh, stoneCol, stone);
    s.color = mix(s.color, vec3(0.6, 0.08, 0.03), skin);
    s.rough = mix(0.28, 0.85, stone);
    s.height = mix(vnoise(p * 50.0) * 0.0015, (1.0 - ridge) * 0.008, stone);
    wet(s, (1.0 - skin) * (1.0 - stone));
    return s;
  }`,
}

const CITRUS = {
  orange: {
    CITRUS_AXIS: '(v).xyz',
    CITRUS_SHAPE: 'roundShape',
    SEGMENTS: '10.0',
    PEEL_COLOR: 'vec3(1.0, 0.3, 0.008)',
    FLESH_DARK: 'vec3(1.0, 0.28, 0.01)',
    FLESH_LIGHT: 'vec3(1.0, 0.56, 0.08)',
  },
  lemon: {
    // lange Achse x wird zu .y
    CITRUS_AXIS: '(v).yxz',
    CITRUS_SHAPE: 'lemonShape',
    SEGMENTS: '9.0',
    PEEL_COLOR: 'vec3(1.0, 0.74, 0.02)',
    FLESH_DARK: 'vec3(0.95, 0.8, 0.16)',
    FLESH_LIGHT: 'vec3(1.0, 0.95, 0.45)',
  },
}

const BUMP = /* glsl */ `
  // Relief aus Bildschirm-Ableitungen der Höhe (wie three.js perturbNormalArb, Höhe in Welteinheiten)
  vec3 fruitBump(vec3 surfPos, vec3 surfNorm, float h, float faceDir) {
    vec3 sx = dFdx(surfPos);
    vec3 sy = dFdy(surfPos);
    vec3 r1 = cross(sy, surfNorm);
    vec3 r2 = cross(surfNorm, sx);
    float det = dot(sx, r1) * faceDir;
    vec2 dh = vec2(dFdx(h), dFdy(h));
    vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
    vec3 n = abs(det) * surfNorm - grad;
    float len = length(n);
    // entartete Ableitungen (z. B. Pixel genau auf einer Kante) → ungestörte Normale statt NaN
    return len > 1e-12 ? n / len : surfNorm;
  }
`

function surfaceSource(id) {
  if (CITRUS[id]) {
    const c = CITRUS[id]
    const defs = [
      `#define CITRUS_AXIS(v) ${c.CITRUS_AXIS}`,
      `#define CITRUS_SHAPE ${c.CITRUS_SHAPE}`,
      `#define SEGMENTS ${c.SEGMENTS}`,
      `#define PEEL_COLOR ${c.PEEL_COLOR}`,
      `#define FLESH_DARK ${c.FLESH_DARK}`,
      `#define FLESH_LIGHT ${c.FLESH_LIGHT}`,
    ].join('\n')
    // Form der Zitrone (Spitzen an beiden Enden), Achse bereits in .y
    const shapes = [
      'float roundShape(vec3 v) { return 1.0; }',
      'float lemonShape(vec3 v) { vec3 d = normalize(v); return 1.0 + 0.32 * pow(abs(d.y), 14.0); }',
    ].join('\n')
    return `${defs}\n${shapes}\n${SURFACES.citrus}`
  }
  return SURFACES[id]
}


// ---------------------------------------------------------------------------------------------------
// Softbody-Verformung im Vertex-Shader
// ---------------------------------------------------------------------------------------------------
// Jede Ecke kennt ihre 8 Gitterpartikel (aCellA/aCellB) und ihre Lage im Würfel (aLocal). Die aktuellen
// Partikelpositionen (Welt) stehen in einer Float-Textur, die pro Frame aktualisiert wird. Position =
// trilineare Interpolation; Normale = Kofaktor der Ableitung der Interpolation (Ableitung nach u, v, w)
// – so bleibt die Beleuchtung auch bei Stauchung und Scherung richtig.
/**
 * Physikalisches Material einer Fruchtsorte für ein Stück. Jedes Stück hat sein eigenes Material (eigene
 * Gitter-Textur), das Shaderprogramm teilen sich alle Stücke derselben Sorte.
 */
export function createFruitMaterial(id, lattice) {
  const def = FRUITS[id]
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.5,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    sheen: def.sheen,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(1, 0.9, 0.75),
    envMapIntensity: 1,
  })
  const radii = new THREE.Vector3(...def.radii)
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRadii = { value: radii }
    shader.uniforms.uVoxel = { value: def.voxel }
    shader.uniforms.uLattice = lattice
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 rest;
        attribute float inner;
        attribute vec2 aFace;
        attribute float aDepth;
        varying vec3 vRest;
        varying float vInner;
        varying vec2 vFace;
        varying float vDepth;
        ${LATTICE_PARS}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        'vec3 objectNormal;\nvec3 latticePos = latticeDeform(normal, objectNormal);',
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = latticePos;\nvRest = rest;\nvInner = inner;\nvFace = aFace;\nvDepth = aDepth;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}\n${surfaceSource(id)}\n${BUMP}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // (WebGL erlaubt ?: nicht für Strukturen)
        FruitSurf fs;
        if (vInner > 2.5) fs = leafSurface(vRest);
        else if (vInner > 1.5) fs = stemSurface(vRest);
        else fs = fruitSurface(vRest, vInner);
        // Voxel-Look wie im Banner: drei Helligkeitsstufen pro Würfel, kräftige Sättigung, breite Fase
        // (das Licht macht daraus helle und dunkle Kanten), nur eine feine dunkle Fuge
        float voxelJitter = hash13(floor(vRest * 97.0) + 3.17);
        float tone = floor(voxelJitter * 3.0) * 0.5;
        float faceEdge = min(min(vFace.x, 1.0 - vFace.x), min(vFace.y, 1.0 - vFace.y));
        float bevel = 1.0 - smoothstep(0.0, 0.2, faceEdge);
        float seam = 1.0 - smoothstep(0.0, 0.045, faceEdge);
        fs.color *= (0.9 + 0.2 * tone) * (1.0 - 0.3 * seam);
        float fl = dot(fs.color, vec3(0.2126, 0.7152, 0.0722));
        fs.color = max(mix(vec3(fl), fs.color, 1.18), 0.0);
        fs.height = -bevel * bevel * uVoxel * 0.2;
        diffuseColor.rgb = fs.color;`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = fs.rough;')
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = fruitBump(-vViewPosition, normal, fs.height, faceDirection);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Randlicht vom Himmel: Kanten zur Seite leuchten hell und etwas bläulich
        float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += mix(fs.color, vec3(0.7, 0.88, 1.0), 0.55) * rimF * 0.45;`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= fs.clear;
        #endif
        #ifdef USE_SHEEN
          material.sheenColor *= fs.sheen;
        #endif`,
      )
  }
  material.customProgramCacheKey = () => `omgo-slice-fruit-${id}`
  return material
}

/** Schattenmaterial mit derselben Verformung (sonst passt der Schatten nicht zur wackelnden Frucht). */
export function createFruitDepthMaterial(lattice) {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLattice = lattice
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${LATTICE_PARS}`)
      .replace('#include <begin_vertex>', 'vec3 latticeN;\nvec3 transformed = latticeDeform(vec3(0.0, 0.0, 1.0), latticeN);')
  }
  material.customProgramCacheKey = () => 'omgo-slice-fruit-depth'
  return material
}
