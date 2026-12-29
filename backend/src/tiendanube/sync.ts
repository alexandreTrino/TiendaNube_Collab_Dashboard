import type pg from 'pg';
import { config } from '../config.js';
import { pool, query, tx } from '../db/pool.js';
import { getClient, TnClient } from './client.js';
import { keyFingerprint, orderCustomer, type OrderCustomer } from './customer.js';
import { CONFIRMED } from '../services/metrics.js';
import {
  PRODUCT_FIELDS, sanitizeOrder, sanitizeProduct,
  type OrderItemRow, type OrderRow, type ProductRow, type VariantRow,
} from './sanitize.js';

const log = (...a: unknown[]) => console.log('[sync]', ...a);

export async function getState<T = any>(key: string): Promise<T | null> {
  const { rows } = await query('SELECT value FROM sync_state WHERE key = $1', [key]);
  return rows[0]?.value ?? null;
}
export async function setState(key: string, value: unknown) {
  await query(
    `INSERT INTO sync_state(key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
}

// ---------- Productos ----------

export async function upsertProduct(db: pg.PoolClient | pg.Pool, product: ProductRow, variants: VariantRow[]) {
  await db.query(
    `INSERT INTO products (id, name, brand_raw, brand_id, handle, image_url, published, deleted, tn_created_at, tn_updated_at, synced_at)
     VALUES ($1, $2, $3, (SELECT id FROM brands WHERE lower(tn_brand_name) = lower($3)), $4, $5, $6, false, $7, $8, now())
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, brand_raw = EXCLUDED.brand_raw, brand_id = EXCLUDED.brand_id,
       handle = EXCLUDED.handle, image_url = EXCLUDED.image_url, published = EXCLUDED.published, deleted = false,
       tn_created_at = EXCLUDED.tn_created_at, tn_updated_at = EXCLUDED.tn_updated_at, synced_at = now()`,
    [product.id, product.name, product.brand_raw, product.handle, product.image_url, product.published,
      product.tn_created_at, product.tn_updated_at],
  );
  const ids = variants.map((v) => v.id);
  await db.query('DELETE FROM variants WHERE product_id = $1 AND NOT (id = ANY($2::bigint[]))', [product.id, ids]);
  for (const v of variants) {
    await db.query(
      `INSERT INTO variants (id, product_id, label, sku, price, promotional_price, stock, synced_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now())
       ON CONFLICT (id) DO UPDATE SET product_id = EXCLUDED.product_id, label = EXCLUDED.label, sku = EXCLUDED.sku,
         price = EXCLUDED.price, promotional_price = EXCLUDED.promotional_price, stock = EXCLUDED.stock, synced_at = now()`,
      [v.id, v.product_id, v.label, v.sku, v.price, v.promotional_price, v.stock],
    );
  }
}

/** Vuelve a asignar marca a productos y líneas de pedido (tras crear/editar una marca o un producto). */
export async function reattributeBrands(db: pg.PoolClient | pg.Pool = pool) {
  await db.query(
    `UPDATE products p SET brand_id = b.id
       FROM brands b WHERE lower(b.tn_brand_name) = lower(p.brand_raw) AND p.brand_id IS DISTINCT FROM b.id`,
  );
  await db.query(
    `UPDATE products p SET brand_id = NULL
      WHERE p.brand_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM brands b WHERE b.id = p.brand_id AND lower(b.tn_brand_name) = lower(p.brand_raw))`,
  );
  const { rowCount } = await db.query(
    `UPDATE order_items oi SET brand_id = p.brand_id
       FROM products p WHERE p.id = oi.product_id AND oi.brand_id IS DISTINCT FROM p.brand_id`,
  );
  // Si cambió de quién es una venta, también puede cambiar quién tiene permiso de ver a esos clientes.
  if (rowCount) await contactPermissionsChanged();
}

export async function syncProducts(client: TnClient) {
  const seen: number[] = [];
  for await (const raw of client.paginate('/products', { fields: PRODUCT_FIELDS })) {
    const { product, variants } = sanitizeProduct(raw);
    await tx((db) => upsertProduct(db, product, variants));
    seen.push(product.id);
  }
  if (seen.length) {
    await query('UPDATE products SET deleted = true WHERE NOT (id = ANY($1::bigint[]))', [seen]);
  }
  await reattributeBrands();
  await setState('products', { lastSyncAt: new Date().toISOString(), count: seen.length });
  log(`productos sincronizados: ${seen.length}`);
  return seen.length;
}

export async function syncProductById(client: TnClient, id: number) {
  const { data } = await client.get(`/products/${id}`, { fields: PRODUCT_FIELDS });
  if (!data || Array.isArray(data)) return;
  const { product, variants } = sanitizeProduct(data);
  await tx((db) => upsertProduct(db, product, variants));
  await query(
    `UPDATE order_items oi SET brand_id = p.brand_id FROM products p
      WHERE p.id = oi.product_id AND p.id = $1 AND oi.brand_id IS DISTINCT FROM p.brand_id`,
    [id],
  );
}

// ---------- Datos de contacto de clientes ----------

/** Pedido `o` pagado, con al menos un producto de una marca que puede ver los datos de sus clientes. */
const CONTACT_ALLOWED = `EXISTS (SELECT 1 FROM order_items oi JOIN brands b ON b.id = oi.brand_id
                                  WHERE oi.order_id = o.id AND b.customers_contact) AND ${CONFIRMED}`;

/** Borra los datos de contacto que ninguna marca tiene permiso de ver. */
export async function purgeContacts() {
  const { rowCount } = await query(
    `DELETE FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_key = c.key AND ${CONTACT_ALLOWED})`,
  );
  if (rowCount) log(`datos de contacto borrados (sin permiso vigente): ${rowCount}`);
}

/** Tras cambiar permisos o marcas: borra lo que sobra y, si faltan datos, pide releer el histórico en la próxima corrida. */
export async function contactPermissionsChanged() {
  await purgeContacts();
  const { rows } = await query(
    `SELECT EXISTS (SELECT 1 FROM orders o WHERE ${CONTACT_ALLOWED} AND o.customer_key IS NOT NULL
                       AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.key = o.customer_key)) AS missing`,
  );
  if (rows[0].missing) await setState('contacts_reload', { requestedAt: new Date().toISOString() });
  return rows[0].missing as boolean;
}

// ---------- Pedidos ----------

export async function upsertOrder(db: pg.PoolClient, order: OrderRow, items: OrderItemRow[], customer: OrderCustomer | null = null) {
  await db.query(
    `INSERT INTO orders (id, number, status, payment_status, currency, created_at, paid_at, cancelled_at, subtotal,
        discount_total, shipping_customer, total, shipping_province, shipping_city, storefront, coupon_codes, tn_updated_at, customer_key,
        shipping_owner, pickup, payment_provider, payment_method, installments, synced_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23, now())
     ON CONFLICT (id) DO UPDATE SET number = EXCLUDED.number, status = EXCLUDED.status, payment_status = EXCLUDED.payment_status,
       currency = EXCLUDED.currency, created_at = EXCLUDED.created_at, paid_at = EXCLUDED.paid_at, cancelled_at = EXCLUDED.cancelled_at,
       subtotal = EXCLUDED.subtotal, discount_total = EXCLUDED.discount_total, shipping_customer = EXCLUDED.shipping_customer,
       total = EXCLUDED.total, shipping_province = EXCLUDED.shipping_province, shipping_city = EXCLUDED.shipping_city,
       storefront = EXCLUDED.storefront, coupon_codes = EXCLUDED.coupon_codes, tn_updated_at = EXCLUDED.tn_updated_at,
       customer_key = EXCLUDED.customer_key, shipping_owner = EXCLUDED.shipping_owner, pickup = EXCLUDED.pickup,
       payment_provider = EXCLUDED.payment_provider, payment_method = EXCLUDED.payment_method, installments = EXCLUDED.installments,
       synced_at = now()`,
    [order.id, order.number, order.status, order.payment_status, order.currency, order.created_at, order.paid_at,
      order.cancelled_at, order.subtotal, order.discount_total, order.shipping_customer, order.total,
      order.shipping_province, order.shipping_city, order.storefront, order.coupon_codes, order.tn_updated_at, customer?.key ?? null,
      order.shipping_owner, order.pickup, order.payment_provider, order.payment_method, order.installments],
  );
  // Un pedido editado puede cambiar sus líneas: se reemplazan todas.
  await db.query('DELETE FROM order_items WHERE order_id = $1', [order.id]);
  for (const i of items) {
    await db.query(
      `INSERT INTO order_items (id, order_id, product_id, variant_id, brand_id, name, variant_label, sku, unit_price, quantity, gross, discount, net)
       VALUES ($1, $2, $3, $4, (SELECT brand_id FROM products WHERE id = $3), $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (id) DO UPDATE SET order_id = EXCLUDED.order_id, product_id = EXCLUDED.product_id, variant_id = EXCLUDED.variant_id,
         brand_id = EXCLUDED.brand_id, name = EXCLUDED.name, variant_label = EXCLUDED.variant_label, sku = EXCLUDED.sku,
         unit_price = EXCLUDED.unit_price, quantity = EXCLUDED.quantity, gross = EXCLUDED.gross, discount = EXCLUDED.discount, net = EXCLUDED.net`,
      [i.id, i.order_id, i.product_id, i.variant_id, i.name, i.variant_label, i.sku, i.unit_price, i.quantity, i.gross, i.discount, i.net],
    );
  }
  if (customer) {
    // El permiso se comprueba en la misma transacción: sin una marca autorizada no se escribe nada.
    const { name, email, phone, acceptsMarketing } = customer.contact;
    await db.query(
      `INSERT INTO customers (key, name, email, phone, accepts_marketing, updated_at)
       SELECT $2, $3, $4, $5, $6, now() FROM orders o WHERE o.id = $1 AND ${CONTACT_ALLOWED}
       ON CONFLICT (key) DO UPDATE SET name = COALESCE(EXCLUDED.name, customers.name), email = COALESCE(EXCLUDED.email, customers.email),
         phone = COALESCE(EXCLUDED.phone, customers.phone), accepts_marketing = COALESCE(EXCLUDED.accepts_marketing, customers.accepts_marketing),
         updated_at = now()`,
      [order.id, customer.key, name, email, phone, acceptsMarketing],
    );
  }
}

export async function saveRawOrder(raw: any) {
  const { order, items } = sanitizeOrder(raw);
  await tx((db) => upsertOrder(db, order, items, orderCustomer(raw)));
  return order;
}

/** Con esto cada pedido trae sus paquetes, y en ellos el costo del envío para la tienda. */
const ORDER_PARAMS = { aggregates: 'fulfillment_orders' };
/** Cambia cuando se empiezan a guardar datos nuevos de los pedidos: el histórico se relee una vez. */
export const ORDER_DATA_VERSION = 2;

async function pullOrders(client: TnClient, params: Record<string, string>) {
  let n = 0;
  for await (const raw of client.paginate('/orders', { status: 'any', ...ORDER_PARAMS, ...params })) {
    await saveRawOrder(raw);
    n++;
  }
  return n;
}

/** Primera carga: trae el histórico por ventanas mensuales (la API limita a 10.000 resultados por consulta). */
export async function backfillOrders(client: TnClient, from = config.tn.backfillFrom) {
  let cursor = new Date(`${from}T00:00:00Z`);
  const now = new Date();
  let total = 0;
  while (cursor < now) {
    const next = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
    const n = await pullOrders(client, { created_at_min: cursor.toISOString(), created_at_max: next.toISOString() });
    total += n;
    if (n) log(`pedidos ${cursor.toISOString().slice(0, 7)}: ${n}`);
    cursor = next;
  }
  await setState('orders', { lastSyncAt: now.toISOString(), backfillDone: true, backfillFrom: from, customerKeys: keyFingerprint(), dataVersion: ORDER_DATA_VERSION });
  return total;
}

/** Sincronización incremental: pedidos actualizados desde la última corrida (con 10 min de margen). */
export async function incrementalOrders(client: TnClient) {
  const state = await getState<{ lastSyncAt: string; backfillDone?: boolean; customerKeys?: string; dataVersion?: number }>('orders');
  // También se relee todo si los pedidos se cargaron antes de guardar algún dato (clientes, gastos) o si cambió JWT_SECRET.
  if (!state?.backfillDone || state.customerKeys !== keyFingerprint() || state.dataVersion !== ORDER_DATA_VERSION) return backfillOrders(client);
  const since = new Date(new Date(state.lastSyncAt).getTime() - 10 * 60 * 1000);
  const startedAt = new Date();
  const n = await pullOrders(client, { updated_at_min: since.toISOString() });
  await setState('orders', { ...state, lastSyncAt: startedAt.toISOString() });
  return n;
}

export async function syncOrderById(client: TnClient, id: number) {
  const { data } = await client.get(`/orders/${id}`, ORDER_PARAMS);
  if (data && !Array.isArray(data)) await saveRawOrder(data);
}

// ---------- Orquestación ----------

let running = false;

export async function runSync(mode: 'incremental' | 'full' = 'incremental') {
  if (running) return { skipped: true };
  const client = await getClient();
  if (!client) return { skipped: true, reason: 'Tienda Nube no está conectada' };
  running = true;
  let again = false;
  // Bloqueo en Postgres para que dos instancias no sincronicen a la vez.
  const lock = await pool.connect();
  try {
    const { rows } = await lock.query('SELECT pg_try_advisory_lock(724001) AS ok');
    if (!rows[0].ok) return { skipped: true, reason: 'otra sincronización en curso' };
    const products = await syncProducts(client);
    const reload = await getState<{ requestedAt: string }>('contacts_reload');
    const orders = mode === 'full' || reload ? await backfillOrders(client) : await incrementalOrders(client);
    await purgeContacts();
    if (reload) {
      await query(`DELETE FROM sync_state WHERE key = 'contacts_reload' AND value->>'requestedAt' = $1`, [reload.requestedAt]);
    }
    // Si alguien cambió un permiso durante la corrida, se atiende enseguida en otra.
    again = Boolean(await getState('contacts_reload'));
    await setState('last_run', { at: new Date().toISOString(), mode, products, orders, error: null });
    return { products, orders };
  } catch (e: any) {
    log('error', e);
    await setState('last_run', { at: new Date().toISOString(), mode, error: String(e?.message ?? e) });
    throw e;
  } finally {
    await lock.query('SELECT pg_advisory_unlock(724001)').catch(() => {});
    lock.release();
    running = false;
    if (again) setImmediate(() => runSync().catch(() => {}));
  }
}

// ---------- Webhooks ----------

export async function processWebhookEvent(id: number) {
  const { rows } = await query('SELECT * FROM webhook_events WHERE id = $1 AND processed_at IS NULL', [id]);
  const ev = rows[0];
  if (!ev) return;
  try {
    const client = await getClient();
    if (!client) throw new Error('Tienda Nube no está conectada');
    if (ev.event.startsWith('order/')) await syncOrderById(client, ev.resource_id);
    else if (ev.event === 'product/deleted') await query('UPDATE products SET deleted = true WHERE id = $1', [ev.resource_id]);
    else if (ev.event.startsWith('product/')) await syncProductById(client, ev.resource_id);
    await query('UPDATE webhook_events SET processed_at = now(), error = NULL WHERE id = $1', [id]);
  } catch (e: any) {
    await query('UPDATE webhook_events SET error = $2 WHERE id = $1', [id, String(e?.message ?? e).slice(0, 500)]);
  }
}

export async function retryPendingWebhooks() {
  const { rows } = await query(
    `SELECT id FROM webhook_events WHERE processed_at IS NULL AND received_at > now() - interval '2 days' ORDER BY id LIMIT 100`,
  );
  for (const r of rows) await processWebhookEvent(r.id);
}

export const WEBHOOK_EVENTS = [
  'order/created', 'order/updated', 'order/paid', 'order/cancelled', 'order/edited', 'order/voided',
  'product/created', 'product/updated', 'product/deleted',
];

/** Registra los webhooks en la tienda (idempotente). */
export async function registerWebhooks(client: TnClient, baseUrl = config.appUrl) {
  const url = `${baseUrl.replace(/\/$/, '')}/webhooks/tiendanube`;
  const { data: existing } = await client.get<any[]>('/webhooks');
  const have = new Set((existing ?? []).filter((w) => w.url === url).map((w) => w.event));
  const created: string[] = [];
  for (const event of WEBHOOK_EVENTS) {
    if (have.has(event)) continue;
    await client.post('/webhooks', { event, url });
    created.push(event);
  }
  return { url, created, existing: [...have] };
}

export function startScheduler() {
  const every = Math.max(config.syncIntervalMinutes, 5) * 60 * 1000;
  const tick = () => {
    runSync('incremental').catch(() => {});
    retryPendingWebhooks().catch(() => {});
  };
  setTimeout(tick, 15_000);
  return setInterval(tick, every);
}
