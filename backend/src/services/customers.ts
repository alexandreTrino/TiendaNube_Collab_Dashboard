import { z } from 'zod';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import {
  buildCustomers, customerDetail, customersOverview, listCustomers, SEGMENT_IDS,
  type ContactInfo, type Customer, type ListOptions, type PurchaseLine,
} from './customers-core.js';
import { previousPeriod, todayLocal } from './dates.js';
import { CONFIRMED, csvCell, type Filters } from './metrics.js';

/**
 * Código con el que la marca ve a cada cliente. Es distinto en cada marca ($1), así que dos marcas
 * no pueden cruzar sus listas para saber qué clientes comparten.
 */
export const customerCode = (keyColumn: string, brandParam = '$1') =>
  `upper(left(encode(sha256(convert_to(${brandParam}::text || ':' || ${keyColumn}, 'UTF8')), 'hex'), 10))`;

/** Compras pagadas de la marca, agrupadas por cliente (todo el historial). */
async function loadCustomers(brandId: number): Promise<Customer[]> {
  const { rows } = await query(
    `SELECT ${customerCode('o.customer_key')} AS customer, o.id AS order_id, o.number, o.created_at,
            to_char(o.created_at AT TIME ZONE $2, 'YYYY-MM-DD') AS date, oi.product_id, oi.name, oi.variant_label,
            oi.quantity, oi.net, o.shipping_province, o.shipping_city
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE oi.brand_id = $1::int AND ${CONFIRMED} AND o.customer_key IS NOT NULL
      ORDER BY o.created_at, o.id, oi.id`,
    [brandId, config.timezone],
  );
  return buildCustomers(rows.map((r): PurchaseLine => ({
    customer: r.customer, orderId: r.order_id, orderNumber: r.number, at: r.created_at.toISOString(), date: r.date,
    productId: r.product_id, product: r.name, variant: r.variant_label, quantity: r.quantity, net: r.net,
    province: r.shipping_province, city: r.shipping_city,
  })));
}

/** Día de la primera compra de cada cliente en TODA la tienda. Solo se usa para totales: no se muestra por persona. */
async function loadStoreFirst(brandId: number): Promise<Map<string, string>> {
  const { rows } = await query(
    `SELECT ${customerCode('o.customer_key')} AS customer, to_char(MIN(o.created_at) AT TIME ZONE $2, 'YYYY-MM-DD') AS first
       FROM orders o
      WHERE ${CONFIRMED} AND o.customer_key IN (
              SELECT o2.customer_key FROM orders o2 JOIN order_items oi ON oi.order_id = o2.id WHERE oi.brand_id = $1::int)
      GROUP BY o.customer_key`,
    [brandId, config.timezone],
  );
  return new Map(rows.map((r) => [r.customer, r.first]));
}

/** Contactos de quienes le compraron a la marca, o null si la marca no tiene ese permiso. */
async function loadContacts(brandId: number): Promise<Map<string, ContactInfo> | null> {
  const { contact } = await customerAccess(brandId);
  if (!contact) return null;
  const { rows } = await query(
    `SELECT ${customerCode('c.key')} AS customer, c.name, c.email, c.phone, c.accepts_marketing
       FROM customers c
      WHERE EXISTS (SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id = o.id
                     WHERE o.customer_key = c.key AND oi.brand_id = $1::int AND ${CONFIRMED})`,
    [brandId],
  );
  return new Map(rows.map((r) => [r.customer, { name: r.name, email: r.email, phone: r.phone, acceptsMarketing: r.accepts_marketing }]));
}

/** Permisos de la marca sobre sus clientes, leídos siempre de la base. */
export async function customerAccess(brandId: number): Promise<{ panel: boolean; contact: boolean }> {
  const { rows } = await query('SELECT customers_panel, customers_contact FROM brands WHERE id = $1', [brandId]);
  return { panel: rows[0]?.customers_panel ?? false, contact: rows[0]?.customers_contact ?? false };
}

