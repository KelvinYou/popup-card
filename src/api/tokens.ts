/** Edit tokens live in localStorage, keyed by slug. The viewer uses them to skip `mark_opened` for the creator. */
const KEY = 'popup-card.tokens';
type Store = Record<string, string>;

function read(): Store {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; } catch { return {}; }
}
export const saveToken = (slug: string, token: string) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [slug]: token })); } catch { /* private mode */ } };
export const getToken = (slug: string): string | null => read()[slug] ?? null;
export const isCreator = (slug: string) => getToken(slug) !== null;
