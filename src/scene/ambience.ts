import * as THREE from 'three';
import type { CardConfig } from '../config/types';
import { R, cv, canvasTex, particleGeometry, reduceMotion } from './kit';

/**
 * Light intensities below are the r128 "legacy" values. Physical lights need ×π for the same look,
 * and point lights use a softer decay (1, rim 2) with an intensity matched to the old linear falloff at the
 * distance that matters most (PT_* below), so nearby glass and table do not blow out.
 */
const PI = Math.PI;
const point = (legacy: number, cutoff: number, at: number, decay = 0.5) => legacy * PI * (1 - at / cutoff) ** 2 * at ** decay;
const PT_RIM = point(1, 7, 2, 2), PT_INNER = point(1, 4.5, 1, 1), PT_CANDLE = point(1, 5, 2, 1);

/** A dark room with warm softboxes, prefiltered for the foil reflections. */
export function addEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, room: [number, number, number]) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(40, 40, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(...room), side: THREE.BackSide })));
  const boxes: [number, number, number, number, number, [number, number, number]][] = [
    [-12, 16, 8, 14, 8, [5, 3.4, 2.2]], [10, 10, 14, 10, 6, [3.2, 2.2, 1.8]], [0, 18, -12, 20, 6, [2.4, 1.4, 1.5]],
    [-14, 2, -6, 6, 10, [1.6, 0.8, 0.9]], [6, -2, 16, 12, 3, [2, 1.3, 0.8]], [0, 7, 18, 22, 10, [4, 2.9, 1.9]],
  ];
  for (const [x, y, z, w, h, c] of boxes) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide }));
    p.position.set(x, y, z); p.lookAt(0, 0, 0); env.add(p);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.04).texture;
  pm.dispose();
}

export function addLights(scene: THREE.Scene, cfg: CardConfig) {
  const L = cfg.theme.scene.lights;
  scene.add(new THREE.HemisphereLight(L.hemiSky, L.hemiGround, 0.18));
  const key = new THREE.SpotLight(L.key, 1.25 * PI, 0, 0.46, 0.75, 0);
  key.position.set(-4.6, 8.2, 3.8); key.target.position.set(0, 0.5, 0.7);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.radius = 3;
  key.shadow.camera.near = 3; key.shadow.camera.far = 20;
  scene.add(key, key.target);
  const rim = new THREE.PointLight(L.rim, 0.6 * PT_RIM, 7, 2); rim.position.set(0.5, 3.2, -1.6); scene.add(rim);
  const inner = new THREE.PointLight(L.inner, 0, 4.5, 1); inner.position.set(0, 1.2, 1.9); scene.add(inner);
  return { key, inner, innerScale: PT_INNER };
}

export function addTable(scene: THREE.Scene, cfg: CardConfig, aniso: number) {
  const s = cfg.theme.scene;
  const [c, g] = cv(1024, 1024);
  g.fillStyle = s.table; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 40; i++) {
    const x = R() * 1024, y = R() * 1024, r = 120 + R() * 260, rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, R() < 0.5 ? s.tableBlotch[0] : s.tableBlotch[1]); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 90000; i++) { g.fillStyle = R() < 0.5 ? s.tableSpeck : 'rgba(0,0,0,.1)'; g.fillRect(R() * 1024, R() * 1024, 1.5, 1.5); }
  const t = canvasTex(c, true, aniso); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: t, roughness: 1, envMapIntensity: 0.3 }));
  table.rotation.x = -Math.PI / 2; table.position.y = -0.021; table.receiveShadow = true;
  scene.add(table);
}

function radialSprite(stops: [number, string][], w = 128, h = 128, ellipse = false) {
  const [c, g] = cv(w, h);
  if (ellipse) {
    const r = g.createRadialGradient(64, 170, 4, 64, 150, 110);
    stops.forEach(([o, col]) => r.addColorStop(o, col));
    g.fillStyle = r; g.beginPath(); g.ellipse(64, 150, 40, 100, 0, 0, 7); g.fill();
  } else {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 62);
    stops.forEach(([o, col]) => r.addColorStop(o, col));
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }
  return canvasTex(c, true, 1);
}

