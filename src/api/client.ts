import type { CardDraft } from '../draft';

/** Thin fetch client for the Supabase backend (no supabase-js: keeps the card bundle small). */
const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const backendConfigured = () => !!URL_ && !!KEY;

export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(`${status} ${code}`); }
}

async function call<T>(path: string, body: unknown): Promise<T> {
  if (!URL_ || !KEY) throw new ApiError(0, 'not_configured');
  let res: Response;
  try {
    res = await fetch(URL_ + path, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, authorization: `Bearer ${KEY}` }, body: JSON.stringify(body) });
  } catch { throw new ApiError(0, 'network'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof data?.error === 'string' ? data.error : 'server');
  return data as T;
}
const fn = <T>(name: string, body: unknown) => call<T>(`/functions/v1/${name}`, body);

export interface PublicCard { slug: string; draft: CardDraft; occasion: string }
export interface SignedUpload { photo: { path: string; token: string }; thumb: { path: string; token: string } }

export const createCard = (draft: CardDraft) => fn<{ slug: string; token: string }>('create-card', { draft });
export const updateCard = (slug: string, token: string, patch: { draft?: CardDraft; publish?: boolean }) => fn<{ ok: true; status?: string }>('update-card', { slug, token, ...patch });
export const signUpload = (slug: string, token: string, ext: 'webp' | 'jpg') => fn<SignedUpload>('sign-upload', { slug, token, ext });
export const reportCard = (slug: string, reason: string) => fn<{ ok: true }>('report-card', { slug, reason });

/** Published card by slug, or null (missing, draft and removed look the same). */
export async function getCard(slug: string): Promise<PublicCard | null> {
  return (await call<PublicCard | null>('/rest/v1/rpc/get_card', { p_slug: slug })) ?? null;
}
/** Fire and forget; a failure must never break opening the card. */
export function markOpened(slug: string): void {
  call('/rest/v1/rpc/mark_opened', { p_slug: slug }).catch(() => {});
}

export const photoUrl = (path: string) => `${URL_}/storage/v1/object/public/card-photos/${path}`;
export const thumbUrl = (path: string) => photoUrl(path.replace(/\.(webp|jpg)$/, '_t.$1'));

/** PUT a blob to a signed upload URL from `signUpload`. */
export async function uploadBlob(target: { path: string; token: string }, blob: Blob): Promise<void> {
  if (!URL_ || !KEY) throw new ApiError(0, 'not_configured');
  const res = await fetch(`${URL_}/storage/v1/object/upload/sign/card-photos/${target.path}?token=${encodeURIComponent(target.token)}`, {
    method: 'PUT', headers: { 'content-type': blob.type, 'x-upsert': 'false', apikey: KEY }, body: blob,
  });
  if (!res.ok) throw new ApiError(res.status, 'upload_failed');
}
