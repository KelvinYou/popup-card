import { sanitizeDraft } from '../_shared/draft.ts';
import { authCard, db, json, serve } from '../_shared/util.ts';

serve(async (_req, body) => {
  const card = await authCard(body.slug, body.token);
  if (!card || card.status === 'removed') return json({ error: 'not_found' }, 404);
  if (body.read === true) return json({ draft: card.draft, status: card.status });
  const patch: Record<string, unknown> = {};
  let removedPaths: string[] = [];

  if (body.draft !== undefined) {
    const draft = sanitizeDraft(body.draft, card.slug);
    if (!draft) return json({ error: 'bad_draft' }, 400);
    const keep = new Set((draft.photos ?? []).map(p => p.path));
    const old = (card.draft.photos as { path: string }[] | undefined) ?? [];
    removedPaths = old.map(p => p.path).filter(p => !keep.has(p));
    patch.draft = draft; patch.occasion = draft.preset;
  }
  if (body.publish === true && card.status === 'draft') patch.status = 'published'; // status can only move draft → published here
  if (!Object.keys(patch).length) return json({ ok: true });

  const { error } = await db().from('cards').update(patch).eq('slug', card.slug);
  if (error) { console.error(error); return json({ error: 'server' }, 500); }
  if (removedPaths.length) {
    const paths = removedPaths.flatMap(p => [p, p.replace(/\.(webp|jpg)$/, '_t.$1')]);
    await db().storage.from('card-photos').remove(paths);
  }
  return json({ ok: true, status: patch.status ?? card.status });
});
