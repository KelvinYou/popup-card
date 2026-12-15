/**
 * Turns painted layer art into card textures, in the browser:
 *  - colour + alpha: chroma-green background keyed out and despilled, empty top rows cropped
 *  - orm: G = roughness, B = metalness (gold foil is metallic), half size
 *  - glow: emissive colour for the pixels the glow rule picks, half size
 * Pure functions on RGBA buffers so they run in a worker and in tests.
 */

export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** Pixels glow from `minValue` brightness, fully at `minValue + soft`. */
export interface GlowRule {
  minValue: number;
  soft: number;
  /** Hue range in degrees, exclusive. */
  hue?: [number, number];
  minSat?: number;
  maxSat?: number;
  /** Keep only bright points narrower than this many pixels (fairy lights, not a lit face). */
  pointsUnder?: number;
}

export interface FoilRule {
  hue: [number, number];
  minSat: number;
  minValue: number;
}

export interface ProcessOptions {
  keyed: boolean;
  foil: FoilRule;
  glow?: GlowRule;
}

export interface ProcessedLayer {
  color: RGBAImage;
  orm: RGBAImage;
  glow?: RGBAImage;
}

export const GLOW_PRESETS = {
  moon: { minValue: 0.72, soft: 0.2, maxSat: 0.45 },
  windows: { minValue: 0.7, soft: 0.2, hue: [25, 60], minSat: 0.35 },
  lights: { minValue: 0.84, soft: 0.12, hue: [20, 60], minSat: 0.15, pointsUnder: 15 },
} satisfies Record<string, GlowRule>;

export const DEFAULT_FOIL: FoilRule = { hue: [28, 58], minSat: 0.3, minValue: 0.42 };

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

function glowAt(rule: GlowRule, h: number, s: number, v: number): number {
  if (rule.hue && !(h > rule.hue[0] && h < rule.hue[1])) return 0;
  if (rule.minSat !== undefined && !(s > rule.minSat)) return 0;
  if (rule.maxSat !== undefined && !(s < rule.maxSat)) return 0;
  return clamp01((v - rule.minValue) / rule.soft);
}

/** Separable square min or max filter, edges clamped. */
export function rankFilter(src: Float32Array, w: number, h: number, radius: number, max: boolean): Float32Array<ArrayBuffer> {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const pick = max ? Math.max : Math.min;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let v = src[row + x];
      for (let d = 1; d <= radius; d++) {
        v = pick(v, src[row + Math.max(0, x - d)], src[row + Math.min(w - 1, x + d)]);
      }
      tmp[row + x] = v;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = tmp[y * w + x];
      for (let d = 1; d <= radius; d++) {
        v = pick(v, tmp[Math.max(0, y - d) * w + x], tmp[Math.min(h - 1, y + d) * w + x]);
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

/** 2×2 box downsample. */
export function halve(img: RGBAImage): RGBAImage {
  const w = Math.max(1, img.width >> 1), h = Math.max(1, img.height >> 1);
  const out = new Uint8ClampedArray(w * h * 4);
  const s = img.data, W = img.width, H = img.height;
  for (let y = 0; y < h; y++) {
    const y0 = Math.min(H - 1, y * 2), y1 = Math.min(H - 1, y * 2 + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.min(W - 1, x * 2), x1 = Math.min(W - 1, x * 2 + 1);
      const a = (y0 * W + x0) * 4, b = (y0 * W + x1) * 4, c = (y1 * W + x0) * 4, d = (y1 * W + x1) * 4;
      const o = (y * w + x) * 4;
      for (let k = 0; k < 4; k++) out[o + k] = (s[a + k] + s[b + k] + s[c + k] + s[d + k]) / 4;
    }
  }
  return { width: w, height: h, data: out };
}

export function processLayer(src: RGBAImage, o: ProcessOptions): ProcessedLayer {
  const { width: W, height: H, data } = src;
  const n = W * H;
  const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n), a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const R = data[i * 4] / 255, G = data[i * 4 + 1] / 255, B = data[i * 4 + 2] / 255;
    r[i] = R;
    b[i] = B;
    if (o.keyed) {
      const m = Math.max(R, B);
      a[i] = clamp01(1 - (G - m - 0.12) / 0.25);
      g[i] = Math.min(G, m + 0.02); // despill
    } else {
      a[i] = 1;
      g[i] = G;
    }
  }

  // crop the empty sky above a keyed cut-out so its bottom edge sits on the fold
  let top = 0;
  if (o.keyed) {
    find: for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (a[y * W + x] > 0.5) { top = Math.max(0, y - 4); break find; }
      }
    }
  }

  const h2 = H - top, m = W * h2, off = top * W;
  const color = new Uint8ClampedArray(m * 4);
  const orm = new Uint8ClampedArray(m * 4);
  const e = o.glow ? new Float32Array(m) : null;
  const f = o.foil;
  for (let j = 0; j < m; j++) {
    const i = j + off, R = r[i], G = g[i], B = b[i];
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B), d = mx - mn + 1e-6;
    const hue = 60 * (mx === R ? ((((G - B) / d) % 6) + 6) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4);
    const s = mx > 0 ? (mx - mn) / (mx + 1e-6) : 0;
    const k = j * 4;
    color[k] = R * 255; color[k + 1] = G * 255; color[k + 2] = B * 255; color[k + 3] = a[i] * 255;
    const gold = hue > f.hue[0] && hue < f.hue[1] && s > f.minSat && mx > f.minValue ? 1 : 0;
    orm[k + 1] = (0.84 - gold * 0.55) * 255; orm[k + 2] = gold * 255; orm[k + 3] = 255;
    if (e) e[j] = glowAt(o.glow!, hue, s, mx);
  }

  const out: ProcessedLayer = {
    color: { width: W, height: h2, data: color },
    orm: halve({ width: W, height: h2, data: orm }),
  };

  if (e) {
    let em: Float32Array<ArrayBuffer> = e;
    const pts = o.glow!.pointsUnder;
    if (pts) {
      // top-hat: drop bright areas wider than the window, then grow the points a little
      const rad = (pts - 1) >> 1;
      const opened = rankFilter(rankFilter(em, W, h2, rad, false), W, h2, rad, true);
      for (let j = 0; j < m; j++) em[j] = Math.max(0, em[j] - opened[j]);
      em = rankFilter(em, W, h2, 1, true);
    }
    const glow = new Uint8ClampedArray(m * 4);
    for (let j = 0; j < m; j++) {
      const v = a[j + off] > 0.5 ? em[j] : 0, k = j * 4;
      glow[k] = color[k] * v; glow[k + 1] = color[k + 1] * v; glow[k + 2] = color[k + 2] * v; glow[k + 3] = 255;
    }
    out.glow = halve({ width: W, height: h2, data: glow });
  }
  return out;
}
