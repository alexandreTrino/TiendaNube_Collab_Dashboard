import { ApiError } from './errors';
export { ApiError };

declare const __DEMO__: boolean;
export const IS_DEMO = typeof __DEMO__ !== 'undefined' && __DEMO__;

type Params = Record<string, string | number | undefined | null>;

function qs(params?: Params) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
}

export async function api<T>(method: string, path: string, opts: { params?: Params; body?: unknown } = {}): Promise<T> {
  if (IS_DEMO) {
    const { demoRequest } = await import('./demo');
    return demoRequest<T>(method, path, opts.params ?? {}, opts.body);
  }
  const res = await fetch(`/api${path}${qs(opts.params)}`, {
    method,
    credentials: 'same-origin',
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Error inesperado');
  return data as T;
}

export const get = <T,>(path: string, params?: Params) => api<T>('GET', path, { params });
export const post = <T,>(path: string, body: unknown = {}) => api<T>('POST', path, { body });
export const patch = <T,>(path: string, body: unknown) => api<T>('PATCH', path, { body });

export const put = <T,>(path: string, body: unknown) => api<T>('PUT', path, { body });

export function csvUrl(params: Params, file: 'sales' | 'customers' = 'sales') {
  return `/api/dashboard/${file}.csv${qs(params)}`;
}
