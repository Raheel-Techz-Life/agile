export class ApiError extends Error { constructor(public status: number, message: string, public details?: string[], public data: any = {}) { super(message); } }
type Mode = 'server' | 'demo';
let mode: Promise<Mode> | null = null;
/**
 * Is our API there? It always answers /auth/me with JSON, so anything else (a static host's 404 page or index.html) means the
 * site is hosted on its own and the in-browser demo takes over. VITE_DEMO=on forces the demo, VITE_DEMO=off disables it.
 */
export const apiMode = () => mode ??= (async (): Promise<Mode> => {
  if (import.meta.env.VITE_DEMO === 'on') return 'demo';
  if (import.meta.env.VITE_DEMO === 'off') return 'server';
  try {
    const r = await fetch('/api/v1/auth/me', { credentials: 'include' });
    if (r.status >= 500) { mode = null; return 'server'; } // a real API that is down must show an error, never sample data
    const d = await r.json().catch(() => null);
    return d && ('user' in d || typeof d.error === 'string') ? 'server' : 'demo';
  } catch { mode = null; return 'server'; } // no network at all: report the error and check again next time
})();
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  if (await apiMode() === 'demo') return (await import('./demo/engine')).demoApi(path, opts) as Promise<T>;
  const r = await fetch(`/api/v1${path}`, { method: opts.method ?? 'GET', credentials: 'include',
    headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...opts.headers }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error ?? 'Request failed', data.details, data);
  return data as T;
}
export const rupees = (paise: number | null | undefined) => paise == null ? '—' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100);
export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
/** "2d 4h", "3h 12m 05s", "42s": compact time left, days shown only when relevant. */
export function duration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m ${String(sec).padStart(2, '0')}s`;
  return m ? `${m}m ${String(sec).padStart(2, '0')}s` : `${sec}s`;
}
/** Catalogue-style lot number derived from the auction id (display only). */
export const lotNo = (id: string) => `Lot ${String(parseInt(id.slice(-5), 16) % 100000).padStart(5, '0')}`;
export const CATEGORIES = ['Electronics', 'Fashion', 'Home', 'Books', 'Collectibles', 'Vehicles', 'Other'];
