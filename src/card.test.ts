import { describe, expect, it } from 'vitest';
import { DEFAULT_FOIL, GLOW_PRESETS, halve, processLayer, type RGBAImage } from './art/chroma';
import { daysUntil, fill, ordinal, resolveText, yearsSince } from './text';
import type { CardConfig } from './config/types';
import { anniversary } from './config/presets/anniversary';
import { wrapLines } from './scene/wrap';
import { resolveFromDraft } from './config';
import { birthday } from './config/presets/birthday';
import { wedding } from './config/presets/wedding';
import { PRESETS } from './config';

function image(w: number, h: number, px: (x: number, y: number) => [number, number, number]): RGBAImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = px(x, y), k = (y * w + x) * 4;
    data[k] = r; data[k + 1] = g; data[k + 2] = b; data[k + 3] = 255;
  }
  return { width: w, height: h, data };
}

describe('chroma keying', () => {
  // top 10 rows green screen, bottom 10 rows: left half deep red paper, right half gold foil
  const src = image(8, 20, (x, y) => (y < 10 ? [0, 255, 0] : x < 4 ? [150, 20, 40] : [230, 180, 60]));
  const out = processLayer(src, { keyed: true, foil: DEFAULT_FOIL });

  it('crops the empty green rows down to 4 rows above the art', () => {
    expect(out.color.height).toBe(14);
  });
  it('keys green to transparent and keeps paper opaque', () => {
    expect(out.color.data[3]).toBe(0);
    expect(out.color.data[(13 * 8) * 4 + 3]).toBe(255);
  });
  it('marks gold as metallic and red paper as rough dielectric', () => {
    const o = out.orm, row = (o.height - 1) * o.width;
    expect(o.data[row * 4 + 2]).toBe(0); // red: metalness 0
    expect(o.data[(row + o.width - 1) * 4 + 2]).toBe(255); // gold: metalness 1
  });
  it('lights only the pixels the glow rule picks', () => {
    const night = image(4, 4, (x) => (x < 2 ? [250, 245, 235] : [20, 20, 60]));
    const g = processLayer(night, { keyed: false, foil: DEFAULT_FOIL, glow: GLOW_PRESETS.moon }).glow!;
    expect(g.data[0]).toBeGreaterThan(200);
    expect(g.data[(g.width - 1) * 4]).toBe(0);
  });
  it('halves with a box filter', () => {
    const h = halve(image(4, 2, (x) => (x % 2 ? [200, 0, 0] : [0, 0, 0])));
    expect([h.width, h.height, h.data[0]]).toEqual([2, 1, 100]);
  });
});

describe('text', () => {
  it('counts whole years in local time', () => {
    expect(yearsSince('2021-12-23', new Date(2026, 11, 22))).toBe(4);
    expect(yearsSince('2021-12-23', new Date(2026, 11, 23))).toBe(5);
    expect(yearsSince(undefined, new Date())).toBeNull();
  });
  it('fills placeholders and leaves unknown ones', () => {
    expect(fill('{to} & {from} {x}', { to: 'A', from: 'B' })).toBe('A & B {x}');
  });
  it('drops dangling separators when there is no date', () => {
    const t = resolveText({ ...anniversary, date: undefined });
    expect(t.noteSub).toBe('');
    expect(resolveText({ ...anniversary, date: undefined, textNoDate: undefined }).baseLine).toBe('');
  });
  it('uses the no-date text when there is no date', () => {
    const t = resolveText({ ...anniversary, date: undefined, people: { to: 'Amy', from: 'Ben' } });
    expect([t.headline, t.noteTitle, t.baseLine]).toEqual(['Happy anniversary', 'For Amy', 'With love  ·  Ben']);
  });
  it('builds the counter from the preset', () => {
    const t = resolveText({ ...anniversary, date: '2020-02-14' }, new Date(2026, 11, 15));
    expect(t.headline).toBe('6 years together');
    expect(t.subline).toBe('since 14 February 2020');
  });
});

describe('dateMode', () => {
  const now = new Date(2026, 11, 15);
  const base = (over: Partial<CardConfig>): CardConfig => ({
    ...anniversary,
    locale: 'en-GB',
    text: { ...anniversary.text, headline: '{counter}', subline: '{date}' },
    ...over,
  });

  it('ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 30, 101, 111].map(n => ordinal(n))).toEqual(
      ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '30th', '101st', '111th']);
    expect(ordinal(30, 'zh-CN')).toBe('30');
  });
  it('age: ordinal of the birthday', () => {
    const cfg = base({ dateMode: 'age', date: '1996-12-15', counter: { zero: 'Welcome', one: 'One', many: 'Happy {ord}' } });
    expect(resolveText(cfg, now).headline).toBe('Happy 30th');
    expect(resolveText(cfg, new Date(2026, 11, 14)).headline).toBe('Happy 29th');
  });
  it('age: a future birth date counts as no date', () => {
    const cfg = base({ dateMode: 'age', date: '2030-01-01', counter: { zero: 'a', one: 'b', many: 'c' }, textNoDate: { headline: 'Happy birthday' } });
    expect(resolveText(cfg, now).headline).toBe('Happy birthday');
  });
  it('event: before the day', () => {
    const cfg = base({ dateMode: 'event', date: '2027-06-12', counter: { zero: 'Just married', one: 'One year', many: 'Married {n} years', upcoming: 'See you on {date}' } });
    expect(resolveText(cfg, now).headline).toBe('See you on 12 June 2027');
  });
  it('event: after the day', () => {
    const cfg = base({ dateMode: 'event', date: '2024-06-12', counter: { zero: 'Just married', one: 'One year', many: 'Married {n} years', upcoming: 'See you on {date}' } });
    expect(resolveText(cfg, now).headline).toBe('Married 2 years');
    expect(resolveText({ ...cfg, date: '2026-06-12' }, now).headline).toBe('Just married');
  });
  it('event: the day itself is not upcoming; {days} counts down', () => {
    const cfg = base({ dateMode: 'event', date: '2026-12-15', counter: { zero: 'Today!', one: 'b', many: 'c', upcoming: '{days} days' } });
    expect(resolveText(cfg, now).headline).toBe('Today!');
    expect(resolveText({ ...cfg, date: '2026-12-25' }, now).headline).toBe('10 days');
  });
  it('days are counted on local calendar days, not 24h spans', () => {
    expect(daysUntil('2026-12-16', new Date(2026, 11, 15, 23, 59))).toBe(1);
    expect(daysUntil('2026-12-15', new Date(2026, 11, 15, 0, 1))).toBe(0);
  });
});

