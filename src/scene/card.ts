import * as THREE from 'three';
import type { PopupLayer } from '../config/types';
import type { LayerTextures } from '../art/load';
import { R } from './kit';
import { POLAROID } from './photo';

export const CARD = { W: 3.2, D: 2.4, H: 2.4, T: 0.02 };

export interface CardParts {
  cover: THREE.Material;
  base: THREE.Material;
  backdrop: THREE.MeshStandardMaterial;
  edge: string;
  layers: { cfg: PopupLayer; tex: LayerTextures; mat: THREE.MeshStandardMaterial }[];
  stars: number;
  pixelRatio: number;
  /** A polaroid standing in the card, in front of the pop-ups. */
  photo?: THREE.Texture;
}

/** The card: base on the table, back panel hinged at the spine, pop-up layers folding with it. */
export function buildCard(scene: THREE.Scene, p: CardParts) {
  const { W, D, H, T } = CARD;
  const card = new THREE.Group(); scene.add(card);
  const edge = new THREE.MeshStandardMaterial({ color: p.edge, roughness: 0.35, metalness: 0.8, envMapIntensity: 1.2 });

  const baseGeo = new THREE.BoxGeometry(W, T, D); baseGeo.translate(0, -T / 2, D / 2);
  const base = new THREE.Mesh(baseGeo, [edge, edge, p.base, edge, edge, edge]);
  base.receiveShadow = base.castShadow = true; card.add(base);

  const backGeo = new THREE.BoxGeometry(W, H, T); backGeo.translate(0, H / 2, 0);
  const back = new THREE.Mesh(backGeo, [edge, edge, edge, edge, p.backdrop, p.cover]);
  back.castShadow = back.receiveShadow = true;
  const backPivot = new THREE.Group(); backPivot.add(back); card.add(backPivot);

  // twinkling stars over the backdrop
  const n = Math.max(1, p.stars), pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = (R() - 0.5) * W * 0.9; pos[i * 3 + 1] = H * (0.45 + R() * 0.5); pos[i * 3 + 2] = T / 2 + 0.006; seed[i] = R() * 50; }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); starGeo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPR: { value: p.pixelRatio }, uOn: { value: 0 } },
    vertexShader: 'attribute float seed;uniform float uTime,uPR;varying float vT;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vT=pow(.5+.5*sin(uTime*(1.5+fract(seed)*2.)+seed),3.);gl_PointSize=(3.+5.*vT)*uPR*(6./-mv.z);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'uniform float uOn;varying float vT;void main(){vec2 p=gl_PointCoord-.5;float d=length(p);float s=max(0.,1.-d*2.);s=s*s+max(0.,.06-abs(p.x)*abs(p.y)*4.)*4.*step(d,.5);gl_FragColor=vec4(vec3(1.,.9,.75)*s*(.4+vT*3.)*uOn,1.);}',
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const stars = new THREE.Points(starGeo, starMat); stars.visible = p.stars > 0; backPivot.add(stars);

  const pivots = p.layers.map(({ cfg, tex, mat }, i) => {
    const h = Math.min(cfg.maxHeight, cfg.width / tex.aspect);
    const geo = new THREE.PlaneGeometry(cfg.width, h); geo.translate(0, h / 2 + (cfg.lift ?? 0), 0);
    const m = new THREE.Mesh(geo, mat);
    m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex.map, alphaTest: 0.5 });
    m.castShadow = m.receiveShadow = true;
    const pivot = new THREE.Group(); pivot.position.set(0, 0.004 * (i + 1), cfg.depth); pivot.add(m); card.add(pivot);
    return pivot;
  });

  if (p.photo) {
    const mat = new THREE.MeshStandardMaterial({ map: p.photo, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(POLAROID.w, POLAROID.h); geo.translate(0, POLAROID.h / 2, 0);
    const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true;
    m.rotation.set(-0.22, 0, 0.13); // leans back against the art, slightly crooked
    const pivot = new THREE.Group(); pivot.position.set(-W * 0.3, 0.004 * (p.layers.length + 2), D * 0.62); pivot.add(m); card.add(pivot);
    pivots.push(pivot);
  }

  return {
    stars: starMat,
    /** alpha: 0 closed → π/2 open */
    setOpen(alpha: number) {
      backPivot.rotation.x = Math.PI / 2 - alpha;
      backPivot.position.y = 0.03 * Math.cos(alpha);
      for (const pv of pivots) pv.rotation.x = Math.PI / 2 - alpha;
    },
    /** Particles land on the base inside the card, else on the table. */
    floorAt: (x: number, z: number) => (Math.abs(x) < W / 2 && z > 0 && z < D ? 0.003 : -0.018),
  };
}
