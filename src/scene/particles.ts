import * as THREE from 'three';
import type { ParticleSet } from '../config/types';
import { R, particleGeometry, reduceMotion } from './kit';

export interface Sparks { emit(x: number, y: number, z: number): void; update(dt: number): void }

/** Tiny glints left behind by flying particles. */
export function createSparks(scene: THREE.Scene, pixelRatio: number): Sparks {
  const n = reduceMotion ? 1 : 700, pos = new Float32Array(n * 3), life = new Float32Array(n), vel = new Float32Array(n * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('life', new THREE.BufferAttribute(life, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uPR: { value: pixelRatio } },
    vertexShader: 'attribute float life;uniform float uPR;varying float vL;void main(){vL=life;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=life>0.?(2.+6.*life)*uPR*(6./-mv.z):0.;gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying float vL;void main(){vec2 p=gl_PointCoord-.5;float d=length(p);float s=1.-smoothstep(0.,.5,d);s=s*s+max(0.,.05-abs(p.x*p.y)*3.)*6.*step(d,.5);gl_FragColor=vec4(vec3(1.,.78,.45)*s*vL*2.2,1.);}',
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const p = new THREE.Points(geo, m); p.frustumCulled = false; scene.add(p);
  let at = 0;
  return {
    emit(x, y, z) {
      const i = at++ % n;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel[i * 3] = (R() - 0.5) * 0.3; vel[i * 3 + 1] = (R() - 0.2) * 0.3; vel[i * 3 + 2] = (R() - 0.5) * 0.3; life[i] = 1;
    },
    update(dt) {
      for (let i = 0; i < n; i++) if (life[i] > 0) {
        life[i] = Math.max(0, life[i] - dt * 1.1);
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = geo.attributes.life.needsUpdate = true;
    },
  };
}

export interface Flock {
  burst(count: number): void;
  helix(count: number): void;
  rain(): void;
  clear(): void;
  update(dt: number, time: number): void;
}

const enum Mode { Idle, Fly, Rest, Helix }

/**
 * A pool of instanced particles: bursts that swirl and settle, a double helix
 * that spirals up around the card, and gentle rain. Landed ones rest, then shrink away.
 */
export function createFlock(scene: THREE.Scene, spec: ParticleSet, origin: THREE.Vector3, floorAt: (x: number, z: number) => number, sparks: Sparks): Flock {
  const n = Math.max(reduceMotion ? 0 : spec.count, 1);
  const mat = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    metalness: spec.metallic ? 0.7 : 0, roughness: spec.metallic ? 0.3 : 0.5, envMapIntensity: spec.metallic ? 1.3 : 0.7,
    emissive: spec.emissive ?? '#000000', emissiveIntensity: spec.emissiveIntensity ?? 0,
  });
  const mesh = new THREE.InstancedMesh(particleGeometry(spec.shape), mat, n);
  mesh.castShadow = true; mesh.frustumCulled = false; scene.add(mesh);
  const P = new Float32Array(n * 3), V = new Float32Array(n * 3), Q = new Float32Array(n * 3), S = new Float32Array(n * 3);
  const age = new Float32Array(n), mode = new Uint8Array(n), K = new Float32Array(n), swirl = new Float32Array(n), rest = new Float32Array(n);
  const hx = new Float32Array(n * 3); // helix: phase, radius offset, duration
  const d = new THREE.Object3D();
  const cc = spec.colors.map(c => new THREE.Color(c));
  let cur = 0;
  for (let i = 0; i < n; i++) { mesh.setColorAt(i, cc[i % cc.length]); K[i] = spec.size * (0.7 + R() * 0.6); }

  const free = () => {
    for (let k = 0; k < n; k++) { const i = (cur + k) % n; if (!mode[i]) { cur = i + 1; return i; } }
    return cur++ % n;
  };
  const init = (i: number, p: number[], v: number[], sw: number) => {
    const j = i * 3;
    P[j] = p[0]; P[j + 1] = p[1]; P[j + 2] = p[2]; V[j] = v[0]; V[j + 1] = v[1]; V[j + 2] = v[2];
    Q[j] = R() * 6; Q[j + 1] = R() * 6; Q[j + 2] = R() * 6; S[j] = (R() - 0.5) * 8; S[j + 1] = (R() - 0.5) * 8; S[j + 2] = (R() - 0.5) * 5;
    age[i] = 0; mode[i] = Mode.Fly; swirl[i] = sw; rest[i] = 6 + R() * 6;
  };
  const O = origin;

  return {
    burst(count) {
      for (let c = 0; c < count; c++) {
        const a = R() * 6.283, r = 0.4 + R() * 0.9;
        init(free(), [O.x + (R() - 0.5) * 1.6, O.y + (R() - 0.5) * 0.3, O.z + (R() - 0.5) * 0.5], [Math.cos(a) * r, 3.6 + R() * 2.4, Math.sin(a) * r * 0.7 + 0.25], 5 + R() * 3);
      }
    },
    helix(count) {
      for (let c = 0; c < count; c++) {
        const i = free(), j = i * 3;
        init(i, [O.x, O.y, O.z], [0, 0, 0], 0);
        mode[i] = Mode.Helix; age[i] = -(c / count) * 1.6;
        hx[j] = (c % 2) * Math.PI + (R() - 0.5) * 0.5; hx[j + 1] = (R() - 0.5) * 0.35; hx[j + 2] = 2.4 + R() * 0.5;
      }
    },
    rain() { init(free(), [(R() - 0.5) * 7, 4.5 + R() * 2, (R() - 0.3) * 4.5], [0, -0.2, 0], 0); },
    clear() { for (let i = 0; i < n; i++) if (mode[i] === Mode.Fly || mode[i] === Mode.Helix) mode[i] = Mode.Idle; },
    update(dt, time) {
      for (let i = 0; i < n; i++) {
        const j = i * 3;
        if (mode[i] === Mode.Fly) {
          age[i] += dt;
          const rx = P[j] - O.x, rz = P[j + 2] - O.z, sw = swirl[i] * Math.exp(-age[i] * 1.3);
          V[j] += -rz * sw * dt; V[j + 2] += rx * sw * dt;
          V[j + 1] -= 2.6 * dt;
          const drag = Math.exp(-(V[j + 1] > 0 ? 0.9 : 3.4) * dt);
          V[j] *= drag; V[j + 1] *= drag; V[j + 2] *= drag;
          P[j] += (V[j] + Math.sin(time * 2.3 + i) * 0.35) * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += (V[j + 2] + Math.cos(time * 1.9 + i * 1.3) * 0.25) * dt;
          Q[j] += S[j] * dt; Q[j + 1] += S[j + 1] * dt; Q[j + 2] += S[j + 2] * dt;
          if (spec.sparkle && age[i] < 1.8 && R() < 0.07) sparks.emit(P[j], P[j + 1], P[j + 2]);
          const f = floorAt(P[j], P[j + 2]);
          if (P[j + 1] < f + 0.004 && V[j + 1] < 0) {
            mode[i] = Mode.Rest; P[j + 1] = f + 0.001 * ((i % 7) + 1);
            Q[j] = -Math.PI / 2 + (R() - 0.5) * 0.3; Q[j + 1] = (R() - 0.5) * 0.3; age[i] = 0;
          }
        } else if (mode[i] === Mode.Helix) {
          age[i] += dt;
          const u = Math.max(0, age[i]) / hx[j + 2], th = hx[j] + u * 7.2, r = 0.45 + u * 1.5 + hx[j + 1];
          const nx = O.x + Math.cos(th) * r, ny = O.y - 0.15 + u * 2.7 - u * u * 0.5, nz = O.z + Math.sin(th) * r * 0.75;
          if (age[i] > 0 && R() < 0.25) sparks.emit(nx, ny, nz);
          if (u >= 1) { mode[i] = Mode.Fly; V[j] = ((nx - P[j]) / dt) * 0.5; V[j + 1] = 0.4; V[j + 2] = ((nz - P[j + 2]) / dt) * 0.5; age[i] = 3; }
          P[j] = nx; P[j + 1] = ny; P[j + 2] = nz;
          Q[j] += S[j] * dt * 0.5; Q[j + 1] += S[j + 1] * dt * 0.5; Q[j + 2] += S[j + 2] * dt * 0.3;
        } else if (mode[i] === Mode.Rest) {
          age[i] += dt; if (age[i] > rest[i] + 1.5) mode[i] = Mode.Idle;
        }
        let s = mode[i] ? K[i] : 0;
        if (mode[i] === Mode.Fly) s *= Math.min(1, age[i] * 4);
        if (mode[i] === Mode.Helix) s *= age[i] < 0 ? 0 : Math.min(1, age[i] * 5);
        if (mode[i] === Mode.Rest && age[i] > rest[i]) s *= 1 - (age[i] - rest[i]) / 1.5;
        d.position.set(P[j], P[j + 1], P[j + 2]); d.rotation.set(Q[j], Q[j + 1], Q[j + 2]); d.scale.setScalar(Math.max(s, 0)); d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
