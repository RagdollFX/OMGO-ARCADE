// Vertex-Shader-Baustein und Float-Textur für Softbody-Verformung: Jede Ecke eines Netzes ist trilinear in einen
// Gitterwürfel eingebettet (embed() in softbody.js). Der Shader holt die 8 Partikelpositionen aus der Textur und
// rechnet Position und Normale der verformten Ecke aus. Genutzt von OMGO SLICE und dem OMG-Blob.
import * as THREE from 'three'

export const LATTICE_PARS = /* glsl */ `
  uniform sampler2D uLattice;
  attribute vec4 aCellA;
  attribute vec4 aCellB;
  attribute vec3 aLocal;
  vec3 latticePoint(float idx) {
    int i = int(idx + 0.5);
    int w = textureSize(uLattice, 0).x;
    return texelFetch(uLattice, ivec2(i - (i / w) * w, i / w), 0).xyz;
  }
  // local: Lage im Würfel (0…1; außerhalb wird trilinear fortgesetzt)
  vec3 latticeDeformAt(vec3 local, vec3 n, out vec3 nOut) {
    vec3 p000 = latticePoint(aCellA.x);
    vec3 p100 = latticePoint(aCellA.y);
    vec3 p010 = latticePoint(aCellA.z);
    vec3 p110 = latticePoint(aCellA.w);
    vec3 p001 = latticePoint(aCellB.x);
    vec3 p101 = latticePoint(aCellB.y);
    vec3 p011 = latticePoint(aCellB.z);
    vec3 p111 = latticePoint(aCellB.w);
    float u = local.x;
    float v = local.y;
    float w = local.z;
    vec3 a00 = mix(p000, p100, u);
    vec3 a10 = mix(p010, p110, u);
    vec3 a01 = mix(p001, p101, u);
    vec3 a11 = mix(p011, p111, u);
    vec3 b0 = mix(a00, a10, v);
    vec3 b1 = mix(a01, a11, v);
    vec3 du = mix(mix(p100 - p000, p110 - p010, v), mix(p101 - p001, p111 - p011, v), w);
    vec3 dv = mix(a10 - a00, a11 - a01, w);
    vec3 dw = b1 - b0;
    vec3 m = n.x * cross(dv, dw) + n.y * cross(dw, du) + n.z * cross(du, dv);
    float l = length(m);
    nOut = l > 1e-12 ? m / l : n;
    return mix(b0, b1, w);
  }
  vec3 latticeDeform(vec3 n, out vec3 nOut) {
    return latticeDeformAt(aLocal, n, nOut);
  }
`

/** Float-Textur für die Partikelpositionen eines Softbodies. */
export function createLatticeTexture(count) {
  const width = 64
  const height = Math.max(1, Math.ceil(count / width))
  const texture = new THREE.DataTexture(
    new Float32Array(width * height * 4),
    width,
    height,
    THREE.RGBAFormat,
    THREE.FloatType,
  )
  texture.minFilter = texture.magFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  return texture
}

/** Partikelpositionen (xyz) in die Textur schreiben. */
export function writeLatticeTexture(texture, x, count) {
  const data = texture.image.data
  for (let i = 0; i < count; i++) {
    data[i * 4] = x[i * 3]
    data[i * 4 + 1] = x[i * 3 + 1]
    data[i * 4 + 2] = x[i * 3 + 2]
  }
  texture.needsUpdate = true
}
