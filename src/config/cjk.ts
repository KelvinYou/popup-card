import type { CardConfig } from './types';
import { hasCJK } from '../scene/wrap';

/** Chinese-capable stacks, appended after (per-glyph fallback to) the preset fonts when the card text contains CJK. */
const CJK = {
  display: '"Noto Serif SC", "Songti SC", serif',
  script: '"Ma Shan Zheng", "Kaiti SC", "STKaiti", cursive',
  body: '"Noto Sans SC", "PingFang SC", sans-serif',
  stylesheet: 'https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&family=Noto+Sans+SC:wght@400;500&family=Noto+Serif+SC:wght@500;600&display=swap',
};

export function applyCjkFonts(cfg: CardConfig): void {
  const sample = [cfg.people.to, cfg.people.from, cfg.text.note].join('');
  if (!hasCJK(sample)) return;
  const f = cfg.theme.fonts;
  f.display = `${f.display}, ${CJK.display}`;
  f.script = `${f.script}, ${CJK.script}`;
  f.body = `${f.body}, ${CJK.body}`;
  f.stylesheet2 = CJK.stylesheet;
}