describe('birthday preset', () => {
  it('is registered and reads the age from the birth date', () => {
    expect(PRESETS.birthday).toBe(birthday);
    const t = resolveText(birthday, new Date(2026, 11, 15));
    expect([t.headline, t.subline]).toEqual(['Happy 30th birthday', 'born 20 June 1996']);
  });
});

describe('wedding preset', () => {
  it('counts down before the day and counts years after', () => {
    expect(PRESETS.wedding).toBe(wedding);
    expect(resolveText(wedding, new Date(2027, 5, 10)).headline).toBe('See you in 10 days');
    expect(resolveText(wedding, new Date(2029, 5, 21)).headline).toBe('Our 2nd anniversary');
  });
});

describe('wrapLines', () => {
  const w = (t: string) => t.length * 10;
  it('wraps words and keeps short text on one line', () => {
    expect(wrapLines('Happy birthday', 200, w)).toEqual(['Happy birthday']);
    expect(wrapLines('Happy birthday to you', 120, w)).toEqual(['Happy', 'birthday to', 'you']);
  });
  it('splits an overlong single word per character', () => {
    expect(wrapLines('Wolfeschlegelsteinhausen', 100, w).every(l => l.length <= 10)).toBe(true);
  });
  it('wraps Chinese text', () => {
    const lines = wrapLines('祝你生日快乐身体健康万事如意', 80, w);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe('祝你生日快乐身体健康万事如意');
  });
});

import { fitSize } from './photos/compress';
describe('fitSize', () => {
  it('scales the long edge down, never up', () => {
    expect(fitSize(4000, 3000, 1600)).toEqual({ w: 1600, h: 1200 });
    expect(fitSize(3000, 4000, 1600)).toEqual({ w: 1200, h: 1600 });
    expect(fitSize(800, 600, 1600)).toEqual({ w: 800, h: 600 });
  });
});

describe('resolveFromDraft', () => {
  it('applies the draft over its preset', () => {
    const cfg = resolveFromDraft({ v: 1, preset: 'wedding', people: { to: 'Amy', from: '' }, date: '2030-01-02', note: 'Hello', text: { headline: 'Custom' }, look: { motif: 'heart', candles: false, particles: ['petal'] } });
    expect(cfg.id).toBe('wedding');
    expect(cfg.people).toEqual({ to: 'Amy', from: wedding.people.from });
    expect([cfg.date, cfg.text.note, cfg.text.headline, cfg.theme.motif, cfg.scene.candles]).toEqual(['2030-01-02', 'Hello', 'Custom', 'heart', false]);
    expect(cfg.celebration!.particles.map(p => p.shape)).toEqual(['petal']);
    expect(wedding.text.headline).toBe('{counter}'); // preset untouched
  });
});

import { coverCrop } from './scene/crop';
describe('coverCrop', () => {
  it('crops the long side and follows the focus point', () => {
    expect(coverCrop(2, 1)).toEqual({ repeat: { x: 0.5, y: 1 }, offset: { x: 0.25, y: 0 } });
    expect(coverCrop(2, 1, { x: 0, y: 0.5 }).offset.x).toBe(0);
    expect(coverCrop(2, 1, { x: 1, y: 0.5 }).offset.x).toBe(0.5);
    expect(coverCrop(0.5, 1)).toEqual({ repeat: { x: 1, y: 0.5 }, offset: { x: 0, y: 0.25 } });
    expect(coverCrop(0.5, 1, { x: 0.5, y: 0 }).offset.y).toBe(0.5); // focus at the top keeps the top (v runs bottom-up)
    expect(coverCrop(1, 1)).toEqual({ repeat: { x: 1, y: 1 }, offset: { x: 0, y: 0 } });
  });
  it('resolveFromDraft maps photo paths to urls', () => {
    const p = 'cards/aB3dE6gH9k/123e4567-e89b-12d3-a456-426614174000.webp';
    const cfg = resolveFromDraft({ v: 1, preset: 'wedding', people: { to: 'A', from: 'B' }, note: '', photos: [{ path: p, w: 800, h: 600 }], framePhoto: 0 }, { photo: x => 'P/' + x, thumb: x => 'T/' + x });
    expect(cfg.photos).toEqual([{ url: 'P/' + p, thumb: 'T/' + p, w: 800, h: 600, caption: undefined, focus: undefined }]);
  });
});
