import type { CardConfig } from './types';
import { applyCjkFonts } from './cjk';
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
