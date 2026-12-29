import { z } from 'zod';
import { query, tx } from '../db/pool.js';
import { costsOverview, defaultRate, type CostOrder, type CostSettings, type Granularity } from './costs-core.js';
import { previousPeriod } from './dates.js';
import { autoGranularity, buildWhere, CONFIRMED, type Filters } from './metrics.js';

/**
 * Pedidos pagados con productos de la marca. Siempre pagados, sin importar el filtro de estado: en un pedido
 * pendiente o cancelado todavía no hay (o ya no hay) gasto.
 */
async function loadOrders(brandId: number, f: Filters): Promise<CostOrder[]> {
  const { where, params } = buildWhere(brandId, { ...f, status: 'confirmed' });
  const { rows } = await query(
    `SELECT to_char(o.created_at AT TIME ZONE $4, 'YYYY-MM-DD') AS date, SUM(oi.gross) AS gross, SUM(oi.discount) AS discount,
            COUNT(*)::int AS lines, w.gross AS order_gross, w.lines AS order_lines, o.total, o.shipping_owner, o.shipping_customer,
            o.pickup, o.payment_provider, o.payment_method, o.installments, o.storefront
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       CROSS JOIN LATERAL (SELECT SUM(x.gross) AS gross, COUNT(*)::int AS lines FROM order_items x WHERE x.order_id = o.id) w
      WHERE ${where} GROUP BY o.id, w.gross, w.lines`,
    params,
  );
  return rows.map((r) => ({
    date: r.date, gross: r.gross, discount: r.discount,
    share: r.order_gross > 0 ? r.gross / r.order_gross : r.lines / r.order_lines,
    total: r.total, shippingOwner: r.shipping_owner, shippingCustomer: r.shipping_customer, pickup: r.pickup,
    provider: r.payment_provider, method: r.payment_method, installments: r.installments, storefront: r.storefront,
  }));
}

async function loadSettings(): Promise<CostSettings> {
  const [s, rates] = await Promise.all([
    query('SELECT vat_rate, shipping_fallback FROM cost_settings WHERE id = 1'),
    query('SELECT provider, method, payment_rate, payment_fixed, platform_rate FROM fee_rates'),
  ]);
  return {
    vatRate: s.rows[0].vat_rate,
    shippingFallback: s.rows[0].shipping_fallback,
    rates: rates.rows.map((r) => ({
      provider: r.provider, method: r.method, paymentRate: r.payment_rate, paymentFixed: r.payment_fixed, platformRate: r.platform_rate,
    })),
  };
}

export async function overview(brandId: number, f: Filters, granularity?: Granularity) {
  const [current, previous, settings] = await Promise.all([
    loadOrders(brandId, f),
    loadOrders(brandId, { ...f, ...previousPeriod(f.from, f.to) }),
    loadSettings(),
  ]);
  return costsOverview(current, previous, settings, { from: f.from, to: f.to }, granularity ?? autoGranularity(f));
}

// ---------- Tarifas ----------

const rate = z.number().min(0).max(1).nullable();
const amount = z.number().min(0).max(100000).nullable();
export const feesSchema = z.object({
  vatRate: z.number().min(0).max(1),
  shippingFallback: amount,
  rates: z.array(z.object({
    provider: z.string().trim().min(1).max(120),
    method: z.string().trim().max(60),
    paymentRate: rate, paymentFixed: amount, platformRate: rate,
  })).max(100),
});

/** Tarifas registradas más los medios de pago que aparecen en los pedidos pagados, para completarlas. */
export async function getFees() {
  const [settings, used, shipping] = await Promise.all([
    loadSettings(),
    query(
      `SELECT o.payment_provider AS provider, COALESCE(o.payment_method, '') AS method, COUNT(*)::int AS orders, MAX(o.created_at) AS last
         FROM orders o WHERE ${CONFIRMED} AND o.payment_provider IS NOT NULL GROUP BY 1, 2`,
    ),
    query(
      `SELECT COUNT(*)::int AS orders, COUNT(*) FILTER (WHERE o.shipping_owner > 0)::int AS reported
         FROM orders o WHERE ${CONFIRMED} AND NOT o.pickup`,
    ),
  ]);
  const key = (r: { provider: string; method: string }) => `${r.provider.toLowerCase()}|${r.method.toLowerCase()}`;
  const saved = new Map(settings.rates.map((r) => [key(r), r]));
  const rows = used.rows.map((u) => {
    const s = saved.get(key(u as any));
    saved.delete(key(u as any));
    const d = defaultRate(u.provider);
    return {
      provider: u.provider as string, method: u.method as string, orders: u.orders as number, lastOrder: u.last as string | null,
      paymentRate: s?.paymentRate ?? d.paymentRate, paymentFixed: s?.paymentFixed ?? d.paymentFixed, platformRate: s?.platformRate ?? d.platformRate,
    };
  });
  for (const r of saved.values()) rows.push({ ...r, orders: 0, lastOrder: null });
  rows.sort((a, b) => b.orders - a.orders || a.provider.localeCompare(b.provider));
  return { vatRate: settings.vatRate, shippingFallback: settings.shippingFallback, rates: rows, shipping: shipping.rows[0] as { orders: number; reported: number } };
}

export async function saveFees(body: z.infer<typeof feesSchema>) {
  await tx(async (db) => {
    await db.query('UPDATE cost_settings SET vat_rate = $1, shipping_fallback = $2, updated_at = now() WHERE id = 1', [body.vatRate, body.shippingFallback]);
    for (const r of body.rates) {
      await db.query(
        `INSERT INTO fee_rates (provider, method, payment_rate, payment_fixed, platform_rate) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (provider, method) DO UPDATE SET payment_rate = EXCLUDED.payment_rate, payment_fixed = EXCLUDED.payment_fixed,
           platform_rate = EXCLUDED.platform_rate, updated_at = now()`,
        [r.provider, r.method, r.paymentRate, r.paymentFixed, r.platformRate],
      );
    }
  });
}
