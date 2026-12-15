import * as THREE from 'three';
import type { Motif, ParticleShape } from '../config/types';

export type Ctx = CanvasRenderingContext2D;
export const R = Math.random;
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isPhone = Math.min(innerWidth, innerHeight) < 600;

export function cv(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

export function canvasTex(c: HTMLCanvasElement, srgb: boolean, aniso: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/** Heart in a box s wide, s tall: top-centre dip at y+.3s, point at y+s. */
export function heartPath(g: Ctx, x: number, y: number, s: number) {
  g.moveTo(x, y + s * 0.3);
  g.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
  g.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.78, x, y + s);
  g.bezierCurveTo(x, y + s * 0.78, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
  g.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
}

export function starPath(g: Ctx, x: number, y: number, s: number) {
  const cy = y + s * 0.53, outer = s * 0.5, inner = outer * 0.42;
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? inner : outer;
    const px = x + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    if (k) g.lineTo(px, py); else g.moveTo(px, py);
  }
  g.closePath();
}

/** The theme motif centred on x, filling y..y+s. Call inside beginPath(). */
export function motifPath(g: Ctx, motif: Motif, x: number, y: number, s: number) {
  if (motif === 'heart') heartPath(g, x, y, s);
  else if (motif === 'star') starPath(g, x, y, s);
  else { g.moveTo(x + s * 0.42, y + s * 0.5); g.arc(x, y + s * 0.5, s * 0.42, 0, Math.PI * 2); }
}

/** SVG path data (24×24 box) for the motif, used by the DOM buttons and seal. */
export const MOTIF_SVG: Record<Motif, string> = {
  heart: 'M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.6 4.5c2.1 0 3.9 1.3 5.4 3.3 1.5-2 3.3-3.3 5.4-3.3 3.6 0 5.7 3.8 4.2 7.2C19.5 16.4 12 21 12 21z',
  star: 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z',
  circle: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z',
};

function leaf(g: Ctx, x: number, y: number, l: number, a: number) {
  g.save(); g.translate(x, y); g.rotate(a); g.beginPath();
  g.moveTo(0, 0); g.quadraticCurveTo(l * 0.5, -l * 0.32, l, 0); g.quadraticCurveTo(l * 0.5, l * 0.32, 0, 0);
  g.restore();
}

/** Gold filigree corner. */
function curl(g: Ctx, x: number, y: number, s: number, flipX: boolean, flipY: boolean) {
  g.save(); g.translate(x, y); g.scale(flipX ? -s : s, flipY ? -s : s);
  g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 60); g.bezierCurveTo(0, 20, 20, 0, 60, 0); g.stroke();
  g.beginPath(); g.moveTo(14, 70); g.bezierCurveTo(10, 36, 30, 16, 70, 14); g.stroke();
  g.beginPath(); g.moveTo(60, 0); g.bezierCurveTo(110, 0, 120, 40, 96, 46); g.bezierCurveTo(80, 50, 76, 30, 90, 28); g.stroke();
  g.beginPath(); g.moveTo(0, 60); g.bezierCurveTo(0, 110, 40, 120, 46, 96); g.bezierCurveTo(50, 80, 30, 76, 28, 90); g.stroke();
  for (const [lx, ly, l, a] of [[34, 34, 22, -0.8], [120, 16, 18, 0.3], [16, 120, 18, 1.3], [70, 48, 14, -0.2], [48, 70, 14, 1.8]]) { leaf(g, lx, ly, l, a); g.fill(); }
  g.beginPath(); g.arc(10, 10, 5, 0, 7); g.fill();
  g.restore();
}

/** Double rule with filigree corners. */
export function frame(g: Ctx, w: number, h: number, ink: string, inset = 30, s = 0.9) {
  g.strokeStyle = g.fillStyle = ink;
  g.lineWidth = 3; g.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
  g.lineWidth = 1.5; g.strokeRect(inset + 12, inset + 12, w - inset * 2 - 24, h - inset * 2 - 24);
  curl(g, inset + 6, inset + 6, s, false, false); curl(g, w - inset - 6, inset + 6, s, true, false);
  curl(g, inset + 6, h - inset - 6, s, false, true); curl(g, w - inset - 6, h - inset - 6, s, true, true);
}

/** Flat geometry for a particle, about one unit across. */
export function particleGeometry(shape: ParticleShape): THREE.BufferGeometry {
  const s = new THREE.Shape();
  if (shape === 'heart') {
    s.moveTo(0, -0.3);
    s.bezierCurveTo(-0.05, -0.18, -0.5, 0.05, -0.5, 0.3); s.bezierCurveTo(-0.5, 0.55, -0.15, 0.6, 0, 0.38);
    s.bezierCurveTo(0.15, 0.6, 0.5, 0.55, 0.5, 0.3); s.bezierCurveTo(0.5, 0.05, 0.05, -0.18, 0, -0.3);
  } else if (shape === 'petal') {
    s.moveTo(0, -0.5); s.bezierCurveTo(0.45, -0.3, 0.5, 0.3, 0, 0.5); s.bezierCurveTo(-0.5, 0.3, -0.45, -0.3, 0, -0.5);
  } else if (shape === 'star') {
    for (let k = 0; k < 10; k++) {
      const a = Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 0.21 : 0.5;
      if (k) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  } else {
    return new THREE.PlaneGeometry(0.7, 0.38);
  }
  return new THREE.ShapeGeometry(s, 10);
}
