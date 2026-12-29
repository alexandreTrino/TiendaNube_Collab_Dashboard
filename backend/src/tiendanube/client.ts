import { config } from '../config.js';
import { query } from '../db/pool.js';

export interface TnCredentials {
  storeId: string;
  accessToken: string;
}

/** Las variables de entorno tienen prioridad; si no, se usa lo guardado por el flujo OAuth. */
export async function getCredentials(): Promise<TnCredentials | null> {
  if (config.tn.storeId && config.tn.accessToken) {
    return { storeId: config.tn.storeId, accessToken: config.tn.accessToken };
  }
  const { rows } = await query<{ store_id: string; access_token: string }>(
    'SELECT store_id, access_token FROM tn_credentials WHERE id = 1',
  );
  return rows[0] ? { storeId: rows[0].store_id, accessToken: rows[0].access_token } : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class TnApiError extends Error {
  constructor(public status: number, public body: string, path: string) {
    super(`Tienda Nube ${status} en ${path}: ${body.slice(0, 300)}`);
  }
}

/** Campos que la API rechazó en el parámetro `fields`: se quitan de las llamadas siguientes. */
const rejectedFields = new Set<string>();

/** La API no aceptó `aggregates` con este token: se deja de pedir (solo agrega datos opcionales). */
let aggregatesRejected = false;

/** Lee los campos de un error "Invalid fields for this resource: a, b". */
export function invalidFieldsIn(body: string): string[] {
  const m = body.match(/invalid fields for this resource:\s*([^"}\n]+)/i);
  return m ? m[1].split(',').map((f) => f.trim()).filter(Boolean) : [];
}

function withoutParam(url: string, name: string): string {
  const u = new URL(url);
  u.searchParams.delete(name);
  return u.toString();
}

function withoutRejectedFields(url: string): string {
  if (!rejectedFields.size && !aggregatesRejected) return url;
  const u = new URL(aggregatesRejected ? withoutParam(url, 'aggregates') : url);
  const fields = u.searchParams.get('fields');
  if (!fields) return u.toString();
  const kept = fields.split(',').map((f) => f.trim()).filter((f) => f && !rejectedFields.has(f));
  if (kept.length) u.searchParams.set('fields', kept.join(','));
  else u.searchParams.delete('fields');
  return u.toString();
}

export class TnClient {
  constructor(private creds: TnCredentials, private fetchImpl: typeof fetch = fetch) {}

  private url(path: string, params?: Record<string, string | number | undefined>) {
    const u = new URL(`${config.tn.apiBase}/${config.tn.apiVersion}/${this.creds.storeId}${path}`);
    for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined) u.searchParams.set(k, String(v));
    return u.toString();
  }

  async request<T = any>(method: string, pathOrUrl: string, opts: { params?: Record<string, any>; body?: unknown } = {}) {
    let url = withoutRejectedFields(pathOrUrl.startsWith('http') ? pathOrUrl : this.url(pathOrUrl, opts.params));
    let retriedWithoutAggregates = false;
    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await this.fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.creds.accessToken}`,
          // Versiones antiguas de la API usan este encabezado; enviarlo no afecta a las nuevas.
          Authentication: `bearer ${this.creds.accessToken}`,
          'User-Agent': config.tn.userAgent,
          'Content-Type': 'application/json',
        },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
      // Límite de tasa (leaky bucket de 40 con 2 req/s): esperar y reintentar.
      if (res.status === 429 || res.status >= 500) {
        const reset = Number(res.headers.get('x-rate-limit-reset') ?? 0);
        await sleep(Math.min(Math.max(reset, 1000 * (attempt + 1)), 15000));
        continue;
      }
      const text = await res.text();
      // Una lista vacía o una página fuera de rango responde 404 "Last page is 0".
      if (res.status === 404 && /last page/i.test(text)) return { data: [] as unknown as T, headers: res.headers };
      if (!res.ok) {
        // Si la API no acepta algún campo de `fields`, se quita y se repite la llamada.
        const bad = new URL(url).searchParams.has('fields') ? invalidFieldsIn(text).filter((f) => !rejectedFields.has(f)) : [];
        if (bad.length) {
          bad.forEach((f) => rejectedFields.add(f));
          console.warn(`[tiendanube] la API no acepta estos campos en "fields" y se omiten: ${bad.join(', ')}`);
          url = withoutRejectedFields(url);
          attempt--;
          continue;
        }
        // Sin permiso o soporte para `aggregates`, el pedido se pide sin él. Si el problema era otro, el error se repite y se reporta.
        if (([400, 401, 403, 422].includes(res.status) || /aggregate/i.test(text)) && new URL(url).searchParams.has('aggregates')) {
          url = withoutParam(url, 'aggregates');
          retriedWithoutAggregates = true;
          attempt--;
          continue;
        }
        throw new TnApiError(res.status, text, url);
      }
      if (retriedWithoutAggregates && !aggregatesRejected) {
        aggregatesRejected = true;
        console.warn('[tiendanube] la API no acepta "aggregates" con este token: los pedidos se piden sin él');
      }
      const remaining = Number(res.headers.get('x-rate-limit-remaining') ?? 40);
      if (remaining < 5) await sleep(600);
      return { data: (text ? JSON.parse(text) : null) as T, headers: res.headers };
    }
    throw new TnApiError(429, 'demasiados reintentos', url);
  }

  get<T = any>(path: string, params?: Record<string, any>) {
    return this.request<T>('GET', path, { params });
  }

  post<T = any>(path: string, body: unknown) {
    return this.request<T>('POST', path, { body });
  }

  /** Recorre todas las páginas (per_page máx. 200) siguiendo el encabezado Link. */
  async *paginate<T = any>(path: string, params: Record<string, any> = {}): AsyncGenerator<T> {
    let next: string | null = this.url(path, { per_page: 200, ...params });
    let page = 1;
    while (next) {
      const res: { data: T[]; headers: Headers } = await this.request<T[]>('GET', next);
      const { data, headers } = res;
      if (!Array.isArray(data) || data.length === 0) return;
      for (const item of data) yield item;
      const link: string = headers.get('link') ?? '';
      const m: RegExpMatchArray | null = link.match(/<([^>]+)>;\s*rel="next"/);
      if (m) next = m[1];
      else if (data.length >= 200) next = this.url(path, { per_page: 200, ...params, page: ++page });
      else next = null;
    }
  }
}

export async function getClient(): Promise<TnClient | null> {
  const creds = await getCredentials();
  return creds ? new TnClient(creds) : null;
}
