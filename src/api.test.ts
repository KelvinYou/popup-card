import { describe, expect, it } from 'vitest';
import { PRESETS, configFromDraft } from './config';
import { coverCrop } from './scene/crop';
import { fitSize } from './api/photos';
import { sanitizeDraft } from './draft';

const SLUG = 'aB3dE6gH9k';
const PATH = `cards/${SLUG}/123e4567-e89b-12d3-a456-426614174000.webp`;
const draft = (extra = {}) => sanitizeDraft({ v: 1, preset: 'birthday', people: { to: 'Amy', from: 'Ben' }, note: '', ...extra })!;

describe('configFromDraft', () => {
  it('keeps the preset text where the draft is empty', () => {
    const cfg = configFromDraft(draft());
    expect(cfg.text.note).toBe(PRESETS.birthday.text.note);
    expect(cfg.people).toEqual({ to: 'Amy', from: 'Ben' });
  });
  it('never leaks the preset example date: no draft date means no count', () => {
    expect(PRESETS.birthday.date).toBeTruthy();
    expect(configFromDraft(draft()).date).toBeUndefined();
    expect(configFromDraft(draft({ date: '2001-02-03' })).date).toBe('2001-02-03');
  });
  it('does not touch the shared preset objects', () => {
    const before = PRESETS.birthday.people.to;
    configFromDraft(draft({ people: { to: 'Zed', from: 'Y' }, look: { motif: 'circle', candles: false } }));
    expect(PRESETS.birthday.people.to).toBe(before);
    expect(PRESETS.birthday.theme.motif).toBe('star');
  });
  it('applies look overrides and thins particle sets that were not chosen', () => {
    const cfg = configFromDraft(draft({ look: { motif: 'heart', candles: false, particles: ['star'] } }));
    expect(cfg.theme.motif).toBe('heart');
    expect(cfg.scene.candles).toBe(false);
    const [star, confetti] = cfg.celebration.particles;
    expect(star.count).toBe(PRESETS.birthday.celebration.particles[0].count);
    expect(confetti.count).toBeLessThan(PRESETS.birthday.celebration.particles[1].count);
  });
  it('builds the album and frame photo from the draft', () => {
    const cfg = configFromDraft(draft({ photos: [{ path: PATH, w: 10, h: 10 }, { path: PATH.replace('123e', '223e'), w: 10, h: 10, focus: { x: 0.2, y: 0.8 } }], framePhoto: 1 }));
    expect(cfg.album).toHaveLength(2);
    expect(cfg.album![0].thumb).toMatch(/_t\.webp$/);
    expect(cfg.photo!.url).toContain('223e');
    expect(cfg.photo!.focus).toEqual({ x: 0.2, y: 0.8 });
  });
  it('has no photo fields without photos', () => {
    const cfg = configFromDraft(draft());
    expect(cfg.photo).toBeUndefined();
    expect(cfg.album).toBeUndefined();
  });
});

describe('coverCrop', () => {
  it('fills the box and stays inside the image', () => {
    const r = coverCrop(1600, 1000, 100, 100, { x: 0, y: 0 });
    expect(r).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 1000 });
    const far = coverCrop(1600, 1000, 100, 100, { x: 1, y: 1 });
    expect(far.sx + far.sw).toBeCloseTo(1600);
  });
  it('centres on the focus point when there is room', () => {
    const r = coverCrop(1600, 1000, 100, 100, { x: 0.5, y: 0.5 });
    expect(r.sx).toBeCloseTo(300);
  });
  it('keeps portrait photos cropped vertically around the face', () => {
    const r = coverCrop(1000, 1600, 100, 100, { x: 0.5, y: 0.25 });
    expect(r.sw).toBe(1000);
    expect(r.sy).toBeCloseTo(0); // focus at 25% of 1600 = 400; a 1000 px window would start at -100, so it is clamped
  });
});

describe('fitSize', () => {
  it('limits the long edge without enlarging', () => {
    expect(fitSize(4000, 3000, 1600)).toEqual({ w: 1600, h: 1200 });
    expect(fitSize(3000, 4000, 1600)).toEqual({ w: 1200, h: 1600 });
    expect(fitSize(800, 600, 1600)).toEqual({ w: 800, h: 600 });
  });
});
