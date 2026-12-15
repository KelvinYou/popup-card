import './landing.css';

// The reel is one shot of the real anniversary card. A still of its first frame paints at once; the live
// scene (three.js, in its own chunk) loads behind it and fades in. Scrolling through the reel drives the
// card open in scrub mode, retracts the letterbox bars and steps through the subtitles.

const root = document.documentElement;
const reel = document.getElementById('reel')!;
const title = document.getElementById('titlecard')!;
const cue = document.getElementById('cue')!;
const scrim = document.getElementById('scrim')!;
const finale = document.getElementById('finale')!;
const openStill = document.querySelector<HTMLImageElement>('.still.open')!;
const subs = [...document.querySelectorAll<HTMLElement>('.subs p')].map(el => ({ el, from: +el.dataset.from!, to: +el.dataset.to! }));

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Bars that crop the viewport to 2.39:1, but never more than 16% each, so phones keep a real picture. */
function sizeBars() {
  const bar = Math.min((innerHeight - innerWidth / 2.39) / 2, innerHeight * 0.16);
  root.style.setProperty('--bar', `${Math.max(0, Math.round(bar))}px`);
}
sizeBars();
addEventListener('resize', sizeBars);

if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.body.classList.add('still-mode');
  openStill.loading = 'eager';
} else {
  play();
}

function play() {
  type Ctl = { setProgress(t: number): void; setMode(m: 'scrub'): void; setPaused(p: boolean): void };
  let card: Ctl | null = null;
  let cur = 0, visible = true, raf = 0;

  const progress = () => {
    const r = reel.getBoundingClientRect();
    return clamp(-r.top / Math.max(1, r.height - innerHeight));
  };

  const draw = (p: number) => {
    const t = smooth(0.1, 0.82, p); // how open the card is
    title.style.opacity = String(1 - smooth(0.015, 0.11, p));
    title.style.transform = `translateY(${-p * 40}vh) scale(${1 - smooth(0, 0.12, p) * 0.06})`;
    scrim.style.opacity = String(1 - smooth(0.01, 0.13, p));
    cue.style.opacity = String(1 - smooth(0, 0.04, p));
    root.style.setProperty('--aperture', (1 - t).toFixed(4));
    for (const s of subs) s.el.classList.toggle('on', p >= s.from && p < s.to);
    finale.classList.toggle('on', p > 0.85);
    if (card) card.setProgress(t);
    else openStill.style.opacity = String(t); // no WebGL: dissolve between the two stills instead
  };

  // ease toward the scroll position, so a flick of the wheel reads as a slow push-in, not a jump
  const tick = () => {
    const target = progress();
    cur += (target - cur) * 0.085;
    if (Math.abs(target - cur) < 0.0004) cur = target;
    draw(cur);
    raf = visible ? requestAnimationFrame(tick) : 0;
  };
  tick();

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    card?.setPaused(!visible);
    if (visible && !raf) raf = requestAnimationFrame(tick);
  }).observe(reel);

  // the scene needs the art keyed and the cover fonts drawn, so start that only after the first paint
  requestAnimationFrame(async () => {
    try {
      await import('../core/three-compat');
      const [{ resolveConfig }, { resolveText }, { fontsReady }, { createCardScene }] = await Promise.all([
        import('../config'), import('../text'), import('../ui'), import('../scene'),
      ]);
      const cfg = resolveConfig('?demo=anniversary&to=Amy&from=Ben');
      await fontsReady(cfg);
      const canvas = document.getElementById('gl') as HTMLCanvasElement;
      const noop = () => {};
      const c = await createCardScene(canvas, cfg, resolveText(cfg), { opened: noop, nearlyOpen: noop, closed: noop, dragged: noop });
      c.setMode('scrub');
      c.setProgress(smooth(0.1, 0.82, cur));
      c.setPaused(!visible);
      card = c;
      document.body.classList.add('ready');
    } catch (e) {
      console.warn('[popup-card] live card unavailable, using stills:', e);
      openStill.loading = 'eager';
    }
  });
}
