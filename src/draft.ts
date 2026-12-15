/**
 * CardDraft: the small, user-editable part of a card. Zero imports so Deno (edge functions) can load it as-is.
 * `sanitizeDraft` never throws: bad input falls back to safe values, and `null` means "not a usable draft".
 */
export const PRESET_IDS = ['anniversary', 'birthday', 'wedding'] as const;
export const MOTIFS = ['heart', 'star', 'circle'] as const;
export const PARTICLE_SHAPES = ['heart', 'petal', 'star', 'confetti'] as const;
export const TEXT_KEYS = ['headline', 'subline', 'coverTitle', 'noteTitle'] as const;
export const MAX_PHOTOS = 6;

export interface DraftPhoto { path: string; w: number; h: number; caption?: string; focus?: { x: number; y: number } }
export interface CardDraft {
  v: 1;
  preset: (typeof PRESET_IDS)[number];
  people: { to: string; from: string };
  date?: string;
  note: string;
  text?: Partial<Record<(typeof TEXT_KEYS)[number], string>>;
  look?: { palette?: string; motif?: (typeof MOTIFS)[number]; fonts?: string; particles?: (typeof PARTICLE_SHAPES)[number][]; candles?: boolean };
  art?: { backdrop?: string; layers?: string[] };
  photos?: DraftPhoto[];
  framePhoto?: number;
}

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const PHOTO_PATH = /^cards\/([A-Za-z0-9]{10})\/[0-9a-f-]{36}\.(webp|jpg)$/;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const oneOf = <T extends string>(list: readonly T[], x: unknown): T | undefined => (list as readonly unknown[]).includes(x) ? (x as T) : undefined;
const clamp01 = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5);
const dim = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(8000, Math.max(1, Math.round(n))) : 0);

/** Real calendar date check on the split parts (no `new Date('YYYY-MM-DD')`, which parses as UTC). */
export function validYmd(s: unknown): s is string {
  const m = typeof s === 'string' ? YMD.exec(s) : null;
  if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1900 && y <= 2200 && dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** `slug` pins photo paths to this card's own Storage prefix; omit to accept any slug (client side, before the slug exists). */
export function sanitizeDraft(raw: unknown, slug?: string): CardDraft | null {
  if (!isObj(raw)) return null;
  const preset = oneOf(PRESET_IDS, raw.preset);
  if (!preset) return null;
  const people = isObj(raw.people) ? raw.people : {};
  const out: CardDraft = { v: 1, preset, people: { to: str(people.to, 60), from: str(people.from, 60) }, note: str(raw.note, 1200) };
  if (validYmd(raw.date)) out.date = raw.date;

  if (isObj(raw.text)) {
    const t: NonNullable<CardDraft['text']> = {};
    for (const k of TEXT_KEYS) { const v = str(raw.text[k], 80); if (v) t[k] = v; }
    if (Object.keys(t).length) out.text = t;
  }
  if (isObj(raw.look)) {
    const l: NonNullable<CardDraft['look']> = {};
    const motif = oneOf(MOTIFS, raw.look.motif);
    if (motif) l.motif = motif;
    for (const k of ['palette', 'fonts'] as const) { const v = raw.look[k]; if (typeof v === 'string' && ID.test(v)) l[k] = v; }
    if (Array.isArray(raw.look.particles)) {
      const ps = raw.look.particles.map(p => oneOf(PARTICLE_SHAPES, p)).filter((p): p is (typeof PARTICLE_SHAPES)[number] => !!p).slice(0, 4);
      if (ps.length) l.particles = ps;
    }
    if (typeof raw.look.candles === 'boolean') l.candles = raw.look.candles;
    if (Object.keys(l).length) out.look = l;
  }
  if (isObj(raw.art)) {
    const a: NonNullable<CardDraft['art']> = {};
    if (typeof raw.art.backdrop === 'string' && ID.test(raw.art.backdrop)) a.backdrop = raw.art.backdrop;
    if (Array.isArray(raw.art.layers)) {
      const ls = raw.art.layers.filter((x): x is string => typeof x === 'string' && ID.test(x)).slice(0, 6);
      if (ls.length) a.layers = ls;
    }
    if (Object.keys(a).length) out.art = a;
  }
  if (Array.isArray(raw.photos)) {
    const photos: DraftPhoto[] = [];
    for (const p of raw.photos.slice(0, MAX_PHOTOS)) {
      if (!isObj(p) || typeof p.path !== 'string') continue;
      const m = PHOTO_PATH.exec(p.path);
      if (!m || (slug && m[1] !== slug)) continue;
      const photo: DraftPhoto = { path: p.path, w: dim(p.w), h: dim(p.h) };
      const caption = str(p.caption, 80); if (caption) photo.caption = caption;
      if (isObj(p.focus)) photo.focus = { x: clamp01(p.focus.x), y: clamp01(p.focus.y) };
      photos.push(photo);
    }
    if (photos.length) {
      out.photos = photos;
      const fp = raw.framePhoto;
      out.framePhoto = typeof fp === 'number' && Number.isInteger(fp) && fp >= 0 && fp < photos.length ? fp : 0;
    }
  }
  return out;
}
