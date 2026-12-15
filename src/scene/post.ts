import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** Bloom, then a filmic grade: lens fringe, ACES, vignette, gamma, warm tint, grain. */
export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 1.55);
  // r128 bloom buffers were 8-bit, which clipped the glow at 1.0; newer three uses half-float
  // buffers and the moon and figures bloom far wider. 8-bit keeps the tuned look.
  for (const t of [bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical]) {
    t.texture.type = THREE.UnsignedByteType;
    t.dispose();
  }
  composer.addPass(bloom);
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uExp: { value: 0.82 } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: [
      'uniform sampler2D tDiffuse;uniform float uTime,uExp;uniform vec2 uRes;varying vec2 vUv;',
      'void main(){vec2 c=vUv-.5;float r2=dot(c,c);vec2 o=c*r2*.018;',
      'vec3 col=vec3(texture2D(tDiffuse,vUv+o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-o).b)*uExp;',
      'col=clamp((col*(2.51*col+.03))/(col*(2.43*col+.59)+.14),0.,1.);',
      'col*=mix(.28,1.,1.-smoothstep(.22,.85,length(c*vec2(1.,.85))));',
      'col=pow(col,vec3(1./2.2));',
      'col*=vec3(1.025,.99,.975);',
      'float n=fract(sin(dot(vUv*uRes+fract(uTime)*91.,vec2(12.9898,78.233)))*43758.5453);',
      'gl_FragColor=vec4(col+(n-.5)*.04,1.);}',
    ].join('\n'),
  });
  composer.addPass(grade);
  return {
    bloom,
    setSize(w: number, h: number) { composer.setSize(w, h); grade.uniforms.uRes.value.set(w, h); },
    dispose() { composer.dispose(); rt.dispose(); },
    render(dt: number, time: number) { grade.uniforms.uTime.value = time; composer.render(dt); },
  };
}
