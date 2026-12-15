import { sanitizeDraft } from '../_shared/draft.ts';
import { db, json, limited, newSlug, newToken, serve, sha256Hex } from '../_shared/util.ts';

serve(async (_req, body, ip) => {
  if (await limited(ip, 'create', 20)) return json({ error: 'rate_limited' }, 429);
  const slug = newSlug();
  const draft = sanitizeDraft(body.draft, slug);
  if (!draft) return json({ error: 'bad_draft' }, 400);
  delete draft.photos; delete draft.framePhoto; // photos are added after the card exists (sign-upload → update-card)
  const token = newToken();
  const { error } = await db().from('cards').insert({ slug, draft, occasion: draft.preset, edit_hash: await sha256Hex(token) });
  if (error) { console.error(error); return json({ error: 'server' }, 500); }
  return json({ slug, token }, 201);
});
