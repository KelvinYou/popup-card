import type { CardConfig } from './types';
import { applyCjkFonts } from './cjk';
import type { CardDraft } from '../draft';
import { photoUrl } from '../api/client';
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

/**
 * A creator's draft on top of its preset. Empty draft fields keep the preset's text; the date is the exception:
 * no date in the draft means no count, so the preset's own example date never leaks into someone's card.
 */
export function configFromDraft(draft: CardDraft): CardConfig {
  const cfg = structuredClone(PRESETS[draft.preset] ?? PRESETS[DEFAULT_PRESET]);
  if (draft.people.to) cfg.people.to = draft.people.to;
  if (draft.people.from) cfg.people.from = draft.people.from;
  cfg.date = draft.date;
  if (draft.note) cfg.text.note = draft.note;
  for (const [k, v] of Object.entries(draft.text ?? {})) if (v) cfg.text[k as keyof typeof cfg.text] = v;
  const look = draft.look;
  if (look?.motif) cfg.theme.motif = look.motif;
  if (look?.candles !== undefined) cfg.scene.candles = look.candles;
  if (look?.particles?.length) cfg.celebration.particles.forEach(p => { if (!look.particles!.includes(p.shape)) p.count = Math.round(p.count * 0.35); });
  if (draft.photos?.length) {
    cfg.album = draft.photos.map(p => ({ url: photoUrl(p.path), thumb: photoUrl(p.path, true), caption: p.caption }));
    const f = draft.photos[draft.framePhoto ?? 0];
    cfg.photo = { url: photoUrl(f.path), focus: f.focus ?? { x: 0.5, y: 0.5 } };
  }
  applyCjkFonts(cfg);
  return cfg;
}
