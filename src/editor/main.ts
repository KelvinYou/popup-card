import './editor.css';
import { PRESETS } from '../config';
import type { CardDraft, DraftPhoto } from '../draft';
import { MAX_PHOTOS, MOTIFS, PRESET_IDS, sanitizeDraft, validYmd } from '../draft';
import { ApiError, backendConfigured, photoUrl } from '../api/client';
import { createCard, readForEdit, rememberCard, saveCard, tokenFor, type EditCredentials } from '../api/cards';
import { localThumbs, uploadPhoto } from '../api/photos';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const DRAFT_KEY = 'popup-card:draft', CURRENT_KEY = 'popup-card:current';

const PRESET_LABEL: Record<string, string> = { anniversary: 'Anniversary', birthday: 'Birthday', wedding: 'Wedding' };
const DATE_LABEL = { since: 'Together since', age: 'Birthday', event: 'Date of the event' } as const;

let draft: CardDraft = { v: 1, preset: 'birthday', people: { to: '', from: '' }, note: '' };
let creds: EditCredentials | null = null;
let published = false;
let editLinkCopied = false;
let creating: Promise<EditCredentials> | null = null;

// ---------- persistence ----------
const keepLocal = () => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    if (creds) localStorage.setItem(CURRENT_KEY, JSON.stringify(creds)); else localStorage.removeItem(CURRENT_KEY);
  } catch { /* private mode: the card still works, it just isn't remembered */ }
};

const setState = (msg: string) => { $('save-state').textContent = msg; };

let saveTimer = 0, saving = false, dirty = false;
function scheduleSave() {
  keepLocal();
  if (!creds || !backendConfigured) return;
  dirty = true;
  setState('Saving…');
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flushSave, 1200);
}
async function flushSave() {
  if (saving) { saveTimer = window.setTimeout(flushSave, 400); return; }
  if (!creds || !dirty) return;
  saving = true; dirty = false;
  try { await saveCard(creds, draft); setState('Saved'); }
  catch (e) {
    if (e instanceof ApiError && e.code === 'not_found') setState('This card can no longer be edited.');
    else { dirty = true; setState('Could not save. Retrying…'); saveTimer = window.setTimeout(flushSave, 5000); }
  } finally { saving = false; }
}

/** The first time a card needs a server identity (photos, or the link) we create it as a draft. */
function ensureCreds(): Promise<EditCredentials> {
  if (creds) return Promise.resolve(creds);
  creating ??= createCard(draft).then(c => { creds = c; rememberCard(c); keepLocal(); return c; }).finally(() => { creating = null; });
  return creating;
}

// ---------- preview ----------
const frame = $<HTMLIFrameElement>('preview');
let previewReady = false, previewTimer = 0;
// either signal means the viewer inside the frame is listening (whichever comes first, load order is not guaranteed)
const ready = () => { previewReady = true; pushPreview(); };
addEventListener('message', e => { if (e.origin === location.origin && e.data?.type === 'popup-ready') ready(); });
frame.addEventListener('load', ready);
function pushPreview() {
  clearTimeout(previewTimer);
  previewTimer = window.setTimeout(() => { if (previewReady) frame.contentWindow?.postMessage({ type: 'popup-draft', draft }, location.origin); }, 500);
}

function changed() { pushPreview(); scheduleSave(); }

// ---------- form ----------
function renderPresets() {
  const box = $('presets');
  box.replaceChildren();
  for (const id of PRESET_IDS) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'radio');
    b.style.backgroundImage = `url(/art/${id}/sky.webp)`;
    const label = document.createElement('span'); label.textContent = PRESET_LABEL[id] ?? id; b.append(label);
    b.setAttribute('aria-checked', String(draft.preset === id));
    b.onclick = () => { draft.preset = id; renderPresets(); renderPlaceholders(); changed(); };
    box.append(b);
  }
}

function renderPlaceholders() {
  const p = PRESETS[draft.preset];
  $<HTMLInputElement>('f-to').placeholder = p.people.to;
  $<HTMLInputElement>('f-from').placeholder = p.people.from;
  $<HTMLTextAreaElement>('f-note').placeholder = p.text.note.replace(/\{to\}/g, p.people.to);
  $('date-label').textContent = DATE_LABEL[p.dateMode ?? 'since'];
  $('date-hint').textContent = p.dateMode === 'age' ? 'Shows their age. Leave empty to skip it.' : p.dateMode === 'event' ? 'Counts down to it, then counts years.' : 'Counts the years. Leave empty to skip it.';
}

