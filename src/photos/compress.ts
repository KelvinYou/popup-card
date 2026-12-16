export const MAX_EDGE = 1600, THUMB_EDGE = 480, TARGET_BYTES = 400 * 1024;

/** Scale (w, h) down so the long edge is at most `max`; never upscales. */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export interface Compressed { photo: Blob; thumb: Blob; ext: 'webp' | 'jpg'; w: number; h: number }

function toBlob(c: HTMLCanvasElement, type: string, q: number): Promise<Blob | null> {
  return new Promise(r => c.toBlob(r, type, q));
}
function draw(bmp: ImageBitmap, edge: number): HTMLCanvasElement {
  const { w, h } = fitSize(bmp.width, bmp.height, edge);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h);
  return c;
}

/**
 * Phone photo → upload-ready WebP (or JPEG when the browser can't encode WebP, e.g. some iOS Safari builds,
 * which silently return PNG). Orientation comes from EXIF via createImageBitmap. Quality drops once if over budget.
 */
export async function compressPhoto(file: File): Promise<Compressed> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const main = draw(bmp, MAX_EDGE), thumb = draw(bmp, THUMB_EDGE);
    const probe = await toBlob(thumb, 'image/webp', 0.8);
    const webp = probe?.type === 'image/webp';
    const [type, ext, q1, q2] = webp ? ['image/webp', 'webp', 0.8, 0.6] as const : ['image/jpeg', 'jpg', 0.85, 0.65] as const;
    let photo = await toBlob(main, type, q1);
    if (photo && photo.size > TARGET_BYTES) photo = await toBlob(main, type, q2) ?? photo;
    const th = await toBlob(thumb, type, q1);
    if (!photo || !th) throw new Error('encode_failed');
    return { photo, thumb: th, ext, w: main.width, h: main.height };
  } finally { bmp.close(); }
}
