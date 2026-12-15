import { ImageResponse } from '@vercel/og';

export const config = { runtime: 'edge' };

const THEMES: Record<string, { bg: [string, string]; ink: string; label: string }> = {
  anniversary: { bg: ['#3a0c24', '#12040e'], ink: '#ffd9a0', label: 'An anniversary card' },
  birthday: { bg: ['#16224d', '#070b1c'], ink: '#ffe3a8', label: 'A birthday card' },
  wedding: { bg: ['#7a3d5e', '#2a1230'], ink: '#fff1d6', label: 'A wedding card' },
};

const h = (type: string, style: Record<string, unknown>, children?: unknown) => ({ type, props: { style: { display: 'flex', ...style }, children } });

/** `/api/og?slug=…` looks the card up; `?occasion=…&to=…` is used by the landing page and for local checks. Never shows the note or photos. */
export default async function handler(req: Request) {
  const u = new URL(req.url);
  let occasion = u.searchParams.get('occasion') ?? 'birthday', to = (u.searchParams.get('to') ?? '').slice(0, 40);
  const slug = u.searchParams.get('slug');
  if (slug && /^[A-Za-z0-9]{10}$/.test(slug) && process.env.VITE_SUPABASE_URL) {
    try {
      const r = await fetch(`${process.env.VITE_SUPABASE_URL}/rest/v1/rpc/get_card`, {
        method: 'POST', headers: { apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY!, 'content-type': 'application/json' }, body: JSON.stringify({ p_slug: slug }),
      });
      const card = await r.json();
      if (card?.draft) { occasion = card.occasion; to = String(card.draft.people?.to ?? '').slice(0, 40); }
    } catch { /* fall back to the generic image */ }
  }
  const t = THEMES[occasion] ?? THEMES.birthday;
  const tree = h('div', {
    width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    background: `linear-gradient(160deg, ${t.bg[0]}, ${t.bg[1]})`, color: t.ink, fontFamily: 'serif', textAlign: 'center',
  }, [
    h('div', { fontSize: 34, opacity: 0.8, letterSpacing: 4, textTransform: 'uppercase' }, 'Pop-up card'),
    h('div', { fontSize: 92, fontStyle: 'italic', marginTop: 24, padding: '0 60px' }, to ? `A card for ${to}` : t.label),
    h('div', { fontSize: 36, marginTop: 28, opacity: 0.85 }, 'Tap to open it'),
  ]);
  return new ImageResponse(tree as never, { width: 1200, height: 630, headers: { 'cache-control': 'public, max-age=300, s-maxage=3600' } });
}
