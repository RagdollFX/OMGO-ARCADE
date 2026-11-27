// Kampfeffekte: Leuchtspuren, Mündungsfeuer, Funken/Staub am Einschlag (additiv) und Rauch beschädigter Autos
// (normal überblendet, damit er dunkel sein kann). Drei Draw Calls für alles, feste Puffer ohne Speicherzuwachs.
import * as THREE from 'three'

const MAX_LINES = 64
const MAX_POINTS = 256
const MAX_SMOKE = 128

export function createFx(scene) {
  // ---------- Leuchtspuren ----------
  const lpos = new Float32Array(MAX_LINES * 6)
  const lcol = new Float32Array(MAX_LINES * 6)
  const lgeo = new THREE.BufferGeometry()
  lgeo.setAttribute('position', new THREE.BufferAttribute(lpos, 3).setUsage(THREE.DynamicDrawUsage))
  lgeo.setAttribute('color', new THREE.BufferAttribute(lcol, 3).setUsage(THREE.DynamicDrawUsage))
  const lmat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  const lines = new THREE.LineSegments(lgeo, lmat)
  lines.frustumCulled = false
  lines.renderOrder = 5
  scene.add(lines)
  const L = Array.from({ length: MAX_LINES }, () => ({
    life: 0,
    max: 1,
    a: [0, 0, 0],
    b: [0, 0, 0],
    c: [1, 1, 1],
  }))
  let li = 0

  // ---------- Punkte (Mündungsfeuer, Funken) ----------
  const ppos = new Float32Array(MAX_POINTS * 3)
  const pcol = new Float32Array(MAX_POINTS * 3)
  const psize = new Float32Array(MAX_POINTS)
  const pgeo = new THREE.BufferGeometry()
  pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3).setUsage(THREE.DynamicDrawUsage))
  pgeo.setAttribute('color', new THREE.BufferAttribute(pcol, 3).setUsage(THREE.DynamicDrawUsage))
  pgeo.setAttribute('aSize', new THREE.BufferAttribute(psize, 1).setUsage(THREE.DynamicDrawUsage))
  const pmat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      varying vec3 vColor;
      uniform float uScale;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uScale / max(1.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(d));
        gl_FragColor = vec4(vColor * a * a, 1.0);
      }`,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  const points = new THREE.Points(pgeo, pmat)
  points.frustumCulled = false
  points.renderOrder = 5
  scene.add(points)
  const P = Array.from({ length: MAX_POINTS }, () => ({
    life: 0,
    max: 1,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    size: 0,
    c: [1, 1, 1],
    g: 0,
  }))
  let pi = 0

  function point(x, y, z, o) {
    const p = P[pi]
    pi = (pi + 1) % MAX_POINTS
    p.x = x
    p.y = y
    p.z = z
    p.vx = o.vx ?? 0
    p.vy = o.vy ?? 0
    p.vz = o.vz ?? 0
    p.life = p.max = o.life
    p.size = o.size
    p.c = o.color
    p.g = o.gravity ?? 0
  }

  /** Schuss: Leuchtspur von (x0, y0, z0) nach (x1, y1, z1), Mündungsfeuer, Einschlag (hit: 'body' | 'wall' | null) */
  function shot(x0, y0, z0, x1, y1, z1, { hit = null, color = [1, 0.8, 0.45], flash = 1 } = {}) {
    const l = L[li]
    li = (li + 1) % MAX_LINES
    // Spur beginnt etwas vor der Mündung, endet am Ziel
    const dx = x1 - x0
    const dy = y1 - y0
    const dz = z1 - z0
    const len = Math.hypot(dx, dy, dz) || 1
    const s = Math.min(0.4, len * 0.1) / len
    l.a = [x0 + dx * s, y0 + dy * s, z0 + dz * s]
    l.b = [x1, y1, z1]
    l.c = color
    l.life = l.max = 0.07
    if (flash) {
      point(x0, y0, z0, { life: 0.05, size: 0.55 * flash, color: [3, 2.1, 0.9] })
      point(x0 + (dx / len) * 0.25, y0 + (dy / len) * 0.25, z0 + (dz / len) * 0.25, {
        life: 0.04,
        size: 0.35 * flash,
        color: [3, 2.4, 1.2],
      })
    }
    if (hit === 'wall')
      for (let n = 0; n < 5; n++)
        point(x1, y1, z1, {
          life: 0.18 + Math.random() * 0.15,
          size: 0.07,
          color: [2.4, 1.6, 0.7],
          vx: (Math.random() - 0.5) * 4 - (dx / len) * 2,
          vy: Math.random() * 3,
          vz: (Math.random() - 0.5) * 4 - (dz / len) * 2,
          gravity: 9,
        })
    if (hit === 'body')
      for (let n = 0; n < 4; n++)
        point(x1, y1, z1, {
          life: 0.25,
          size: 0.12,
          color: [0.9, 0.12, 0.1],
          vx: (Math.random() - 0.5) * 2 + (dx / len) * 1.5,
          vy: Math.random() * 1.5,
          vz: (Math.random() - 0.5) * 2 + (dz / len) * 1.5,
          gravity: 6,
        })
  }

  /** Staubwolke / Treffer im Nahkampf */
  function puff(x, y, z, color = [0.8, 0.75, 0.65]) {
    for (let n = 0; n < 5; n++)
      point(x, y, z, {
        life: 0.3,
        size: 0.18,
        color,
        vx: (Math.random() - 0.5) * 2,
        vy: Math.random() * 1.2,
        vz: (Math.random() - 0.5) * 2,
      })
  }

  // ---------- Rauch ----------
  const spos = new Float32Array(MAX_SMOKE * 3)
  const sdata = new Float32Array(MAX_SMOKE * 2) // Größe, Deckkraft
  const sgeo = new THREE.BufferGeometry()
  sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3).setUsage(THREE.DynamicDrawUsage))
  sgeo.setAttribute('aData', new THREE.BufferAttribute(sdata, 2).setUsage(THREE.DynamicDrawUsage))
  const smat = new THREE.ShaderMaterial({
    uniforms: { uScale: pmat.uniforms.uScale, uColor: { value: new THREE.Color('#8d8f94') } },
    vertexShader: /* glsl */ `
      attribute vec2 aData;
      varying float vA;
      uniform float uScale;
      void main() {
        vA = aData.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aData.x * uScale / max(1.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.15, d) * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true,
    depthWrite: false,
  })
  const smoke = new THREE.Points(sgeo, smat)
  smoke.frustumCulled = false
  smoke.renderOrder = 4
  scene.add(smoke)
  const S = Array.from({ length: MAX_SMOKE }, () => ({
    life: 0,
    max: 1,
    x: 0,
    y: 0,
    z: 0,
    size: 0,
    a: 0,
  }))
  let si = 0
  /** Rauchwolke (heavy = schwarzer, dichter Qualm) */
  function puffSmoke(x, y, z, heavy = false) {
    const p = S[si]
    si = (si + 1) % MAX_SMOKE
    p.x = x + (Math.random() - 0.5) * 0.4
    p.y = y
    p.z = z + (Math.random() - 0.5) * 0.4
    p.life = p.max = 1.4 + Math.random() * 0.8
    p.size = heavy ? 0.9 : 0.6
    p.a = heavy ? 0.75 : 0.45
  }

  function update(dt, viewportHeight, fov) {
    for (let n = 0; n < MAX_SMOKE; n++) {
      const p = S[n]
      if (p.life <= 0) {
        sdata[n * 2 + 1] = 0
        continue
      }
      p.life -= dt
      p.y += dt * 1.1
      p.x += dt * 0.35
      const k = Math.max(0, p.life / p.max)
      spos[n * 3] = p.x
      spos[n * 3 + 1] = p.y
      spos[n * 3 + 2] = p.z
      sdata[n * 2] = p.size * (1 + (1 - k) * 2.5)
      sdata[n * 2 + 1] = p.a * k
    }
    sgeo.attributes.position.needsUpdate = true
    sgeo.attributes.aData.needsUpdate = true
    pmat.uniforms.uScale.value = viewportHeight / (2 * Math.tan((fov * Math.PI) / 360))
    for (let n = 0; n < MAX_LINES; n++) {
      const l = L[n]
      l.life = Math.max(0, l.life - dt)
      const k = l.life / l.max
      lpos.set(l.a, n * 6)
      lpos.set(l.b, n * 6 + 3)
      for (let j = 0; j < 3; j++) {
        lcol[n * 6 + j] = l.c[j] * k * 0.6
        lcol[n * 6 + 3 + j] = l.c[j] * k * 2.2
      }
    }
    lgeo.attributes.position.needsUpdate = true
    lgeo.attributes.color.needsUpdate = true
    for (let n = 0; n < MAX_POINTS; n++) {
      const p = P[n]
      if (p.life <= 0) {
        psize[n] = 0
        continue
      }
      p.life -= dt
      p.vy -= p.g * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      const k = Math.max(0, p.life / p.max)
      ppos[n * 3] = p.x
      ppos[n * 3 + 1] = p.y
      ppos[n * 3 + 2] = p.z
      pcol[n * 3] = p.c[0] * k
      pcol[n * 3 + 1] = p.c[1] * k
      pcol[n * 3 + 2] = p.c[2] * k
      psize[n] = p.size
    }
    pgeo.attributes.position.needsUpdate = true
    pgeo.attributes.color.needsUpdate = true
    pgeo.attributes.aSize.needsUpdate = true
  }

  function dispose() {
    scene.remove(smoke)
    sgeo.dispose()
    smat.dispose()
    scene.remove(lines, points)
    lgeo.dispose()
    lmat.dispose()
    pgeo.dispose()
    pmat.dispose()
  }

  return { shot, puff, smoke: puffSmoke, update, dispose }
}
