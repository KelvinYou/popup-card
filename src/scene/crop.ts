/** Cover-crop: the source rectangle of an `aw×ah` image that fills a `bw×bh` box, centred on `focus` (0..1). */
export function coverCrop(aw: number, ah: number, bw: number, bh: number, focus: { x: number; y: number }) {
  const scale = Math.max(bw / aw, bh / ah);
  const sw = bw / scale, sh = bh / scale;
  const sx = Math.min(aw - sw, Math.max(0, focus.x * aw - sw / 2));
  const sy = Math.min(ah - sh, Math.max(0, focus.y * ah - sh / 2));
  return { sx, sy, sw, sh };
}
