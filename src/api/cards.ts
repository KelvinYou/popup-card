import type { CardDraft } from '../draft';
import { fn, rpc } from './client';

export interface EditCredentials { slug: string; token: string }

export const createCard = (draft: CardDraft) => fn<EditCredentials>('create-card', { draft });
export const saveCard = (c: EditCredentials, draft: CardDraft, publish = false) => fn<{ ok: true; status?: string }>('update-card', { ...c, draft, publish });
export const publishCard = (c: EditCredentials) => fn<{ ok: true; status?: string }>('update-card', { ...c, publish: true });
export const readForEdit = (c: EditCredentials) => fn<{ draft: CardDraft; status: string }>('update-card', { ...c, read: true });
export const reportCard = (slug: string, reason: string) => fn<{ ok: true }>('report-card', { slug, reason });

/** A published card, or null when the slug is unknown, still a draft, or removed (they look the same on purpose). */
export async function loadCard(slug: string): Promise<{ slug: string; draft: CardDraft; occasion: string } | null> {
  return rpc<{ slug: string; draft: CardDraft; occasion: string } | null>('get_card', { p_slug: slug });
}
export const markOpened = (slug: string) => rpc<null>('mark_opened', { p_slug: slug }).catch(() => {});

// edit credentials live in localStorage; the creator opening their own card must not count as "opened"
const KEY = 'popup-card:cards';
const all = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
export const rememberCard = (c: EditCredentials) => localStorage.setItem(KEY, JSON.stringify({ ...all(), [c.slug]: c.token }));
export const tokenFor = (slug: string): string | undefined => all()[slug];
