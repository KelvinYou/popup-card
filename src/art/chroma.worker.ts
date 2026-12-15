import { processLayer, type ProcessOptions, type ProcessedLayer } from './chroma';

interface Job { url: string; opts: ProcessOptions }

const ctx = self as unknown as {
  onmessage: (e: MessageEvent<Job>) => void;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
};

ctx.onmessage = async ({ data: { url, opts } }) => {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    const bmp = await createImageBitmap(await res.blob());
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) throw new Error('no 2d context in worker');
    g.drawImage(bmp, 0, 0);
    const img = g.getImageData(0, 0, bmp.width, bmp.height);
    const out: ProcessedLayer = processLayer({ width: img.width, height: img.height, data: img.data }, opts);
    const transfer = [out.color.data.buffer, out.orm.data.buffer, ...(out.glow ? [out.glow.data.buffer] : [])];
    ctx.postMessage({ out }, transfer);
  } catch (err) {
    ctx.postMessage({ error: String(err) });
  }
};
