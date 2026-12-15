import type { CardConfig, CardText } from './config/types';
import { MOTIF_SVG } from './scene/kit';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Theme → CSS custom properties, fonts stylesheet, and all page text. */
export function applyTheme(cfg: CardConfig, text: CardText) {
  const { ui, fonts, motif } = cfg.theme;
  const vars: Record<string, string> = {
    night: ui.night, 'loading-glow': ui.loadingGlow, rose: ui.rose, gold: ui.gold, blush: ui.blush, ink: ui.ink,
    'btn-a': ui.button[0], 'btn-b': ui.button[1], 'btn-c': ui.button[2], 'btn-text': ui.buttonText,
    'paper-a': ui.paper[0], 'paper-b': ui.paper[1], 'paper-ink': ui.paperInk,
    'seal-a': ui.seal[0], 'seal-b': ui.seal[1], 'seal-icon': ui.sealIcon,
    'f-display': fonts.display, 'f-script': fonts.script, 'f-body': fonts.body,
  };
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty('--' + k, v);
  root.lang = cfg.lang;
  for (const href of [fonts.stylesheet, fonts.stylesheet2]) {
    if (!href || document.querySelector(`link[href="${href}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href;
    document.head.append(link);
  }
  document.title = text.pageTitle;
  document.querySelectorAll('path.motif').forEach(p => p.setAttribute('d', MOTIF_SVG[motif]));

  const set = (id: string, s: string) => { $(id).textContent = s; };
  set('l-title', text.loading); set('l-sub', text.loadingSub);
  set('flat-text', text.fallback);
  set('t-head', text.headline); set('t-sub', text.subline);
  set('hint', text.hint);
  set('b-open', text.open); set('b-note', text.readNote); set('b-close', text.close);
  $('b-encore').querySelector('span')!.textContent = text.encore;
  set('note-title', text.noteTitle); set('note-sub', text.noteSub);
  set('note-body', text.note); set('note-sig', text.signature);
  $('note-x').setAttribute('aria-label', text.closeNote);
  $('gl').setAttribute('aria-label', text.canvasLabel);
}

/** Wait for the theme fonts (they are drawn into canvas textures), at most 3 s. */
export function fontsReady(cfg: CardConfig): Promise<unknown> {
  const { display, script } = cfg.theme.fonts;
  const sample = cfg.people.to + cfg.people.from + cfg.text.coverTitle + cfg.text.coverName + cfg.text.baseLine;
  const faces = [`500 italic 80px ${display}`, `600 italic 80px ${display}`, `500 60px ${script}`, `600 60px ${script}`];
  return Promise.race([
    Promise.all(faces.map(f => document.fonts.load(f, sample))).catch(() => {}),
    new Promise(r => setTimeout(r, 3000)),
  ]);
}

/** Photos under the note: thumbnails that open the full picture. */
export function setAlbum(album: { url: string; thumb: string; caption?: string }[] | undefined) {
  const box = $('album'), box2 = $('lightbox'), big = box2.querySelector('img')!;
  box.replaceChildren();
  box.hidden = !album?.length;
  for (const p of album ?? []) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('aria-label', p.caption || 'Open photo');
    const im = document.createElement('img');
    im.src = p.thumb; im.alt = p.caption ?? ''; im.loading = 'lazy'; im.onerror = () => { im.onerror = null; im.src = p.url; };
    b.append(im);
    b.onclick = () => { big.src = p.url; big.alt = p.caption ?? ''; box2.hidden = false; box2.focus(); };
    box.append(b);
  }
  box2.onclick = () => { box2.hidden = true; };
  box2.onkeydown = e => { if (e.key === 'Escape' || e.key === 'Enter') { e.stopPropagation(); box2.hidden = true; } };
}

export interface Dock {
  state(s: 'closed' | 'opening' | 'open' | 'flat'): void;
  headline(on: boolean): void;
  hideHint(): void;
  loaded(): void;
  closeNote(): void;
}

export function wireUI(actions: { open(): void; close(): void; encore(): void }): Dock {
  const note = $('note');
  let lastFocus: HTMLElement | null = null;
  const openNote = () => { lastFocus = document.activeElement as HTMLElement; note.hidden = false; $('note-x').focus(); };
  const closeNote = () => { if (note.hidden) return; note.hidden = true; lastFocus?.focus(); };
  $('b-note').onclick = openNote;
  $('note-x').onclick = closeNote;
  note.onclick = e => { if (e.target === note) closeNote(); };
  addEventListener('keydown', e => { if (e.key === 'Escape') closeNote(); });

  const hideHint = () => { $('hint').style.opacity = '0'; };
  const show = (ids: string[]) => {
    for (const id of ['b-open', 'b-note', 'b-encore', 'b-close']) $(id).hidden = !ids.includes(id);
  };
  const dock: Dock = {
    state(s) {
      if (s === 'closed') show(['b-open']);
      else if (s === 'opening') show([]);
      else if (s === 'open') show(['b-note', 'b-encore', 'b-close']);
      else { show(['b-note']); $('gl').hidden = true; $('hint').hidden = true; $('flat').hidden = false; }
    },
    headline(on) { $('top').classList.toggle('on', on); },
    hideHint,
    loaded() { $('loading').classList.add('gone'); },
    closeNote,
  };
  $('b-open').onclick = () => { dock.state('opening'); hideHint(); actions.open(); };
  $('b-encore').onclick = () => actions.encore();
  $('b-close').onclick = () => { dock.state('opening'); dock.headline(false); closeNote(); actions.close(); };
  return dock;
}
