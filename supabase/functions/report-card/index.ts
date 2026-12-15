import { db, json, serve } from '../_shared/util.ts';

serve(async (_req, body, ip) => {
  if (typeof body.slug !== 'string' || !/^[A-Za-z0-9]{10}$/.test(body.slug)) return json({ error: 'bad_request' }, 400);
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 500) : '';
  const { data, error } = await db().rpc('report_card', { p_slug: body.slug, p_reason: reason, p_ip: ip });
  if (error) { console.error(error); return json({ error: 'server' }, 500); }
  return data === false ? json({ error: 'rate_limited' }, 429) : json({ ok: true });
});
