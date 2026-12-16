import { wrapLines } from './wrap';
import * as THREE from 'three';
import type { CardConfig, CardText } from '../config/types';
import type { LayerTextures } from '../art/load';
import { R, cv, canvasTex, frame, isPhone, motifPath, type Ctx } from './kit';

const PAPER = 'rgb(0,214,0)', FOIL = 'rgb(0,70,255)'; // orm: G = roughness, B = metalness

interface SheetSpec {
  w?: number; h?: number; flip?: boolean;
  draw?: (g: Ctx) => void;
  /** paints foil shapes in `ink` */
  foil?: (g: Ctx, ink: string) => void;
}

/** A sheet of card stock drawn on canvas: colour, gold foil (metallic, glossy), paper fibre. */
function sheet({ w = 1024, h = 768, flip = false, draw, foil }: SheetSpec, foilStops: string[], aniso: number) {
  const k = isPhone ? 1.25 : 1.6;
  const mk = (s: number): [HTMLCanvasElement, Ctx] => {
    const [c, g] = cv(Math.round(w * s), Math.round(h * s));
    g.scale(s, s);
    if (flip) { g.translate(w, h); g.rotate(Math.PI); }
    return [c, g];
  };
  const [c, g] = mk(k);
  draw?.(g);
  if (foil) {
    const [m, mg] = mk(k); foil(mg, '#fff');
    const [gc, gg] = cv(c.width, c.height);
    const gr = gg.createLinearGradient(0, 0, c.width, c.height * 0.6);
    foilStops.forEach((s, i, a) => gr.addColorStop(i / (a.length - 1), s));
    gg.fillStyle = gr; gg.fillRect(0, 0, c.width, c.height);
    gg.globalCompositeOperation = 'destination-in'; gg.drawImage(m, 0, 0);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(gc, 0, 0); g.restore();
  }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop';
  for (let i = 0, n = (c.width * c.height) / 90; i < n; i++) {
    g.fillStyle = R() < 0.5 ? 'rgba(255,240,230,.045)' : 'rgba(30,0,10,.06)';
    g.fillRect(R() * c.width, R() * c.height, 2, 2);
  }
  g.restore();
  const [o, og] = mk(1);
  og.fillStyle = PAPER; og.fillRect(-w, -h, w * 3, h * 3);
  if (foil) foil(og, FOIL);
  const orm = canvasTex(o, false, aniso);
  return new THREE.MeshStandardMaterial({ map: canvasTex(c, true, aniso), roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, envMapIntensity: 1.5 });
}

export function coverMaterial(cfg: CardConfig, text: CardText, aniso: number) {
  const { scene: s, motif, fonts } = cfg.theme;
  return sheet({
    flip: true,
    draw(g) {
      const gr = g.createRadialGradient(512, 360, 50, 512, 384, 700);
      gr.addColorStop(0, s.cover[0]); gr.addColorStop(1, s.cover[1]);
      g.fillStyle = gr; g.fillRect(0, 0, 1024, 768);
      g.fillStyle = s.coverPattern;
      for (let y = 70; y < 720; y += 52) for (let x = ((y / 52) % 2) * 30 + 70; x < 980; x += 60) { g.beginPath(); motifPath(g, motif, x, y, 12); g.fill(); }
    },
    foil(g, ink) {
      frame(g, 1024, 768, ink, 34, 1);
      g.strokeStyle = g.fillStyle = ink;
      g.beginPath(); motifPath(g, motif, 512, 120, 220); g.lineWidth = 5; g.stroke();
      g.beginPath(); motifPath(g, motif, 512, 150, 160); g.fill();
      g.textAlign = 'center';
      fitText(g, text.coverTitle, `500 italic {px}px ${fonts.display}`, 96, 820, 512, 478);
      fitText(g, text.coverName, `600 {px}px ${fonts.script}`, 70, 820, 512, 590);
      g.lineWidth = 2; g.beginPath(); g.moveTo(380, 520); g.lineTo(644, 520); g.stroke();
    },
  }, s.foil, aniso);
}

export function baseMaterial(cfg: CardConfig, text: CardText, aniso: number) {
  const { scene: s, motif, fonts } = cfg.theme;
  return sheet({
    draw(g) {
      const gr = g.createLinearGradient(0, 0, 0, 768);
      gr.addColorStop(0, s.base[0]); gr.addColorStop(1, s.base[1]);
      g.fillStyle = gr; g.fillRect(0, 0, 1024, 768);
      g.fillStyle = s.basePattern;
      for (let y = 40; y < 600; y += 60) for (let x = ((y / 60) % 2) * 40 + 20; x < 1024; x += 80) { g.beginPath(); motifPath(g, motif, x, y, 14); g.fill(); }
    },
    foil(g, ink) {
      frame(g, 1024, 768, ink, 26, 0.8);
      g.fillStyle = ink; g.textAlign = 'center';
      if (text.baseLine) fitText(g, text.baseLine, `500 italic {px}px ${fonts.display}`, 44, 860, 512, 640);
    },
  }, s.foil, aniso);
}

/** Fill text at `px`: wrap to at most `maxLines`, then shrink (down to `minPx`) until it fits `maxW`. `y` is the last line's baseline, so extra lines grow upward. */
export function fitText(g: Ctx, s: string, font: string, px: number, maxW: number, x: number, y: number, maxLines = 2, minPx = 18) {
  let size = px, lines: string[] = [];
  for (; size >= minPx; size -= 2) {
    g.font = font.replace('{px}', String(size));
    lines = wrapLines(s, maxW, t => g.measureText(t).width);
    if (lines.length <= maxLines) break;
  }
  if (lines.length > maxLines) {
    size = minPx; g.font = font.replace('{px}', String(size));
    lines = lines.slice(0, maxLines);
    lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/, '…');
  }
  const lh = size * 1.18;
  lines.forEach((ln, i) => g.fillText(ln, x, y + (i - (lines.length - 1)) * lh));
}

/** PBR material for keyed layer art: colour, foil from the orm map, optional glow. */
export function artMaterial(t: LayerTextures, cut: boolean) {
  const mat = new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.orm, metalnessMap: t.orm, roughness: 1, metalness: 1, envMapIntensity: 1.5 });
  if (t.glow) { mat.emissiveMap = t.glow; mat.emissive = new THREE.Color(1, 1, 1); mat.emissiveIntensity = 0; }
  if (cut) { mat.alphaTest = 0.5; mat.side = THREE.DoubleSide; }
  return mat;
}
