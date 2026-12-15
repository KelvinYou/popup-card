import * as THREE from 'three';
import ChromaWorker from './chroma.worker?worker';
import { GLOW_PRESETS, processLayer, type FoilRule, type ProcessOptions, type ProcessedLayer, type RGBAImage } from './chroma';
import type { LayerArt } from '../config/types';

export interface LayerTextures {
  map: THREE.DataTexture;
  orm: THREE.DataTexture;
  glow?: THREE.DataTexture;
  /** width / height of the keyed, cropped art */
  aspect: number;
}

function inWorker(url: string, opts: ProcessOptions): Promise<ProcessedLayer> {
  return new Promise((ok, no) => {
    const w = new ChromaWorker();
    w.onmessage = (e: MessageEvent<{ out?: ProcessedLayer; error?: string }>) => {
      w.terminate();
      if (e.data.out) ok(e.data.out); else no(new Error(e.data.error));
    };
    w.onerror = ev => { w.terminate(); no(new Error(ev.message || 'worker failed')); };
    w.postMessage({ url, opts });
  });
}

async function onMainThread(url: string, opts: ProcessOptions): Promise<ProcessedLayer> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  return processLayer({ width: d.width, height: d.height, data: d.data }, opts);
}

// Raw RGBA straight to the GPU: no canvas premultiply, so keyed edges keep their colour.
function toTexture(img: RGBAImage, srgb: boolean, aniso: number): THREE.DataTexture {
  const t = new THREE.DataTexture(img.data, img.width, img.height, THREE.RGBAFormat);
  t.flipY = true;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

export async function loadLayer(art: Pick<LayerArt, 'src' | 'glow'> & { keyed: boolean }, foil: FoilRule, aniso: number): Promise<LayerTextures> {
  const url = new URL(art.src, document.baseURI).href;
  const glow = typeof art.glow === 'string' ? GLOW_PRESETS[art.glow] : art.glow;
  const opts: ProcessOptions = { keyed: art.keyed, foil, glow };
  let out: ProcessedLayer;
  try {
    if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') throw new Error('no worker canvas');
    out = await inWorker(url, opts);
  } catch (e) {
    console.info('[popup-card] keying on the main thread:', (e as Error).message);
    out = await onMainThread(url, opts);
  }
  return {
    map: toTexture(out.color, true, aniso),
    orm: toTexture(out.orm, false, aniso),
    glow: out.glow && toTexture(out.glow, true, aniso),
    aspect: out.color.width / out.color.height,
  };
}
