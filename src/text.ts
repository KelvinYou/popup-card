import type { CardConfig, CardText } from './config/types';

/** [y, m, d] from YYYY-MM-DD without going through Date (which parses it as UTC), or null. */
function parseYmd(s: string | undefined): [number, number, number] | null {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return y && m && d ? [y, m, d] : null;
}

/** Whole years from a YYYY-MM-DD date to `now`, in local time; null if no valid date. Never below 0. */
export function yearsSince(since: string | undefined, now: Date): number | null {
  const ymd = parseYmd(since);
  if (!ymd) return null;
  const [y, m, d] = ymd;
  let years = now.getFullYear() - y;
  if (now.getMonth() < m - 1 || (now.getMonth() === m - 1 && now.getDate() < d)) years--;
  return Math.max(years, 0);
}

/** Whole days from today (local) to the date: positive when it is still ahead. */
export function daysUntil(date: string, now: Date): number {
  const [y, m, d] = parseYmd(date)!;
  const day = (yy: number, mm: number, dd: number) => Date.UTC(yy, mm, dd) / 86_400_000;
  return Math.round(day(y, m - 1, d) - day(now.getFullYear(), now.getMonth(), now.getDate()));
}

/** 1 → "1st", 22 → "22nd", 13 → "13th". Other languages get the plain number. */
export function ordinal(n: number, locale = 'en'): string {
  if (!locale.toLowerCase().startsWith('en')) return String(n);
  const mod100 = n % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return n + suffix;
}

export function fill(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? vars[k] : all));
}

/** All card text with placeholders filled in. */
export function resolveText(cfg: CardConfig, now = new Date()): CardText {
  const mode = cfg.dateMode ?? 'since';
  const ymd = parseYmd(cfg.date);
  const ahead = ymd ? daysUntil(cfg.date!, now) : 0;
  // a birth date in the future makes no sense: treat it as no date
  const valid = !!ymd && (mode !== 'age' || ahead <= 0);
  const upcoming = valid && mode === 'event' && ahead > 0;
  const n = valid && !upcoming ? yearsSince(cfg.date, now) : null;

  const date = valid ? new Date(ymd![0], ymd![1] - 1, ymd![2]).toLocaleDateString(cfg.locale, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const c = cfg.counter;
  const tpl = upcoming ? c.upcoming ?? c.many : n === 0 ? c.zero : n === 1 ? c.one : c.many;
  const nStr = n === null ? '' : String(n);
  const vars = {
    to: cfg.people.to, from: cfg.people.from, date, n: nStr,
    ord: n === null ? '' : ordinal(n, cfg.locale),
    days: upcoming ? String(ahead) : '',
    counter: valid ? fill(tpl, { n: nStr, ord: n === null ? '' : ordinal(n, cfg.locale), date, days: upcoming ? String(ahead) : '' }) : '',
  };
  const out = {} as CardText;
  const src: CardText = valid ? cfg.text : { ...cfg.text, ...cfg.textNoDate };
  for (const k of Object.keys(src) as (keyof CardText)[]) {
    const s = fill(src[k], vars);
    // no date: tidy the separators and "since" left dangling by the empty placeholders
    out[k] = valid ? s : s.replace(/^\s*·\s*|\s*·\s*$/g, '').replace(/\bsince\s*$/i, '').trim();
  }
  return out;
}