const toCore = (f: Filters) => ({ from: f.from, to: f.to, province: f.province, products: f.products });

/** Cuántos pedidos pagados de la marca traen un comprador identificable. */
async function coverage(brandId: number) {
  const { rows } = await query(
    `SELECT COUNT(DISTINCT o.id)::int AS orders, COUNT(DISTINCT o.id) FILTER (WHERE o.customer_key IS NOT NULL)::int AS identified
       FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE oi.brand_id = $1 AND ${CONFIRMED}`,
    [brandId],
  );
  return rows[0] as { orders: number; identified: number };
}

export async function overview(brandId: number, f: Filters, granularity?: 'day' | 'week' | 'month') {
  const [customers, storeFirst, cover] = await Promise.all([loadCustomers(brandId), loadStoreFirst(brandId), coverage(brandId)]);
  return { ...customersOverview(customers, toCore(f), previousPeriod(f.from, f.to), storeFirst, todayLocal(), granularity), coverage: cover };
}

export const listSchema = z.object({
  scope: z.enum(['period', 'all']).default('period'),
  kind: z.enum(['all', 'new', 'returning']).default('all'),
  segment: z.enum(SEGMENT_IDS as [string, ...string[]]).optional(),
  due: z.enum(['0', '1']).default('0').transform((v) => v === '1'),
  q: z.string().max(120).optional(),
  sort: z.enum(['recent', 'revenue', 'orders', 'first']).default('recent'),
});

async function filtered(brandId: number, f: Filters, q: unknown) {
  const opts = listSchema.parse(q) as ListOptions;
  const [customers, contacts] = await Promise.all([loadCustomers(brandId), loadContacts(brandId)]);
  return { rows: listCustomers(customers, toCore(f), opts, todayLocal(), contacts), contact: contacts !== null };
}

export async function list(brandId: number, f: Filters, q: unknown, page: number, pageSize: number) {
  const { rows, contact } = await filtered(brandId, f, q);
  return { page, pageSize, total: rows.length, contact, rows: rows.slice((page - 1) * pageSize, page * pageSize) };
}

export async function detail(brandId: number, code: string) {
  const [customers, contacts] = await Promise.all([loadCustomers(brandId), loadContacts(brandId)]);
  const d = customerDetail(customers, code.toUpperCase(), todayLocal(), contacts?.get(code.toUpperCase()) ?? null);
  return d && { ...d, contactAllowed: contacts !== null };
}

const SEGMENT_LABEL: Record<string, string> = { fan: 'Fan', repeat: 'Recurrente', first: 'Primera compra', at_risk: 'En riesgo', dormant: 'Dormido' };
const yesNo = (v: boolean | null | undefined) => (v === true ? 'sí' : v === false ? 'no' : 'sin dato');

export async function csv(brandId: number, f: Filters, q: unknown) {
  const { rows, contact } = await filtered(brandId, f, q);
  const header = ['cliente', ...(contact ? ['nombre', 'correo', 'telefono', 'acepta_promociones'] : []),
    'estado', 'ciudad', 'tipo', 'pedidos', 'unidades', 'venta_neta', 'primera_compra', 'ultima_compra', 'dias_sin_comprar', 'producto_favorito'];
  const lines = rows.map((r) => [
    r.code,
    // El teléfono va solo con dígitos: así Excel no lo toma como fórmula y sirve para WhatsApp.
    ...(contact ? [r.contact?.name, r.contact?.email, r.contact?.phone?.replace(/\D/g, ''), yesNo(r.contact?.acceptsMarketing)] : []),
    r.province, r.city, SEGMENT_LABEL[r.segment], r.orders, r.units, r.revenue, r.first, r.last, r.daysSinceLast, r.topProduct,
  ].map(csvCell).join(','));
  return { text: '\uFEFF' + [header.join(','), ...lines].join('\n'), rows: rows.length, contact };
}
