/** Vercel cron (see vercel.json) → the Supabase `cleanup` function. Vercel sends `Authorization: Bearer $CRON_SECRET` on cron calls. */
export const config = { runtime: 'edge' };

export default async function handler(req: Request) {
  const cron = process.env.CRON_SECRET;
  if (!cron || req.headers.get('authorization') !== `Bearer ${cron}`) return new Response('forbidden', { status: 403 });
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
  const r = await fetch(`${process.env.VITE_SUPABASE_URL}/functions/v1/cleanup`, {
    method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'x-cleanup-secret': process.env.CLEANUP_SECRET ?? '' },
  });
  return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json' } });
}
