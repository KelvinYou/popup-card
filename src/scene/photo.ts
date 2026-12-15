import * as THREE from 'three';
import { canvasTex, cv } from './kit';
import { coverCrop } from './crop';

export const POLAROID = { w: 0.84, h: 1.02 };

/** A white-bordered instant photo on canvas. The picture is cropped to fill the window, keeping `focus` in frame. */
export async function polaroidTexture(url: string, focus: { x: number; y: number }, aniso: number): Promise<THREE.CanvasTexture> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  const W = 512, H = Math.round((W * POLAROID.h) / POLAROID.w), m = 30;
  const [c, g] = cv(W, H);
  g.fillStyle = '#fbf7ee'; g.fillRect(0, 0, W, H);
  const bw = W - m * 2, bh = bw; // square window, wider border at the bottom like a real instant photo
  const { sx, sy, sw, sh } = coverCrop(img.naturalWidth, img.naturalHeight, bw, bh, focus);
  g.drawImage(img, sx, sy, sw, sh, m, m, bw, bh);
  g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2; g.strokeRect(m, m, bw, bh);
  return canvasTex(c, true, aniso);
}
