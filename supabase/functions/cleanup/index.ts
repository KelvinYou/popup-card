import { db, json, safeEqual } from '../_shared/util.ts';

const DRAFT_DAYS = 7, IDLE_YEARS = 2;
const BUCKET = 'card-photos';

/** Remove every file under cards/<slug>/. */
async function removePhotos(slug: string) {
  const store = db().storage.from(BUCKET);
  const { data } = await store.list(`cards/${slug}`, { limit: 100 });
  if (data?.length) await store.remove(data.map(f => `cards/${slug}/${f.name}`));
  return data?.length ?? 0;
}

/**
 * Daily housekeeping, called by the Vercel cron (which also keeps the free-tier project from pausing):
 *  - draft cards unpublished after 7 days: delete the card and its photos (a public bucket must not become an image host)
 *  - published cards idle for 2 years: delete the photos and clear them from the draft; the card stays
 *  - rate_limits rows older than a day
 */
Deno.serve(async req => {
  const secret = Deno.env.get('CLEANUP_SECRET') ?? '';
  if (!secret || !safeEqual(req.headers.get('x-cleanup-secret') ?? '', secret)) return json({ error: 'forbidden' }, 403);
  const out = { draftsDeleted: 0, idleCleared: 0, files: 0, rateRows: 0 };
  const day = 86_400_000;

  const { data: drafts, error: e1 } = await db().from('cards').select('slug').eq('status', 'draft')
    .lt('created_at', new Date(Date.now() - DRAFT_DAYS * day).toISOString()).limit(200);
  if (e1) { console.error(e1); return json({ error: 'server' }, 500); }
  for (const { slug } of drafts ?? []) {
    out.files += await removePhotos(slug);
    const { error } = await db().from('cards').delete().eq('slug', slug);
    if (!error) out.draftsDeleted++;
  }

  const cutoff = new Date(Date.now() - IDLE_YEARS * 365 * day).toISOString();
  const { data: idle } = await db().from('cards').select('slug, draft').eq('status', 'published')
    .or(`last_viewed_at.lt.${cutoff},and(last_viewed_at.is.null,created_at.lt.${cutoff})`).limit(200);
  for (const c of idle ?? []) {
    const draft = c.draft as Record<string, unknown>;
    if (!Array.isArray(draft.photos) || !draft.photos.length) continue;
    out.files += await removePhotos(c.slug);
    delete draft.photos; delete draft.framePhoto;
    const { error } = await db().from('cards').update({ draft }).eq('slug', c.slug);
    if (!error) out.idleCleared++;
  }

  const { count } = await db().from('rate_limits').delete({ count: 'exact' }).lt('window_start', new Date(Date.now() - day).toISOString());
  out.rateRows = count ?? 0;
  return json(out);
});
