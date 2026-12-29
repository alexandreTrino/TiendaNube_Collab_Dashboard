/**
 * Carga datos de DEMOSTRACIÓN en una base local para probar el dashboard sin conectar Tienda Nube.
 * Uso: npm run seed-demo -w backend   (NO ejecutar en producción)
 */
import { config } from '../config.js';
import { migrate } from '../db/migrate.js';
import { pool, tx } from '../db/pool.js';
import { hashPassword } from '../auth/session.js';
import { customerKey, keyFingerprint } from '../tiendanube/customer.js';
import { ORDER_DATA_VERSION, reattributeBrands, setState, upsertOrder, upsertProduct } from '../tiendanube/sync.js';
import { saveFees } from '../services/costs.js';
import { DEMO_FEES, generateDemoData } from './demo-data.js';

async function main() {
  if (config.isProd && process.env.ALLOW_DEMO_SEED !== 'true') throw new Error('Seed de demo bloqueado en producción');
  await migrate();
  const data = generateDemoData();
  await pool.query(`INSERT INTO brands (name, slug, tn_brand_name, contact_name, contact_email, commission_rate, show_payout, monthly_goal, low_stock_threshold,
                                        customers_panel, customers_contact)
    VALUES ('We Flow', 'we-flow', 'We Flow', 'Equipo We Flow', 'hola@weflow.example', 0.35, true, 150000, 5, true, true),
           ('Paradise', 'paradise', 'Paradise', 'Paradise MX', 'hola@paradisemx.example', NULL, false, 80000, 10, true, false)
    ON CONFLICT DO NOTHING`);
  for (const p of data.products) {
    await tx((db) => upsertProduct(db, {
      id: p.id, name: p.name, brand_raw: p.brand, handle: null, image_url: p.imageUrl, published: p.published,
      tn_created_at: p.createdAt, tn_updated_at: p.createdAt,
    }, p.variants.map((v) => ({ id: v.id, product_id: p.id, label: v.label, sku: v.sku, price: v.price, promotional_price: null, stock: v.stock }))));
  }
  const buyers = new Map(data.customers.map((c) => [c.id, c]));
  for (const o of data.orders) {
    const c = buyers.get(o.customerId)!;
    const contact = { name: c.name, email: c.email, phone: c.phone, acceptsMarketing: c.acceptsMarketing };
    await tx((db) => upsertOrder(db, {
      id: o.id, number: o.number, status: o.status, payment_status: o.paymentStatus, currency: 'MXN', created_at: o.createdAt,
      paid_at: o.paymentStatus === 'paid' ? o.createdAt : null, cancelled_at: o.status === 'cancelled' ? o.createdAt : null,
      subtotal: o.subtotal, discount_total: o.discount, shipping_customer: o.shipping, total: o.total, shipping_province: o.province,
      shipping_city: o.city, storefront: 'store', coupon_codes: o.coupons, tn_updated_at: o.createdAt,
      shipping_owner: o.shippingOwner, pickup: false, payment_provider: o.provider, payment_method: o.method, installments: o.installments,
    }, o.items.map((i) => ({ id: i.id, order_id: o.id, product_id: i.productId, variant_id: i.variantId, name: i.name,
      variant_label: i.variantLabel, sku: i.sku, unit_price: i.unitPrice, quantity: i.quantity, gross: i.gross, discount: i.discount, net: i.net })), { key: customerKey({ contact_email: c.email })!, contact }));
  }
  await reattributeBrands();
  await setState('orders', { lastSyncAt: new Date().toISOString(), backfillDone: true, customerKeys: keyFingerprint(), dataVersion: ORDER_DATA_VERSION });
  await saveFees(DEMO_FEES);
  const pass = await hashPassword('demo12345a');
  await pool.query(`INSERT INTO users (email, name, password_hash, role) VALUES ('admin@demo.local', 'Admin Paradise', $1, 'admin') ON CONFLICT DO NOTHING`, [pass]);
  await pool.query(`INSERT INTO users (email, name, password_hash, role, brand_id)
    VALUES ('ceo@weflow.demo', 'CEO We Flow', $1, 'brand', (SELECT id FROM brands WHERE slug = 'we-flow')) ON CONFLICT DO NOTHING`, [pass]);
  await pool.query(`INSERT INTO sync_state (key, value) VALUES ('last_run', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [JSON.stringify({ at: new Date().toISOString(), mode: 'demo', error: null })]);
  console.log(`Demo cargada: ${data.products.length} productos, ${data.orders.length} pedidos, ${data.customers.length} clientes inventados.`);
  console.log('Usuarios: admin@demo.local / ceo@weflow.demo  (contraseña: demo12345a)');
  await pool.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
