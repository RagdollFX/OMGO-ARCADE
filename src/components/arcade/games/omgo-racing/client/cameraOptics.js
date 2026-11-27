import * as THREE from 'three'
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

const vertexShader = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`
const screenMaterial = (uniforms, fragmentShader, defines = {}) => new THREE.ShaderMaterial({
  uniforms, defines, vertexShader, fragmentShader, depthTest: false, depthWrite: false,
})
const scalarTarget = () => new THREE.WebGLRenderTarget(1, 1, {
  type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false,
  minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
})

// Capture view-space distance immediately after RenderPass. AO and bloom may
// swap or clear both composer buffers before the final lens pass runs.
export class LensDepthPass extends Pass {
  constructor(camera) {
    super()
    this.needsSwap = false
    this.target = scalarTarget()
    this.mat = screenMaterial({ rawDepth: { value: null }, near: { value: camera.near }, far: { value: camera.far } }, `
      varying vec2 vUv; uniform sampler2D rawDepth; uniform float near, far;
      void main() {
        float z = texture2D(rawDepth, vUv).r;
        gl_FragColor = vec4(near * far / (far - z * (far - near)), 0., 0., 1.);
      }`)
    this.quad = new FullScreenQuad(this.mat)
  }
  setSize(w, h) { this.target.setSize(Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2))) }
  render(renderer, write, read) {
    this.mat.uniforms.rawDepth.value = read.depthTexture
    renderer.setRenderTarget(this.target)
    this.quad.render(renderer)
  }
  dispose() { this.target.dispose(); this.mat.dispose(); this.quad.dispose() }
}

export class RacingLensPass extends Pass {
  constructor(camera, sunDirection, depth, quality) {
    super()
    this.camera = camera
    this.sunDirection = sunDirection
    this.focusTargets = [scalarTarget(), scalarTarget()]
    this.focus = screenMaterial({
      depths: { value: depth }, history: { value: null }, response: { value: 1 },
    }, `
      uniform sampler2D depths, history; uniform float response;
      void main() {
        float a = texture2D(depths,vec2(.47,.49)).r;
        float b = texture2D(depths,vec2(.50,.51)).r;
        float c = texture2D(depths,vec2(.53,.49)).r;
        float subject = clamp(max(min(a,b), min(max(a,b),c)), 5., 110.);
        gl_FragColor = vec4(mix(texture2D(history,vec2(.5)).r, subject, response),0.,0.,1.);
      }`)
    this.previous = new THREE.Matrix4()
    this.current = new THREE.Matrix4()
    this.lastRotation = new THREE.Quaternion()
    this.lastPosition = new THREE.Vector3()
    this.sunNdc = new THREE.Vector3()
    this.ready = false
    this.mat = screenMaterial({
      image: { value: null }, depths: { value: depth }, focusMap: { value: null },
      invProjection: { value: camera.projectionMatrixInverse }, eyeMatrix: { value: camera.matrixWorld },
      previousVP: { value: this.previous }, texel: { value: new THREE.Vector2(1,1) },
      shutter: { value: 0 }, sunUv: { value: new THREE.Vector2() },
      sunVisible: { value: 0 }, farPlane: { value: camera.far },
    }, `
      varying vec2 vUv;
      uniform sampler2D image, depths, focusMap;
      uniform mat4 invProjection, eyeMatrix, previousVP;
      uniform vec2 texel, sunUv;
      uniform float shutter, sunVisible, farPlane;
      float disk(vec2 p, float radius) { return 1.-smoothstep(radius*.65,radius,length(p)); }
      void main() {
        float z = texture2D(depths,vUv).r;
        vec2 edge = vUv-.5;
        vec2 velocity = vec2(0.);
        float coc = 0.;
        #ifdef MOTION
          vec4 ray = invProjection * vec4(vUv*2.-1.,1.,1.);
          vec4 oldClip = previousVP * eyeMatrix * vec4(ray.xyz * (z / -ray.z),1.);
          vec2 pixels = (vUv - (.5 + .5*oldClip.xy/max(.01,oldClip.w))) / texel;
          pixels *= min(1., 18./max(.001,length(pixels)));
          velocity = pixels * texel * shutter * smoothstep(6.,17.,z);
        #endif
        #ifdef DOF
          float subject = texture2D(focusMap,vec2(.5)).r;
          coc = clamp(abs(1./max(z,.2) - 1./subject) * 60. - .65, 0., 4.2);
          // A wide near-focus zone keeps the driver's car readable in chase view.
          coc *= mix(.23,1.,smoothstep(8.,25.,z));
        #endif
        vec3 color = texture2D(image,vUv).rgb;
        float weight = 1.;
        #if defined(MOTION) || defined(DOF)
          for(int i=0;i<TAPS;i++) {
            float t = (float(i)+.5)/float(TAPS);
            float angle = float(i)*2.399963;
            vec2 uv = clamp(vUv - velocity*t + texel*coc*sqrt(t)*vec2(cos(angle),sin(angle)),0.,1.);
            float dz = abs(texture2D(depths,uv).r-z);
            float w = 1.-smoothstep(max(.55,.04*z),max(1.6,.14*z),dz);
            color += texture2D(image,uv).rgb*w;
            weight += w;
          }
        #endif
        color /= weight;
        #ifdef LENS
          vec2 aspect = vec2(texel.y/texel.x,1.);
          vec2 d = (vUv-sunUv)*aspect;
          float clearSky = 0.;
          for(int i=0;i<4;i++){
            vec2 probe = sunUv + (vec2(float(i-2*(i/2)),float(i/2))-.5)*texel*7.;
            clearSky += .25*step(farPlane*.96, texture2D(depths,clamp(probe,0.,1.)).r);
          }
          float streak = exp(-abs(d.y)*220.)*exp(-abs(d.x)*9.);
          vec2 axis = sunUv-.5;
          float ghost = disk((edge+axis*.48)*aspect,.042);
          float ring = exp(-abs(length((edge+axis*.84)*aspect)-.068)*145.);
          color += sunVisible*clearSky*(vec3(1.,.66,.29)*streak*.28 + vec3(.23,.43,.52)*ghost*.10 + vec3(.44,.28,.13)*ring*.12);
          vec2 split = edge*texel*dot(edge,edge)*2.2;
          color.r += .22*(texture2D(image,vUv+split).r-texture2D(image,vUv).r);
          color.b += .22*(texture2D(image,vUv-split).b-texture2D(image,vUv).b);
          color *= 1.-.105*smoothstep(.10,.50,dot(edge,edge));
        #endif
        gl_FragColor=vec4(max(color,vec3(0.)),1.);
      }`, {
      TAPS: quality.ao ? 10 : 6,
      ...(quality.motionBlur ? { MOTION: 1 } : {}),
      ...(quality.depthOfField ? { DOF: 1 } : {}),
      ...(quality.lensEffects ? { LENS: 1 } : {}),
    })
    this.quad = new FullScreenQuad(this.mat)
    this.hasFocus = quality.depthOfField
  }
  setSize(w,h) {
    this.mat.uniforms.texel.value.set(1/Math.max(1,w),1/Math.max(1,h))
    this.ready = false
  }
  render(renderer, write, read, dt) {
    const c = this.camera
    const cut = !this.ready || dt > .22 || Math.abs(c.quaternion.dot(this.lastRotation)) < .86 || c.position.distanceToSquared(this.lastPosition) > 625
    this.current.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)
    if (cut) this.previous.copy(this.current)
    if (this.hasFocus) {
      const [oldTarget, target] = this.focusTargets
      this.focus.uniforms.history.value = oldTarget.texture
      this.focus.uniforms.response.value = cut ? 1 : 1-Math.exp(-dt*4.6)
      this.quad.material = this.focus
      renderer.setRenderTarget(target)
      this.quad.render(renderer)
      this.mat.uniforms.focusMap.value = target.texture
      this.focusTargets.reverse()
    }
    this.sunNdc.copy(this.sunDirection).multiplyScalar(800).add(c.position).project(c)
    const u = this.mat.uniforms
    u.sunUv.value.set(this.sunNdc.x*.5+.5,this.sunNdc.y*.5+.5)
    u.sunVisible.value = this.sunNdc.z < 1 ? THREE.MathUtils.clamp((1-Math.max(Math.abs(this.sunNdc.x),Math.abs(this.sunNdc.y)))*9,0,1) : 0
    u.shutter.value = cut ? 0 : Math.min(.8, 1/(95*Math.max(.001,dt)))
    u.image.value = read.texture
    this.quad.material = this.mat
    renderer.setRenderTarget(write)
    this.quad.render(renderer)
    this.previous.copy(this.current)
    this.lastRotation.copy(c.quaternion)
    this.lastPosition.copy(c.position)
    this.ready = true
  }
  dispose() {
    this.focusTargets.forEach(t=>t.dispose())
    this.focus.dispose(); this.mat.dispose(); this.quad.dispose()
  }
}
