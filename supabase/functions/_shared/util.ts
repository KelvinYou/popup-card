import { createClient } from 'npm:@supabase/supabase-js@2';

export const db = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' };
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

/** Wrap a handler: CORS preflight, POST-only, JSON body (≤ 64 KB), uncaught errors → 500 without details. */
export function serve(handler: (req: Request, body: Record<string, unknown>, ip: string) => Promise<Response>) {
  Deno.serve(async req => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    try {
      const text = await req.text();
      if (text.length > 65536) return json({ error: 'too_large' }, 413);
      const body = JSON.parse(text || '{}');
      if (typeof body !== 'object' || body === null || Array.isArray(body)) return json({ error: 'bad_request' }, 400);
      return await handler(req, body, (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown');
    } catch (e) {
      if (e instanceof SyntaxError) return json({ error: 'bad_request' }, 400);
      console.error(e);
      return json({ error: 'server' }, 500);
    }
  });
}

const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export function newSlug(): string {
  let s = '';
  while (s.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < 10) s += B62[b % 62];
  return s;
}
export const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function sha256Hex(s: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Load a card and check its edit token. Same "not_found" for a wrong slug and a wrong token, so slugs can't be probed. */
export async function authCard(slug: unknown, token: unknown) {
  if (typeof slug !== 'string' || !/^[A-Za-z0-9]{10}$/.test(slug) || typeof token !== 'string' || token.length > 100) return null;
  const { data } = await db().from('cards').select('slug, draft, status, edit_hash').eq('slug', slug).maybeSingle();
  if (!data || !safeEqual(data.edit_hash, await sha256Hex(token))) return null;
  return data as { slug: string; draft: Record<string, unknown>; status: 'draft' | 'published' | 'removed'; edit_hash: string };
}

export async function limited(ip: string, bucket: 'create' | 'upload' | 'report', max: number): Promise<boolean> {
  const { data, error } = await db().rpc('rate_limit_hit', { p_ip: ip, p_bucket: bucket, p_max: max });
  if (error) throw error;
  return data === false;
}
