import { z } from 'zod';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { addDays, daysBetweenInclusive, previousPeriod, todayLocal } from './dates.js';

// ---------- Filtros ----------

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const filtersSchema = z.object({
  from: date.optional(),
  to: date.optional(),
  status: z.enum(['confirmed', 'pending', 'cancelled', 'all']).default('confirmed'),
  products: z.string().optional(),
  province: z.string().max(120).optional(),
});

export interface Filters {
  from: string;
  to: string;
  status: 'confirmed' | 'pending' | 'cancelled' | 'all';
  products: number[];
  province?: string;
}

export function parseFilters(q: unknown): Filters {
  const f = filtersSchema.parse(q);
  const to = f.to ?? todayLocal();
  let from = f.from ?? addDays(to, -29);
  if (from > to) from = to;
  // Máximo ~3 años por consulta.
  if (daysBetweenInclusive(from, to) > 1100) from = addDays(to, -1099);
  const products = (f.products ?? '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 50);
  return { from, to, status: f.status, products, province: f.province || undefined };
}

/** Pedido pagado y no cancelado (alias `o`). */
export const CONFIRMED = `(o.status <> 'cancelled' AND o.payment_status IN ('paid','partially_paid','partially_refunded'))`;
const STATUS_SQL: Record<Filters['status'], string> = {
  confirmed: CONFIRMED,
  pending: `(o.status <> 'cancelled' AND o.payment_status IN ('pending','authorized'))`,
  cancelled: `(o.status = 'cancelled' OR o.payment_status IN ('refunded','voided'))`,
  all: `(o.payment_status <> 'abandoned')`,
};

/**
 * Construye el WHERE común. El primer parámetro SIEMPRE es la marca: ninguna consulta
 * del dashboard puede leer líneas de otra marca.
 */
export function buildWhere(brandId: number, f: Filters) {
  const params: unknown[] = [brandId, f.from, f.to, config.timezone];
  const conds = [
    'oi.brand_id = $1',
    'o.created_at >= ($2::date::timestamp AT TIME ZONE $4)',
    'o.created_at < (($3::date + 1)::timestamp AT TIME ZONE $4)',
    STATUS_SQL[f.status],
  ];
  if (f.products.length) {
    params.push(f.products);
    conds.push(`oi.product_id = ANY($${params.length}::bigint[])`);
  }
  if (f.province) {
    params.push(f.province);
    conds.push(`COALESCE(o.shipping_province, 'Sin dato') = $${params.length}`);
  }
  return { where: conds.join(' AND '), params };
}

const FROM = 'FROM order_items oi JOIN orders o ON o.id = oi.order_id';

// ---------- Resumen ----------

async function totals(brandId: number, f: Filters) {
  const { where, params } = buildWhere(brandId, f);
  const { rows } = await query(
    `SELECT COALESCE(SUM(oi.net), 0) AS revenue, COALESCE(SUM(oi.gross), 0) AS gross,
            COALESCE(SUM(oi.discount), 0) AS discount, COALESCE(SUM(oi.quantity), 0) AS units,
            COUNT(DISTINCT oi.order_id) AS orders, COUNT(DISTINCT oi.product_id) AS products
       ${FROM} WHERE ${where}`,
    params,
  );
  const r = rows[0];
  return {
    revenue: r.revenue, gross: r.gross, discount: r.discount, units: r.units, orders: r.orders,
    productsSold: r.products,
    avgTicket: r.orders ? r.revenue / r.orders : 0,
    unitsPerOrder: r.orders ? r.units / r.orders : 0,
  };
}

export async function getBrand(brandId: number) {
  const { rows } = await query(
    `SELECT id, name, slug, tn_brand_name, logo_url, description, contact_name, contact_email, commission_rate,
            show_payout, monthly_goal, low_stock_threshold, active, customers_panel, customers_contact, show_costs
       FROM brands WHERE id = $1`,
    [brandId],
  );
  return rows[0] ?? null;
}

export async function summary(brandId: number, f: Filters) {
  const prev = previousPeriod(f.from, f.to);
  const [current, previous, brand, byStatus, sync] = await Promise.all([
    totals(brandId, f),
    totals(brandId, { ...f, ...prev }),
    getBrand(brandId),
    statusBreakdown(brandId, f),
    query(`SELECT value FROM sync_state WHERE key = 'last_run'`),
  ]);
  let payout = null;
  if (brand?.show_payout && brand.commission_rate !== null) {
    const commission = current.revenue * brand.commission_rate;
    payout = { commissionRate: brand.commission_rate, commission, payout: current.revenue - commission };
  }
  return {
    period: { from: f.from, to: f.to, days: daysBetweenInclusive(f.from, f.to) },
    previousPeriod: prev,
    current,
    previous,
    byStatus,
    payout,
    goal: await monthlyGoal(brandId, brand?.monthly_goal ?? null),
    lastSync: sync.rows[0]?.value?.at ?? null,
  };
}

async function statusBreakdown(brandId: number, f: Filters) {
  const out: Record<string, { orders: number; revenue: number; units: number }> = {};
  for (const status of ['confirmed', 'pending', 'cancelled'] as const) {
    const t = await totals(brandId, { ...f, status });
    out[status] = { orders: t.orders, revenue: t.revenue, units: t.units };
  }
  return out;
}

async function monthlyGoal(brandId: number, goal: number | null) {
  if (!goal) return null;
  const today = todayLocal();
  const monthStart = `${today.slice(0, 8)}01`;
  const t = await totals(brandId, { from: monthStart, to: today, status: 'confirmed', products: [] });
  const [y, m] = today.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const elapsed = Number(today.slice(8, 10));
  return {
    goal,
    monthToDate: t.revenue,
    progress: t.revenue / goal,
    projected: (t.revenue / elapsed) * daysInMonth,
    daysLeft: daysInMonth - elapsed,
  };
}

// ---------- Serie temporal ----------

export type Granularity = 'day' | 'week' | 'month';

export function autoGranularity(f: Filters): Granularity {
  const d = daysBetweenInclusive(f.from, f.to);
  return d <= 62 ? 'day' : d <= 210 ? 'week' : 'month';
}

export async function timeseries(brandId: number, f: Filters, g: Granularity) {
  const { where, params } = buildWhere(brandId, f);
  params.push(g);
  const gi = `$${params.length}`;
  const { rows } = await query(
    `WITH series AS (
       SELECT generate_series(date_trunc(${gi}, $2::date::timestamp), date_trunc(${gi}, $3::date::timestamp),
                              ('1 ' || ${gi})::interval)::date AS period
     ), agg AS (
       SELECT date_trunc(${gi}, o.created_at AT TIME ZONE $4)::date AS period,
              SUM(oi.net) AS revenue, SUM(oi.quantity) AS units, COUNT(DISTINCT oi.order_id) AS orders
         ${FROM} WHERE ${where} GROUP BY 1
     )
     SELECT to_char(s.period, 'YYYY-MM-DD') AS period, COALESCE(a.revenue, 0) AS revenue,
            COALESCE(a.units, 0)::int AS units, COALESCE(a.orders, 0)::int AS orders
       FROM series s LEFT JOIN agg a USING (period) ORDER BY s.period`,
    params,
  );
  return rows;
}

export async function timeseriesWithPrevious(brandId: number, f: Filters, g?: Granularity) {
  const gran = g ?? autoGranularity(f);
  const prev = previousPeriod(f.from, f.to);
  const [current, previous] = await Promise.all([
    timeseries(brandId, f, gran),
    timeseries(brandId, { ...f, ...prev }, gran),
  ]);
  return { granularity: gran, current, previous };
}

// ---------- Productos ----------

async function salesByProduct(brandId: number, f: Filters) {
  const { where, params } = buildWhere(brandId, f);
  const { rows } = await query(
    `SELECT oi.product_id, SUM(oi.net) AS revenue, SUM(oi.gross) AS gross, SUM(oi.quantity)::int AS units,
            COUNT(DISTINCT oi.order_id)::int AS orders
       ${FROM} WHERE ${where} GROUP BY oi.product_id`,
    params,
  );
  return new Map(rows.map((r) => [r.product_id, r]));
}

export async function products(brandId: number, f: Filters) {
  const prev = previousPeriod(f.from, f.to);
  const [cur, old, list] = await Promise.all([
    salesByProduct(brandId, f),
    salesByProduct(brandId, { ...f, ...prev }),
    query(
      `SELECT p.id, p.name, p.image_url, p.published, p.deleted,
              SUM(v.stock) FILTER (WHERE v.stock IS NOT NULL)::int AS stock,
              bool_or(v.stock IS NULL) AS unlimited, MIN(v.price) AS min_price, MAX(v.price) AS max_price,
              COUNT(v.id)::int AS variants
         FROM products p LEFT JOIN variants v ON v.product_id = p.id
        WHERE p.brand_id = $1 ${f.products.length ? 'AND p.id = ANY($2::bigint[])' : ''}
        GROUP BY p.id`,
      f.products.length ? [brandId, f.products] : [brandId],
    ),
  ]);
  const totalRevenue = [...cur.values()].reduce((s, r) => s + r.revenue, 0);
  return list.rows
    .filter((p) => !p.deleted || cur.has(p.id))
    .map((p) => {
      const c = cur.get(p.id);
      const o = old.get(p.id);
      return {
        id: p.id,
        name: p.name,
        imageUrl: p.image_url,
        published: p.published,
        variants: p.variants,
        minPrice: p.min_price,
        maxPrice: p.max_price,
        stock: p.unlimited ? null : p.stock ?? 0,
        revenue: c?.revenue ?? 0,
        units: c?.units ?? 0,
        orders: c?.orders ?? 0,
        avgPrice: c?.units ? c.revenue / c.units : 0,
        share: totalRevenue ? (c?.revenue ?? 0) / totalRevenue : 0,
        previousRevenue: o?.revenue ?? 0,
        previousUnits: o?.units ?? 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.units - a.units || a.name.localeCompare(b.name));
}

export async function productDetail(brandId: number, productId: number, f: Filters) {
  const { rows } = await query(
    'SELECT id, name, image_url, handle, published, tn_created_at FROM products WHERE id = $1 AND brand_id = $2',
    [productId, brandId],
  );
  const product = rows[0];
  if (!product) return null;
  const pf: Filters = { ...f, products: [productId] };
  const { where, params } = buildWhere(brandId, pf);
  const [series, variants, provinces, coPurchase, last30, summaryCur, summaryPrev] = await Promise.all([
    timeseriesWithPrevious(brandId, pf),
    query(
      `SELECT v.id, v.label, v.sku, v.price, v.promotional_price, v.stock,
              COALESCE(s.units, 0)::int AS units, COALESCE(s.revenue, 0) AS revenue
         FROM variants v
         LEFT JOIN (SELECT oi.variant_id, SUM(oi.quantity) AS units, SUM(oi.net) AS revenue
                      ${FROM} WHERE ${where} GROUP BY oi.variant_id) s ON s.variant_id = v.id
        WHERE v.product_id = ${'$' + (params.length + 1)}
        ORDER BY units DESC, v.label`,
      [...params, productId],
    ),
    query(
      `SELECT COALESCE(o.shipping_province, 'Sin dato') AS province, SUM(oi.quantity)::int AS units, SUM(oi.net) AS revenue
         ${FROM} WHERE ${where} GROUP BY 1 ORDER BY revenue DESC LIMIT 8`,
      params,
    ),
    // Productos de la MISMA marca que se compran junto con este (nunca se muestran productos de otras marcas).
    query(
      `SELECT p2.id, p2.name, COUNT(DISTINCT oi2.order_id)::int AS orders
         ${FROM} JOIN order_items oi2 ON oi2.order_id = oi.order_id AND oi2.product_id <> oi.product_id AND oi2.brand_id = $1
         JOIN products p2 ON p2.id = oi2.product_id
        WHERE ${where} GROUP BY p2.id, p2.name ORDER BY orders DESC LIMIT 5`,
      params,
    ),
    totals(brandId, { from: addDays(todayLocal(), -29), to: todayLocal(), status: 'confirmed', products: [productId] }),
    totals(brandId, pf),
    totals(brandId, { ...pf, ...previousPeriod(f.from, f.to) }),
  ]);
  const finite = variants.rows.filter((v) => v.stock !== null);
  const stock = variants.rows.some((v) => v.stock === null) ? null : finite.reduce((s, v) => s + v.stock, 0);
  const velocity = last30.units / 30;
  return {
    product: { id: product.id, name: product.name, imageUrl: product.image_url, published: product.published, createdAt: product.tn_created_at },
    current: summaryCur,
    previous: summaryPrev,
    series,
    variants: variants.rows,
    provinces: provinces.rows,
    coPurchase: coPurchase.rows,
    stock: { total: stock, unitsLast30: last30.units, velocityPerDay: velocity, daysOfStock: stock !== null && velocity > 0 ? stock / velocity : null },
  };
}

// ---------- Geografía y horarios ----------

export async function geo(brandId: number, f: Filters) {
  const { where, params } = buildWhere(brandId, f);
  const { rows } = await query(
    `SELECT COALESCE(o.shipping_province, 'Sin dato') AS province, SUM(oi.net) AS revenue,
            SUM(oi.quantity)::int AS units, COUNT(DISTINCT oi.order_id)::int AS orders
       ${FROM} WHERE ${where} GROUP BY 1 ORDER BY revenue DESC`,
    params,
  );
  return rows;
}

export async function heatmap(brandId: number, f: Filters) {
  const { where, params } = buildWhere(brandId, f);
  const { rows } = await query(
    `SELECT EXTRACT(ISODOW FROM o.created_at AT TIME ZONE $4)::int AS dow,
            EXTRACT(HOUR FROM o.created_at AT TIME ZONE $4)::int AS hour,
            COUNT(DISTINCT oi.order_id)::int AS orders, SUM(oi.net) AS revenue
       ${FROM} WHERE ${where} GROUP BY 1, 2`,
    params,
  );
  return rows;
}

// ---------- Detalle de ventas ----------

/** Celda de CSV segura: escapa comillas y evita inyección de fórmulas al abrir el archivo en Excel. */
export function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v !== 'number' ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const SYSTEM_COUPON = /^(TROCA|DRAFT-ORDER|EDIT-ORDER|POS-ORDER)/i;

/** Datos del comprador: solo en pedidos pagados y solo si la marca tiene permiso en este momento. */
const CONTACT_JOIN = `LEFT JOIN customers c ON c.key = o.customer_key AND ${CONFIRMED}
                        AND EXISTS (SELECT 1 FROM brands b WHERE b.id = $1 AND b.customers_contact)`;

export async function sales(brandId: number, f: Filters, page = 1, pageSize = 25) {
  const { where, params } = buildWhere(brandId, f);
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await query(
    `SELECT c.key IS NOT NULL AS has_contact, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
            o.id, o.number, o.created_at, o.status, o.payment_status, o.shipping_province, o.shipping_city, o.coupon_codes,
            json_agg(json_build_object('productId', oi.product_id, 'name', oi.name, 'variant', oi.variant_label, 'sku', oi.sku,
                     'quantity', oi.quantity, 'unitPrice', oi.unit_price, 'discount', oi.discount, 'net', oi.net) ORDER BY oi.id) AS items,
            SUM(oi.quantity)::int AS units, SUM(oi.gross) AS gross, SUM(oi.discount) AS discount, SUM(oi.net) AS net,
            COUNT(*) OVER () AS total_count
       ${FROM} ${CONTACT_JOIN} WHERE ${where}
      GROUP BY o.id, c.key ORDER BY o.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return {
    page,
    pageSize,
    total: rows[0]?.total_count ?? 0,
    rows: rows.map((r) => ({
      orderNumber: r.number,
      date: r.created_at,
      status: r.status,
      paymentStatus: r.payment_status,
      province: r.shipping_province,
      city: r.shipping_city,
      customer: r.has_contact ? { name: r.customer_name, email: r.customer_email, phone: r.customer_phone } : null,
      coupons: (r.coupon_codes ?? []).filter((c: string) => !SYSTEM_COUPON.test(c)),
      items: r.items.map((i: any) => ({ ...i, unitPrice: Number(i.unitPrice), discount: Number(i.discount), net: Number(i.net) })),
      units: r.units,
      gross: r.gross,
      discount: r.discount,
      net: r.net,
    })),
  };
}

export async function salesCsv(brandId: number, f: Filters): Promise<string> {
  const { where, params } = buildWhere(brandId, f);
  const contact = Boolean((await getBrand(brandId))?.customers_contact);
  const { rows } = await query(
    `SELECT c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
            o.number, to_char(o.created_at AT TIME ZONE $4, 'YYYY-MM-DD HH24:MI') AS fecha, o.status, o.payment_status,
            o.shipping_province, o.shipping_city, oi.name, oi.variant_label, oi.sku, oi.quantity, oi.unit_price, oi.discount, oi.net
       ${FROM} ${CONTACT_JOIN} WHERE ${where} ORDER BY o.created_at DESC, oi.id`,
    params,
  );
  const header = ['pedido', 'fecha', 'estado', 'pago', 'estado_envio', 'ciudad', 'producto', 'variante', 'sku', 'cantidad', 'precio_unitario', 'descuento', 'venta_neta',
    ...(contact ? ['cliente', 'correo', 'telefono'] : [])];
  const lines = rows.map((r) => [r.number, r.fecha, r.status, r.payment_status, r.shipping_province, r.shipping_city, r.name,
    r.variant_label, r.sku, r.quantity, r.unit_price, r.discount, r.net,
    ...(contact ? [r.customer_name, r.customer_email, r.customer_phone?.replace(/\D/g, '')] : [])].map(csvCell).join(','));
  return '\uFEFF' + [header.join(','), ...lines].join('\n');
}

// ---------- Inventario ----------

export async function stock(brandId: number) {
  const brand = await getBrand(brandId);
  const threshold = brand?.low_stock_threshold ?? 5;
  const today = todayLocal();
  const { rows } = await query(
    `SELECT p.id AS product_id, p.name AS product_name, p.image_url, v.id AS variant_id, v.label, v.sku, v.price, v.stock,
            COALESCE(s.units30, 0)::int AS units30
       FROM variants v JOIN products p ON p.id = v.product_id
       LEFT JOIN (
         SELECT oi.variant_id, SUM(oi.quantity) AS units30 ${FROM}
          WHERE oi.brand_id = $1 AND ${CONFIRMED}
            AND o.created_at >= ($2::date::timestamp AT TIME ZONE $3)
          GROUP BY oi.variant_id
       ) s ON s.variant_id = v.id
      WHERE p.brand_id = $1 AND NOT p.deleted
      ORDER BY p.name, v.label`,
    [brandId, addDays(today, -29), config.timezone],
  );
  return {
    threshold,
    rows: rows.map((r) => {
      const velocity = r.units30 / 30;
      const daysOfStock = r.stock === null ? null : velocity > 0 ? r.stock / velocity : null;
      let level: 'unlimited' | 'out' | 'low' | 'ok' = 'ok';
      if (r.stock === null) level = 'unlimited';
      else if (r.stock <= 0) level = 'out';
      else if (r.stock <= threshold || (daysOfStock !== null && daysOfStock < 14)) level = 'low';
      return {
        productId: r.product_id, productName: r.product_name, imageUrl: r.image_url, variantId: r.variant_id,
        variant: r.label, sku: r.sku, price: r.price, stock: r.stock, unitsLast30: r.units30,
        velocityPerDay: velocity, daysOfStock, level,
      };
    }),
  };
}

// ---------- Insights automáticos ----------

const pct = (a: number, b: number) => (b ? (a - b) / b : null);
const DOW = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(n);

export async function insights(brandId: number, f: Filters) {
  const prev = previousPeriod(f.from, f.to);
  const [cur, old, prods, hm, gg, st] = await Promise.all([
    totals(brandId, f), totals(brandId, { ...f, ...prev }), products(brandId, f), heatmap(brandId, f), geo(brandId, f), stock(brandId),
  ]);
  const out: { tone: 'positive' | 'negative' | 'neutral' | 'warning'; title: string; detail: string }[] = [];
  const g = pct(cur.revenue, old.revenue);
  if (cur.revenue === 0) {
    out.push({ tone: 'neutral', title: 'Sin ventas en este período', detail: 'Prueba un rango de fechas más amplio.' });
  } else if (g !== null) {
    out.push({
      tone: g >= 0 ? 'positive' : 'negative',
      title: `Ventas ${g >= 0 ? 'arriba' : 'abajo'} ${Math.abs(g * 100).toFixed(0)}% vs. período anterior`,
      detail: `${money(cur.revenue)} contra ${money(old.revenue)} en los ${daysBetweenInclusive(f.from, f.to)} días previos.`,
    });
  } else {
    out.push({ tone: 'positive', title: 'Primeras ventas del período', detail: `${money(cur.revenue)} en ${cur.orders} pedidos.` });
  }
  const top = prods.find((p) => p.revenue > 0);
  if (top) {
    out.push({ tone: 'neutral', title: `${top.name} lidera`, detail: `${(top.share * 100).toFixed(0)}% de tus ventas (${top.units} unidades).` });
  }
  const movers = prods
    .filter((p) => p.previousRevenue > 0 && p.revenue > 0)
    .map((p) => ({ p, d: (p.revenue - p.previousRevenue) / p.previousRevenue }))
    .sort((a, b) => b.d - a.d);
  if (movers[0] && movers[0].d > 0.2) {
    out.push({ tone: 'positive', title: `${movers[0].p.name} acelera`, detail: `+${(movers[0].d * 100).toFixed(0)}% en ventas frente al período anterior.` });
  }
  const sleeping = prods.filter((p) => p.revenue === 0 && p.published && (p.stock === null || p.stock > 0));
  if (sleeping.length && cur.revenue > 0) {
    out.push({ tone: 'warning', title: `${sleeping.length} producto(s) sin ventas`, detail: `Por ejemplo: ${sleeping.slice(0, 2).map((p) => p.name).join(', ')}. Vale revisar precio o visibilidad.` });
  }
  const byDow = new Map<number, number>();
  for (const r of hm) byDow.set(r.dow, (byDow.get(r.dow) ?? 0) + r.revenue);
  const bestDow = [...byDow.entries()].sort((a, b) => b[1] - a[1])[0];
  if (bestDow && cur.orders >= 5) {
    out.push({ tone: 'neutral', title: `El ${DOW[bestDow[0]]} es tu mejor día`, detail: 'Buen momento para lanzar promociones o contenido.' });
  }
  const topGeo = gg.find((r) => r.province !== 'Sin dato');
  if (topGeo && cur.revenue > 0) {
    out.push({ tone: 'neutral', title: `${topGeo.province} es tu estado #1`, detail: `${((topGeo.revenue / cur.revenue) * 100).toFixed(0)}% de la venta neta.` });
  }
  const low = st.rows.filter((r) => r.level === 'low' || r.level === 'out');
  if (low.length) {
    out.push({ tone: 'warning', title: `${low.length} variante(s) con stock bajo o agotado`, detail: low.slice(0, 2).map((r) => `${r.productName}${r.variant ? ` (${r.variant})` : ''}`).join(', ') });
  }
  return out;
}
