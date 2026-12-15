import { ApiError, fn, storage } from './client';
import type { EditCredentials } from './cards';
import type { DraftPhoto } from '../draft';

export const MAX_BYTES = 400 * 1024;
export const LONG_EDGE = 1600;
export const THUMB_EDGE = 480;

/** Size that fits the long edge into `edge` without enlarging. */
export function fitSize(w: number, h: number, edge: number) {
  const k = Math.min(1, edge / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

type Format = { type: 'image/webp' | 'image/jpeg'; ext: 'webp' | 'jpg' };
const WEBP: Format = { type: 'image/webp', ext: 'webp' }, JPEG: Format = { type: 'image/jpeg', ext: 'jpg' };

const toBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>(r => c.toBlob(r, type, q));

/** Encode a canvas, trying WebP first. iOS Safari silently returns PNG for WebP, so check `blob.type` and fall back to JPEG. */
async function encode(c: HTMLCanvasElement, maxBytes: number, want?: Format) {
  let fmt = want ?? WEBP, q = fmt === WEBP ? 0.8 : 0.85;
  let blob = await toBlob(c, fmt.type, q);
  if (!blob || blob.type !== fmt.type) { fmt = JPEG; q = 0.85; blob = await toBlob(c, fmt.type, q); }
  for (let i = 0; blob && blob.size > maxBytes && q > 0.4 && i < 4; i++) { q -= 0.12; blob = await toBlob(c, fmt.type, q); }
  if (!blob) throw new Error('encode_failed');
  return { blob, fmt };
}

function draw(bmp: ImageBitmap, edge: number) {
  const { w, h } = fitSize(bmp.width, bmp.height, edge);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); // JPEG has no alpha
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, w, h);
  return c;
}

/** Resize and re-encode a picked file: long edge 1600 px, ≤ 400 KB, plus a 480 px thumbnail. Phone photos keep their orientation. */
export async function compressPhoto(file: File) {
  if (!/^image\//.test(file.type)) throw new ApiError('not_image', 0);
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const main = await encode(draw(bmp, LONG_EDGE), MAX_BYTES);
    // the thumbnail's file name shares the photo's extension, so it must use the same format
    const thumb = await encode(draw(bmp, THUMB_EDGE), 60 * 1024, main.fmt);
    if (thumb.fmt.ext !== main.fmt.ext) throw new Error('format_mismatch');
    return { main: main.blob, thumb: thumb.blob, ext: main.fmt.ext, w: bmp.width, h: bmp.height };
  } finally { bmp.close(); }
}

/** Object URLs of thumbnails compressed in this session, by storage path: the editor shows these right after an upload instead of fetching them back. */
export const localThumbs = new Map<string, string>();

/** Compress, ask for signed upload URLs, upload both files. Returns the draft entry. */
export async function uploadPhoto(creds: EditCredentials, file: File): Promise<DraftPhoto> {
  const c = await compressPhoto(file);
  const urls = await fn<{ photo: { path: string; token: string }; thumb: { path: string; token: string } }>('sign-upload', { ...creds, ext: c.ext });
  const bucket = (await storage()).from('card-photos');
  for (const [u, blob] of [[urls.photo, c.main], [urls.thumb, c.thumb]] as const) {
    const { error } = await bucket.uploadToSignedUrl(u.path, u.token, blob, { contentType: blob.type });
    if (error) throw new ApiError('upload_failed', 0);
  }
  localThumbs.set(urls.photo.path, URL.createObjectURL(c.thumb));
  return { path: urls.photo.path, w: c.w, h: c.h, focus: { x: 0.5, y: 0.5 } };
}
