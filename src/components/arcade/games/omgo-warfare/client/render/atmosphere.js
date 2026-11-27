import * as THREE from 'three'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { createRng } from '../../shared/math.js'

const screenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }`

const reconstruct = /* glsl */ `
  uniform sampler2D sceneDepth;
  uniform mat4 inverseProjection;
  vec3 viewEnd(vec2 uv) {
    float z = texture2D(sceneDepth, uv).r;
    vec4 p = inverseProjection * vec4(uv * 2. - 1., z * 2. - 1., 1.);
    return p.xyz / p.w;
  }`

// Integrate sunlight only along the visible camera ray. The same shadow
// map that shades the ground cuts shafts through windows and between roofs.
export class SunVolumePass extends Pass {
  constructor(camera, sun, direction) {
    super()
    this.sun = sun
    this.light = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
    })
    const depth = { value: null }
    const projection = { value: camera.projectionMatrixInverse }
    this.integrate = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: screenVertex,
      uniforms: {
        sceneDepth: depth, inverseProjection: projection, cameraWorld: { value: camera.matrixWorld },
        lightDepth: { value: null }, shadowMatrix: { value: sun.shadow.matrix }, sunDirection: { value: direction },
      },
      fragmentShader: /* glsl */ `
        #include <packing>
        varying vec2 vUv;
        ${reconstruct}
        uniform mat4 cameraWorld, shadowMatrix;
        uniform sampler2D lightDepth;
        uniform vec3 sunDirection;
        void main() {
          vec3 end = viewEnd(vUv);
          float distanceToSurface = min(length(end), 56.);
          vec3 dir = mat3(cameraWorld) * normalize(end);
          vec3 eye = cameraWorld[3].xyz;
          float stepSize = distanceToSurface / 32.;
          float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
          vec3 pos = eye + dir * (stepSize * jitter);
          vec3 stepWorld = dir * stepSize;
          vec3 shadow = (shadowMatrix * vec4(pos, 1.)).xyz;
          vec3 stepShadow = mat3(shadowMatrix) * stepWorld;
          float transmit = 1.;
          float scatter = 0.;
          for (int i = 0; i < 32; i++) {
            float lit = 1.;
            if (all(greaterThanEqual(shadow, vec3(0.))) && all(lessThanEqual(shadow, vec3(1.)))) {
              lit = step(shadow.z - .00065, unpackRGBAToDepth(texture2D(lightDepth, shadow.xy)));
            }
            float density = .009 * exp(-max(pos.y - 1., 0.) * .17);
            float absorbed = 1. - exp(-density * stepSize);
            scatter += transmit * absorbed * lit;
            transmit *= 1. - absorbed;
            pos += stepWorld;
            shadow += stepShadow;
          }
          float forward = max(dot(dir, sunDirection), 0.);
          scatter *= .40 + 1.35 * pow(forward, 6.);
          gl_FragColor = vec4(scatter, transmit, distanceToSurface, 1.);
        }`,
    })
    this.composite = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: screenVertex,
      uniforms: {
        sceneDepth: depth, inverseProjection: projection, sceneColor: { value: null }, volume: { value: this.light.texture },
        volumeSize: { value: new THREE.Vector2(1, 1) }, sunlight: { value: sun.color },
      },
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        ${reconstruct}
        uniform sampler2D sceneColor, volume;
        uniform vec2 volumeSize;
        uniform vec3 sunlight;
        void main() {
          float dist = min(length(viewEnd(vUv)), 56.);
          vec2 point = vUv * volumeSize - .5;
          vec2 base = floor(point);
          vec2 f = fract(point);
          vec2 result = vec2(0.);
          float total = 0.;
          for (int i = 0; i < 4; i++) {
            vec2 corner = vec2(float(i - 2 * (i / 2)), float(i / 2));
            vec3 sampleLight = texture2D(volume, (base + corner + .5) / volumeSize).rgb;
            vec2 weights = mix(1. - f, f, corner);
            float w = weights.x * weights.y / (1. + 4. * abs(sampleLight.b - dist));
            result += w * sampleLight.rg;
            total += w;
          }
          result /= max(total, .00001);
          vec3 scene = texture2D(sceneColor, vUv).rgb;
          gl_FragColor = vec4(scene * result.y + sunlight * result.x + vec3(.16,.2,.24) * (1. - result.y), 1.);
        }`,
    })
    this.quad = new FullScreenQuad(this.integrate)
  }
  setSize(width, height) {
    const w = Math.max(1, Math.ceil(width / 2))
    const h = Math.max(1, Math.ceil(height / 2))
    this.light.setSize(w, h)
    this.composite.uniforms.volumeSize.value.set(w, h)
  }
  render(renderer, write, read) {
    this.integrate.uniforms.sceneDepth.value = read.depthTexture
    this.integrate.uniforms.lightDepth.value = this.sun.shadow.map.texture
    this.quad.material = this.integrate
    renderer.setRenderTarget(this.light)
    this.quad.render(renderer)
    this.composite.uniforms.sceneColor.value = read.texture
    this.quad.material = this.composite
    renderer.setRenderTarget(write)
    this.quad.render(renderer)
  }
  dispose() {
    this.light.dispose()
    this.integrate.dispose()
    this.composite.dispose()
    this.quad.dispose()
  }
}

