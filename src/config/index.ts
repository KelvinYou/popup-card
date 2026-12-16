import type { CardConfig } from './types';
import { applyCjkFonts } from './cjk';
import type { CardDraft } from '../draft';
import { anniversary } from './presets/anniversary';
import { birthday } from './presets/birthday';
import { wedding } from './presets/wedding';

export type { CardConfig } from './types';

/** Add a preset here to make it selectable with ?card=<id> (or ?demo=<id>). */
export const PRESETS: Record<string, CardConfig> = { anniversary, birthday, wedding };
export const DEFAULT_PRESET = 'anniversary';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Preset + URL overrides, so one build serves many people:
 *   ?card=anniversary&to=Amy&from=Ben&since=2019-06-01&note=Line%20one%0ALine%20two
 * `since=` (or `date=`; empty) removes the count. Old links to `/` are redirected to `/card/` by the landing page.
 */
export function resolveConfig(search: string): CardConfig {
  const p = new URLSearchParams(search);
  const cfg = structuredClone(PRESETS[p.get('demo') ?? p.get('card') ?? ''] ?? PRESETS[DEFAULT_PRESET]);
  const to = p.get('to'), from = p.get('from'), since = p.get('date') ?? p.get('since'), note = p.get('note');
  if (to) cfg.people.to = to.slice(0, 60);
  if (from) cfg.people.from = from.slice(0, 60);
  if (since !== null) cfg.date = DATE.test(since) ? since : undefined;
  if (note) cfg.text.note = note.slice(0, 1200);
  applyCjkFonts(cfg);
  return cfg;
}

/** Saved card (already sanitised by `sanitizeDraft`) → full config: the preset plus the draft's overrides. */
export function resolveFromDraft(draft: CardDraft, urls?: { photo(path: string): string; thumb(path: string): string }): CardConfig {
  const cfg = structuredClone(PRESETS[draft.preset] ?? PRESETS[DEFAULT_PRESET]);
  if (draft.people.to) cfg.people.to = draft.people.to;
  if (draft.people.from) cfg.people.from = draft.people.from;
  if (draft.date) cfg.date = draft.date;
  if (draft.note) cfg.text.note = draft.note;
  Object.assign(cfg.text, draft.text);
  const look = draft.look;
  if (look?.motif) cfg.theme.motif = look.motif;
  if (look?.candles !== undefined) cfg.scene.candles = look.candles;
  if (look?.particles && cfg.celebration) {
    const keep = cfg.celebration.particles.filter(p => look.particles!.includes(p.shape));
    if (keep.length) cfg.celebration.particles = keep;
  }
  if (draft.photos?.length && urls) {
    cfg.photos = draft.photos.map(p => ({ url: urls.photo(p.path), thumb: urls.thumb(p.path), w: p.w, h: p.h, caption: p.caption, focus: p.focus }));
    cfg.framePhoto = draft.framePhoto ?? 0;
  }
  applyCjkFonts(cfg);
  return cfg;
}
