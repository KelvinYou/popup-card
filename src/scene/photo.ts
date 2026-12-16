import * as THREE from 'three';
import type { PhotoRef } from '../config/types';
import { coverCrop } from './crop';
import { cv, canvasTex } from './kit';
import { fitText } from './sheets';

/** Frame (paper, in cm-ish world units) and the photo window inside it. */
export const POLAROID = { W: 0.66, H: 0.8, win: { x: 0.04, y: 0.04, w: 0.58, h: 0.58 } };

export async function loadPhotoTexture(url: string, aniso: number): Promise<THREE.Texture> {
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
  const t = await loader.loadAsync(url);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}

/** A tilted polaroid: ivory paper frame with an optional handwritten caption, and the photo cropped into its window. */
export function buildPolaroid(photo: PhotoRef, tex: THREE.Texture, script: string, aniso: number) {
  const { W, H, win } = POLAROID;
  const [c, g] = cv(330, 400);
  const gr = g.createLinearGradient(0, 0, 330, 400); gr.addColorStop(0, '#fffdf8'); gr.addColorStop(1, '#f1e8d8');
  g.fillStyle = gr; g.fillRect(0, 0, 330, 400);
  if (photo.caption) { g.fillStyle = '#4a3a3a'; g.textAlign = 'center'; fitText(g, photo.caption, `500 {px}px ${script}`, 34, 280, 165, 372, 1, 18); }
  const paper = new THREE.MeshStandardMaterial({ map: canvasTex(c, true, aniso), roughness: 0.9, metalness: 0 });
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(W, H), paper);

  const crop = coverCrop(photo.w / photo.h, win.w / win.h, photo.focus);
  tex.repeat.set(crop.repeat.x, crop.repeat.y); tex.offset.set(crop.offset.x, crop.offset.y);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(win.w, win.h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0 }));
  pic.position.set(-W / 2 + win.x + win.w / 2, H / 2 - win.y - win.h / 2, 0.002);
  const g2 = new THREE.Group(); g2.add(frame, pic);
  g2.position.y = H / 2;
  for (const m of [frame, pic]) { m.castShadow = true; m.receiveShadow = true; }
  return g2;
}
