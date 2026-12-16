/** "Cover" crop of a photo into a window: UV repeat/offset keeping `focus` (0–1, default centre) in view. Pure, no three import. */
export function coverCrop(photoAspect: number, windowAspect: number, focus = { x: 0.5, y: 0.5 }) {
  const repeat = { x: 1, y: 1 }, offset = { x: 0, y: 0 };
  if (photoAspect > windowAspect) { repeat.x = windowAspect / photoAspect; offset.x = (1 - repeat.x) * focus.x; }
  else { repeat.y = photoAspect / windowAspect; offset.y = (1 - repeat.y) * (1 - focus.y); } // texture v runs bottom-up
  return { repeat, offset };
}
