import './core/three-compat';
import './style.css';
import { configFromDraft, resolveConfig } from './config';
import type { CardConfig } from './config';
import { resolveText } from './text';
import { applyTheme, fontsReady, setAlbum, wireUI } from './ui';
import { createCardScene, type CardController } from './scene';
import { sanitizeDraft } from './draft';
import { loadCard, markOpened, reportCard, tokenFor } from './api/cards';
import { backendConfigured } from './api/client';

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const params = new URLSearchParams(location.search);
const slug = /^\/c\/([A-Za-z0-9]{10})\/?$/.exec(location.pathname)?.[1];
const preview = params.has('preview'); // the editor embeds this page and posts drafts to it

let ctl: CardController | null = null;
let generation = 0;
const dock = wireUI({
  open: () => ctl?.open(),
  close: () => ctl?.close(),
  encore: () => ctl?.encore(),
});

/** (Re)build the page and scene for a config. Newer calls win, so rapid editor changes never race. */
async function mount(cfg: CardConfig, opts: { keepOpen?: boolean; track?: boolean } = {}) {
  const mine = ++generation;
  ctl?.dispose(); ctl = null;
  const text = resolveText(cfg);
  applyTheme(cfg, text);
  setAlbum(cfg.album);
  await fontsReady(cfg);
  if (mine !== generation) return;
  const canvas = $('gl') as HTMLCanvasElement;
  // a disposed context can't be reused, so each scene gets a fresh canvas
  const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
  canvas.replaceWith(fresh);
  try {
    const c = await createCardScene(fresh, cfg, text, {
      opened: () => { dock.state('open'); if (opts.track && slug && !tokenFor(slug)) markOpened(slug); },
      nearlyOpen: () => dock.headline(true),
      closed: () => dock.state('closed'),
      dragged: dock.hideHint,
    });
    if (mine !== generation) { c.dispose(); return; }
    ctl = c;
    dock.state('closed');
    if (opts.keepOpen) c.jump();
    else if (params.has('autoopen')) { dock.state('opening'); c.open(); } // the landing page's live sample opens itself
    (window as unknown as { __card: unknown }).__card = c; // handy for screenshots and tests
  } catch (e) {
    if (mine !== generation) return;
    console.warn('[popup-card] 3D unavailable, showing the note only:', e);
    dock.state('flat');
  }
  setTimeout(dock.loaded, 200);
}

function showMissing(sub?: string) {
  const cfg = resolveConfig(''); // default theme for the page chrome
  applyTheme(cfg, resolveText(cfg));
  document.title = 'Card not found';
  if (sub) $('missing-sub').textContent = sub;
  $('missing').hidden = false;
  $('loading').classList.add('gone');
}

function wireReport(s: string) {
  const b = $('report');
  b.hidden = false;
  b.onclick = async () => {
    const reason = prompt('Why are you reporting this card? (optional)');
    if (reason === null) return;
    try { await reportCard(s, reason); alert('Thanks, we will take a look.'); }
    catch (e) { alert((e as { code?: string }).code === 'rate_limited' ? 'Too many reports from this network. Try again later.' : 'Could not send the report. Try again later.'); }
  };
}

async function start() {
  if (preview) {
    addEventListener('message', e => {
      if (e.origin !== location.origin || e.data?.type !== 'popup-draft') return;
      const draft = sanitizeDraft(e.data.draft);
      if (draft) mount(configFromDraft(draft), { keepOpen: true });
    });
    parent.postMessage({ type: 'popup-ready' }, location.origin);
    return;
  }
  if (slug) {
    if (!backendConfigured) return showMissing('This card cannot be loaded right now.');
    let card;
    try { card = await loadCard(slug); }
    catch { return showMissing('We could not reach the server. Check your connection and reload.'); }
    const draft = card && sanitizeDraft(card.draft, slug);
    if (!draft) return showMissing();
    wireReport(slug);
    await mount(configFromDraft(draft), { track: true });
    return;
  }
  await mount(resolveConfig(location.search));
}

start();
