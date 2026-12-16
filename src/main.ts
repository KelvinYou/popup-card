import './core/three-compat';
import './style.css';
import { resolveConfig, resolveFromDraft } from './config';
import type { CardConfig } from './config/types';
import { resolveText } from './text';
import { applyTheme, fontsReady, wireUI } from './ui';
import { createCardScene, type CardController } from './scene';
import { sanitizeDraft } from './draft';
import { getCard, markOpened, photoUrl, thumbUrl } from './api/client';
import { isCreator } from './api/tokens';

const $ = (id: string) => document.getElementById(id) as HTMLElement;

/** `/c/<slug>` = a saved card from the backend; anything else = a preset with URL overrides (demos, old links). */
const slug = /^\/c\/([A-Za-z0-9]{10})\/?$/.exec(location.pathname)?.[1] ?? null;

async function loadConfig(): Promise<CardConfig | null> {
  if (!slug) return resolveConfig(location.search);
  $('l-title').textContent = 'A card for you'; $('l-sub').textContent = 'Opening…';
  try {
    const card = await getCard(slug);
    const draft = card && sanitizeDraft(card.draft, slug);
    return draft ? resolveFromDraft(draft, { photo: photoUrl, thumb: thumbUrl }) : null;
  } catch (e) {
    console.warn('[popup-card] could not load the card:', e);
    return null;
  }
}

function notFound() {
  $('loading').classList.add('gone');
  $('missing').hidden = false;
  document.title = 'Card not found';
}

async function start() {
  const cfg = await loadConfig();
  if (!cfg) return notFound();
  const text = resolveText(cfg);
  applyTheme(cfg, text);

  let ctl: CardController | null = null;
  let counted = false;
  const dock = wireUI({
    open: () => ctl?.open(),
    close: () => ctl?.close(),
    encore: () => ctl?.encore(),
  });
  // Opening counts as "read" once, and never for the creator previewing their own card.
  const countOpen = () => { if (slug && !counted && !isCreator(slug)) { counted = true; markOpened(slug); } };

  await fontsReady(cfg);
  try {
    ctl = await createCardScene($('gl') as HTMLCanvasElement, cfg, text, {
      opened: () => { dock.state('open'); countOpen(); },
      nearlyOpen: () => dock.headline(true),
      closed: () => dock.state('closed'),
      dragged: dock.hideHint,
    });
    dock.state('closed');
    (window as unknown as { __card: unknown }).__card = ctl; // handy for screenshots and tests
  } catch (e) {
    console.warn('[popup-card] 3D unavailable, showing the static card:', e);
    dock.state('flat');
    countOpen();
  }
  setTimeout(dock.loaded, 200);
}

start();