function setLook(look: NonNullable<CardDraft['look']>) { if (Object.keys(look).length) draft.look = look; else delete draft.look; }

function bindFields() {
  const to = $<HTMLInputElement>('f-to'), from = $<HTMLInputElement>('f-from'), date = $<HTMLInputElement>('f-date'), note = $<HTMLTextAreaElement>('f-note');
  to.value = draft.people.to; from.value = draft.people.from; date.value = draft.date ?? ''; note.value = draft.note;
  $<HTMLSelectElement>('f-motif').value = draft.look?.motif ?? '';
  $<HTMLSelectElement>('f-candles').value = draft.look?.candles === undefined ? '' : draft.look.candles ? 'on' : 'off';
  const count = () => { $('note-count').textContent = `${note.value.length} / 1200`; };
  count();
  to.oninput = () => { draft.people.to = to.value; changed(); };
  from.oninput = () => { draft.people.from = from.value; changed(); };
  date.onchange = () => { if (validYmd(date.value)) draft.date = date.value; else delete draft.date; changed(); };
  note.oninput = () => { draft.note = note.value; count(); changed(); };
  $<HTMLSelectElement>('f-motif').onchange = e => {
    const v = (e.target as HTMLSelectElement).value;
    const look = { ...draft.look };
    if ((MOTIFS as readonly string[]).includes(v)) look.motif = v as (typeof MOTIFS)[number]; else delete look.motif;
    setLook(look); changed();
  };
  $<HTMLSelectElement>('f-candles').onchange = e => {
    const v = (e.target as HTMLSelectElement).value;
    const look = { ...draft.look };
    if (v) look.candles = v === 'on'; else delete look.candles;
    setLook(look); changed();
  };
}

// ---------- photos ----------
function renderPhotos() {
  const box = $('photos');
  box.replaceChildren();
  (draft.photos ?? []).forEach((p, i) => {
    const el = document.createElement('div');
    el.className = 'ph' + ((draft.framePhoto ?? 0) === i ? ' framed' : '');
    const img = document.createElement('img');
    img.src = localThumbs.get(p.path) ?? photoUrl(p.path, true); img.alt = `Photo ${i + 1}`;
    img.onerror = () => { img.onerror = null; img.src = photoUrl(p.path); };
    const dot = document.createElement('i'); dot.className = 'dot';
    const place = () => { dot.style.left = (p.focus?.x ?? 0.5) * 100 + '%'; dot.style.top = (p.focus?.y ?? 0.5) * 100 + '%'; };
    place();
    img.onclick = e => {
      const r = img.getBoundingClientRect();
      p.focus = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
      place(); changed();
    };
    const pick = document.createElement('button');
    const framed = (draft.framePhoto ?? 0) === i;
    pick.type = 'button'; pick.className = 'pick'; pick.textContent = framed ? 'In the frame' : 'Use in frame';
    pick.setAttribute('aria-label', framed ? `Photo ${i + 1} is in the card frame` : `Use photo ${i + 1} in the card frame`);
    pick.setAttribute('aria-pressed', String(framed));
    if (!framed) pick.onclick = () => { draft.framePhoto = i; renderPhotos(); changed(); };
    const rm = document.createElement('button');
    rm.type = 'button'; rm.className = 'rm'; rm.textContent = '×'; rm.setAttribute('aria-label', `Remove photo ${i + 1}`);
    rm.onclick = () => {
      const fp = draft.framePhoto ?? 0;
      draft.photos!.splice(i, 1);
      if (!draft.photos!.length) { delete draft.photos; delete draft.framePhoto; }
      else draft.framePhoto = i < fp ? fp - 1 : i === fp ? 0 : fp;
      renderPhotos(); changed();
    };
    el.append(img, dot, pick, rm);
    box.append(el);
  });
}

function errorText(e: unknown) {
  const code = e instanceof ApiError ? e.code : '';
  if (code === 'rate_limited') return 'Too many requests from this network. Try again in an hour.';
  if (code === 'network') return 'No connection. Check your internet and try again.';
  if (code === 'not_found') return 'This card can no longer be edited.';
  return 'Something went wrong. Please try again.';
}