/** Candles in amber glass around the card; returns a per-frame flicker. */
export function addCandles(scene: THREE.Scene, cfg: CardConfig) {
  const flameTex = radialSprite([[0, 'rgba(255,250,225,1)'], [0.25, 'rgba(255,200,110,.9)'], [1, 'rgba(255,120,60,0)']], 128, 256, true);
  const glass = new THREE.MeshStandardMaterial({ color: '#c4682a', roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.5, emissive: '#ff8a30', emissiveIntensity: 0.12, flatShading: true, envMapIntensity: 2, depthWrite: false, side: THREE.DoubleSide });
  const wax = new THREE.MeshStandardMaterial({ color: '#8a6a58', roughness: 0.6, emissive: '#5a2408', emissiveIntensity: 0.2 });
  const spots: [number, number, number][] = [[-2.6, 0.3, 0.3], [-3.1, 1.7, 0.22], [2.65, 0.6, 0.28], [3.2, 2.0, 0.2], [2.4, -1.3, 0.34], [-2.3, -1.2, 0.26]];
  const candles = spots.map(([x, z, h]) => {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, h, 24), wax);
    body.position.set(x, h / 2 - 0.02, z); body.castShadow = true; scene.add(body);
    const ch = h + 0.16, cup = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, ch, 12, 1, true), glass);
    cup.position.set(x, ch / 2 - 0.02, z); scene.add(cup);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: new THREE.Color(3, 2.2, 1.4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    fl.position.set(x, h + 0.08, z); fl.scale.set(0.12, 0.24, 1); scene.add(fl);
    const light = new THREE.PointLight(cfg.theme.scene.lights.candle, 0.55 * PT_CANDLE, 5, 1); light.position.set(x, h + 0.3, z); scene.add(light);
    return { fl, light, seed: R() * 10 };
  });
  return (time: number) => {
    for (const c of candles) {
      const f = Math.sin(time * 9 + c.seed) * 0.5 + Math.sin(time * 23 + c.seed * 3) * 0.3;
      c.light.intensity = (0.55 + f * 0.08) * PT_CANDLE; c.fl.scale.set(0.12 + f * 0.01, 0.24 + f * 0.025, 1);
    }
  };
}

/** Out-of-focus lights far behind the table. */
export function addBokeh(scene: THREE.Scene) {
  const tex = radialSprite([[0, 'rgba(255,255,255,.75)'], [0.8, 'rgba(255,255,255,.65)'], [0.92, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
  for (let i = 0; i < 18; i++) {
    const warm = R();
    const color = new THREE.Color(1.1 * (0.6 + warm * 0.5), 0.5 + warm * 0.3, 0.35 + (1 - warm) * 0.3).multiplyScalar(0.12 + R() * 0.22);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    s.position.set((R() - 0.5) * 30, -0.5 + R() * 3.2, -10 - R() * 10); s.scale.setScalar(0.4 + R() * 0.9); scene.add(s);
  }
}

/** Dust drifting through the key light's beam. */
export function addDust(scene: THREE.Scene, pixelRatio: number, keyPos: THREE.Vector3) {
  const n = reduceMotion ? 1 : 420, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = (R() - 0.5) * 9; pos[i * 3 + 1] = R() * 4.5; pos[i * 3 + 2] = (R() - 0.4) * 7; seed[i] = R() * 100; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPR: { value: pixelRatio }, uK: { value: keyPos } },
    vertexShader: 'attribute float seed;uniform float uTime,uPR;uniform vec3 uK;varying float vA;void main(){vec3 p=position;p.x+=sin(uTime*.13+seed)*.5;p.y=mod(p.y+uTime*.05*(.4+fract(seed*.37)),4.5);p.z+=cos(uTime*.11+seed*1.7)*.5;vec3 dir=normalize(vec3(0.,-.4,.7)-uK);vec3 q=p-uK;float along=dot(q,dir);float off=length(q-dir*along);float inBeam=1.-smoothstep(.1*along,.25*along+.6,off);vA=(.12+inBeam*1.6)*(.5+.5*sin(uTime*1.3+seed*3.));vec4 mv=modelViewMatrix*vec4(p,1.);gl_PointSize=(1.5+fract(seed)*3.)*uPR*(7./-mv.z);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying float vA;void main(){float s=1.-smoothstep(0.,.5,length(gl_PointCoord-.5));gl_FragColor=vec4(vec3(1.,.8,.55)*s*vA*1.4,1.);}',
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const p = new THREE.Points(geo, m); p.frustumCulled = false; p.visible = !reduceMotion; scene.add(p);
  return (time: number) => { m.uniforms.uTime.value = time; };
}

/** Petals (or confetti, stars…) resting on the table, kept clear of the open card. */
export function addScatter(scene: THREE.Scene, spec: NonNullable<CardConfig['scene']['scatter']>, cardW: number, cardD: number) {
  const n = Math.max(1, spec.count);
  const m = new THREE.InstancedMesh(particleGeometry(spec.shape), new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.6 }), n);
  const d = new THREE.Object3D(), pc = spec.colors.map(c => new THREE.Color(c));
  for (let i = 0; i < n; i++) {
    let x: number, z: number;
    do { x = (R() - 0.5) * 8; z = -1.5 + R() * 5; } while (Math.abs(x) < cardW / 2 + 0.3 && z > -0.4 && z < cardD + 0.3);
    d.position.set(x, -0.015, z); d.rotation.set(-Math.PI / 2 + (R() - 0.5) * 0.3, (R() - 0.5) * 0.3, R() * 6); d.scale.setScalar(0.12 + R() * 0.08); d.updateMatrix();
    m.setMatrixAt(i, d.matrix); m.setColorAt(i, pc[i % pc.length]);
  }
  m.receiveShadow = true; scene.add(m);
}
