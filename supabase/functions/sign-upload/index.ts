import { authCard, db, json, limited, serve } from '../_shared/util.ts';

/** Returns two signed upload URLs: the photo and its thumbnail (`<uuid>_t.<ext>`). */
serve(async (_req, body, ip) => {
  const ext = body.ext === 'jpg' ? 'jpg' : body.ext === 'webp' ? 'webp' : null;
  if (!ext) return json({ error: 'bad_ext' }, 400);
  const card = await authCard(body.slug, body.token);
  if (!card || card.status === 'removed') return json({ error: 'not_found' }, 404);
  if (await limited(ip, 'upload', 60)) return json({ error: 'rate_limited' }, 429);
  const id = crypto.randomUUID();
  const out: Record<string, { path: string; token: string }> = {};
  for (const [k, name] of [['photo', `${id}.${ext}`], ['thumb', `${id}_t.${ext}`]] as const) {
    const path = `cards/${card.slug}/${name}`;
    const { data, error } = await db().storage.from('card-photos').createSignedUploadUrl(path);
    if (error || !data) { console.error(error); return json({ error: 'server' }, 500); }
    out[k] = { path, token: data.token };
  }
  return json(out);
});