async function addPhotos(files: File[]) {
  const state = $('photo-state');
  if (!backendConfigured) { state.textContent = 'Photos need the server, which is not set up here.'; return; }
  const room = MAX_PHOTOS - (draft.photos?.length ?? 0);
  if (room <= 0) { state.textContent = `At most ${MAX_PHOTOS} photos.`; return; }
  const batch = files.slice(0, room);
  let done = 0, failed = 0;
  state.textContent = `Uploading ${batch.length}…`;
  let c: EditCredentials;
  try { c = await ensureCreds(); } catch (e) { state.textContent = errorText(e); return; }
  for (const f of batch) {
    try {
      const p: DraftPhoto = await uploadPhoto(c, f);
      (draft.photos ??= []).push(p);
      if (draft.framePhoto === undefined) draft.framePhoto = 0;
      done++; renderPhotos(); state.textContent = `Uploading… ${done} of ${batch.length}`;
    } catch (e) { failed++; console.warn('[popup-card] upload', e); if (e instanceof ApiError && e.code === 'rate_limited') break; }
  }
  state.textContent = failed ? `${done} added, ${failed} failed. Try those again.` : files.length > room ? `${done} added (the limit is ${MAX_PHOTOS}).` : '';
  if (done) changed();
}

// ---------- send ----------
async function makeLink() {
  const btn = $<HTMLButtonElement>('b-make'), err = $('send-error');
  err.hidden = true; btn.disabled = true; btn.textContent = 'Creating…';
  try {
    const clean = sanitizeDraft(draft);
    if (!clean) throw new ApiError('bad_draft', 400);
    const c = await ensureCreds();
    clearTimeout(saveTimer); dirty = false;
    await saveCard(c, clean, true);
    published = true;
    showLinks(c);
    setState('Published');
  } catch (e) {
    err.textContent = errorText(e); err.hidden = false;
    btn.textContent = published ? 'Update the link' : 'Create the link';
  } finally { btn.disabled = false; }
}

function showLinks(c: EditCredentials) {
  $<HTMLInputElement>('l-share').value = `${location.origin}/c/${c.slug}`;
  $<HTMLInputElement>('l-edit').value = `${location.origin}/create/?edit=${c.slug}#${c.token}`;
  $('links').hidden = false;
  $('b-make').textContent = 'Update the link';
  $('links').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  b.onclick = async () => {
    const input = $<HTMLInputElement>(b.dataset.copy!);
    try { await navigator.clipboard.writeText(input.value); } catch { input.select(); document.execCommand('copy'); }
    if (b.dataset.copy === 'l-edit') editLinkCopied = true;
    const t = b.textContent; b.textContent = 'Copied'; setTimeout(() => { b.textContent = t; }, 1500);
  };
}
addEventListener('beforeunload', e => { if (published && !editLinkCopied) e.preventDefault(); });
addEventListener('pagehide', () => { if (dirty) flushSave(); });

// ---------- start ----------
async function start() {
  const editSlug = new URLSearchParams(location.search).get('edit');
  if (editSlug && /^[A-Za-z0-9]{10}$/.test(editSlug)) {
    const token = location.hash.slice(1) || tokenFor(editSlug);
    if (token) {
      try {
        const r = await readForEdit({ slug: editSlug, token });
        const d = sanitizeDraft(r.draft, editSlug);
        if (d) {
          draft = d; creds = { slug: editSlug, token }; rememberCard(creds);
          published = r.status === 'published';
          editLinkCopied = true; // they arrived with it
          history.replaceState(null, '', `/create/?edit=${editSlug}`); // the token stays out of the address bar and history
          if (published) showLinks(creds);
        }
      } catch (e) {
        $('send-error').textContent = e instanceof ApiError && e.code === 'not_found' ? 'That edit link is not valid any more.' : errorText(e);
        $('send-error').hidden = false;
      }
    }
  } else {
    try {
      const saved = sanitizeDraft(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null'));
      if (saved) draft = saved;
      const wanted = new URLSearchParams(location.search).get('occasion');
      if (wanted && (PRESET_IDS as readonly string[]).includes(wanted)) draft.preset = wanted as CardDraft['preset'];
      const c = JSON.parse(localStorage.getItem(CURRENT_KEY) ?? 'null');
      if (saved && c?.slug && c?.token) creds = c;
    } catch { /* ignore a corrupt saved draft */ }
  }
  renderPresets(); renderPlaceholders(); bindFields(); renderPhotos();
  $<HTMLInputElement>('f-files').onchange = e => {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])]; input.value = '';
    if (files.length) addPhotos(files);
  };
  $('b-make').onclick = makeLink;
  if (previewReady) pushPreview();
}

start();
