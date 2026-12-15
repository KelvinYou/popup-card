/** Thin Supabase client: edge functions and RPC over fetch, photos through storage-js. No auth, only the publishable key. */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? '';
const KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
export const backendConfigured = !!SUPABASE_URL && !!KEY;

export class ApiError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}

const headers = { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json' };

async function post<T>(path: string, body: unknown): Promise<T> {
  if (!backendConfigured) throw new ApiError('not_configured', 0);
  let res: Response;
  try { res = await fetch(SUPABASE_URL + path, { method: 'POST', headers, body: JSON.stringify(body) }); }
  catch { throw new ApiError('network', 0); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data?.error === 'string' ? data.error : 'server', res.status);
  return data as T;
}

export const fn = <T>(name: string, body: unknown) => post<T>(`/functions/v1/${name}`, body);
export const rpc = <T>(name: string, args: unknown) => post<T>(`/rest/v1/rpc/${name}`, args);

/** Public URL of a stored photo (`thumb` swaps in the `_t` thumbnail). */
export const photoUrl = (path: string, thumb = false) =>
  `${SUPABASE_URL}/storage/v1/object/public/card-photos/${thumb ? path.replace(/\.(webp|jpg)$/, '_t.$1') : path}`;

export async function storage() {
  const { StorageClient } = await import('@supabase/storage-js');
  return new StorageClient(`${SUPABASE_URL}/storage/v1`, { apikey: KEY, Authorization: `Bearer ${KEY}` });
}