export function colorGradePass() {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: screenVertex,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tDiffuse;
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float luma = dot(c, vec3(.2126,.7152,.0722));
        vec3 balance = mix(vec3(.94,1.,1.07), vec3(1.045,1.01,.95), smoothstep(.06,.9,luma));
        vec2 edge = (vUv - .5) * 2.;
        float vignette = 1. - .105 * smoothstep(.4,1.65,dot(edge,edge));
        gl_FragColor = vec4(mix(vec3(luma), c, .94) * balance * vignette, 1.);
      }`,
  })
}

export function createAirborneDust(world, sun) {
  const count = 2200
  const rng = createRng(1417)
  const points = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    points.set([rng() * world.width, .45 + rng() ** 1.6 * 8, rng() * world.depth], i * 3)
    seeds[i] = rng()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(points, 3))
  g.setAttribute('seed', new THREE.BufferAttribute(seeds, 1))
  const uniforms = {
    time: { value: 0 }, width: { value: world.width }, pixelRatio: { value: 1 }, sunlight: { value: sun.color },
    shadowMatrix: { value: sun.shadow.matrix }, lightDepth: { value: null }, hasShadows: { value: false },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      #include <packing>
      attribute float seed;
      uniform float time, width, pixelRatio;
      uniform mat4 shadowMatrix;
      uniform sampler2D lightDepth;
      uniform bool hasShadows;
      varying float alpha;
      void main() {
        vec3 p = position;
        p.x = mod(p.x + time * (.13 + seed * .18), width);
        p.y += .21 * sin(time * .48 + seed * 45.);
        p.z += .35 * sin(time * .26 + seed * 64.);
        vec4 eye = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp((13. + 9. * seed) / max(1., -eye.z), 1.2, 4.) * pixelRatio;
        float lit = .54;
        if (hasShadows) {
          vec3 s = (shadowMatrix * vec4(p,1.)).xyz;
          lit = mix(.09, 1., step(s.z - .0005, unpackRGBAToDepth(texture2D(lightDepth, s.xy))));
        }
        alpha = (.23 + .38 * seed) * lit * smoothstep(.6,2.,-eye.z) * (1. - smoothstep(10.,24.,-eye.z));
      }`,
    fragmentShader: /* glsl */ `
      varying float alpha;
      uniform vec3 sunlight;
      void main() {
        float radius = length(gl_PointCoord - .5) * 2.;
        gl_FragColor = vec4(sunlight * 1.4, alpha * (1. - smoothstep(.15,1.,radius)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Points(g, mat)
  mesh.frustumCulled = false
  return {
    mesh,
    update(dt, ratio) {
      uniforms.time.value += dt
      uniforms.pixelRatio.value = ratio
      uniforms.hasShadows.value = sun.castShadow && !!sun.shadow.map
      uniforms.lightDepth.value = sun.shadow.map?.texture ?? null
    },
    dispose() {
      g.dispose()
      mat.dispose()
    },
  }
}
