import { describe, expect, it } from 'vitest';
import typesSrc from './config/types.ts?raw';
import { MOTIFS, PARTICLE_SHAPES, sanitizeDraft, validYmd } from './draft';

const SLUG = 'aB3dE6gH9k';
const uuid = '123e4567-e89b-12d3-a456-426614174000';
const base = { v: 1, preset: 'birthday', people: { to: 'Amy', from: 'Ben' }, note: 'hi' };

describe('sanitizeDraft', () => {
  it('rejects non-drafts and unknown presets', () => {
    expect(sanitizeDraft(null)).toBeNull();
    expect(sanitizeDraft('x')).toBeNull();
    expect(sanitizeDraft([])).toBeNull();
    expect(sanitizeDraft({ ...base, preset: 'evil' })).toBeNull();
  });
  it('truncates strings and drops bad enums / colours / ids', () => {
    const d = sanitizeDraft({
      ...base, people: { to: 'x'.repeat(200), from: 5 }, note: 'n'.repeat(5000),
      text: { headline: 'H', bogus: 'no' },
      look: { motif: 'skull', palette: 'Bad Id!', fonts: 'serif-1', particles: ['star', 'nope'], candles: 'yes' },
      art: { backdrop: 'https://evil.test/x.png', layers: ['arch-1', '../x'] },
    })!;
    expect(d.people.to).toHaveLength(60);
    expect(d.people.from).toBe('');
    expect(d.note).toHaveLength(1200);
    expect(d.text).toEqual({ headline: 'H' });
    expect(d.look).toEqual({ fonts: 'serif-1', particles: ['star'] });
    expect(d.art).toEqual({ layers: ['arch-1'] });
  });
  it('keeps only real calendar dates', () => {
    expect(validYmd('2027-06-12')).toBe(true);
    expect(validYmd('2027-02-30')).toBe(false);
    expect(validYmd('2027-6-1')).toBe(false);
    expect(sanitizeDraft({ ...base, date: '2027-13-01' })!.date).toBeUndefined();
    expect(sanitizeDraft({ ...base, date: '2027-06-12' })!.date).toBe('2027-06-12');
  });
  it('pins photo paths to the card own prefix and caps the count', () => {
    const ok = `cards/${SLUG}/${uuid}.webp`;
    const other = `cards/zzzzzzzzzz/${uuid}.webp`;
    const d = sanitizeDraft({ ...base, photos: [{ path: ok, w: 800, h: 600, focus: { x: 2, y: -1 } }, { path: other, w: 1, h: 1 }, { path: 'https://x/y.jpg' }], framePhoto: 5 }, SLUG)!;
    expect(d.photos).toEqual([{ path: ok, w: 800, h: 600, focus: { x: 1, y: 0 } }]);
    expect(d.framePhoto).toBe(0);
    const many = Array.from({ length: 9 }, () => ({ path: ok, w: 1, h: 1 }));
    expect(sanitizeDraft({ ...base, photos: many }, SLUG)!.photos).toHaveLength(6);
  });
});

describe('enum whitelist matches types.ts', () => {
  const src = typesSrc;
  const union = (name: string) => [...src.match(new RegExp(`type ${name} = ([^;]+);`))![1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  it('Motif', () => expect([...MOTIFS]).toEqual(union('Motif')));
  it('ParticleShape', () => expect([...PARTICLE_SHAPES]).toEqual(union('ParticleShape')));
});
