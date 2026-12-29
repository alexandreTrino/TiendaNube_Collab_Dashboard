/**
 * Gastos y tarifas contra Postgres (requiere DATABASE_URL con el seed de demo cargado).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

const enabled = Boolean(process.env.DATABASE_URL);
const d = enabled ? describe : describe.skip;
const A = { brand: 'Marca gastos A', product: 991000001 };
const B = { brand: 'Marca gastos B', product: 991000002 };
const PROVIDER = 'Pasarela de prueba';

const line = (id: number, product: number, price: string) => ({ id, product_id: product, variant_id: 1, name: 'Crema', price, quantity: '1' });
const rawOrder = (id: number, over: object = {}) => ({
  id, number: id - 991000000, status: 'open', payment_status: 'paid', currency: 'MXN', created_at: '2026-12-10T18:00:00+0000', storefront: 'store',
  subtotal: '400.00', shipping_cost_customer: '0.00', shipping_cost_owner: '120.00', total: '360.00', gateway: 'x1', gateway_name: PROVIDER,
  payment_details: { method: 'credit_card', installments: 1 },
  // 300 de la marca A y 100 de la B, con 10% de descuento.
  products: [line(id + 100, A.product, '300.00'), line(id + 200, B.product, '100.00')], ...over,
});

d('gastos del período', async () => {
  const { createApp } = await import('../src/app.js');
  const { pool } = await import('../src/db/pool.js');
  const { hashPassword } = await import('../src/auth/session.js');
  const { saveRawOrder } = await import('../src/tiendanube/sync.js');
  const app = createApp();
  const range = 'from=2026-12-01&to=2026-12-31';
  let admin: ReturnType<typeof request.agent>;
  let brand: ReturnType<typeof request.agent>;
  const ids: Record<string, number> = {};
  let fees: any;

  const cleanup = async () => {
    await pool.query('DELETE FROM orders WHERE id BETWEEN 991000000 AND 991000099');
    await pool.query('DELETE FROM products WHERE id = ANY($1::bigint[])', [[A.product, B.product]]);
    await pool.query('DELETE FROM brands WHERE name = ANY($1)', [[A.brand, B.brand]]);
    await pool.query('DELETE FROM fee_rates WHERE provider = $1', [PROVIDER]);
  };
  const login = async (email: string) => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email, password: 'demo12345a' }).expect(200);
    return agent;
  };

  beforeAll(async () => {
    await cleanup();
    admin = await login('admin@demo.local');
    for (const x of [A, B]) {
      const created = await admin.post('/api/admin/brands').send({ name: x.brand, tnBrandName: x.brand }).expect(201);
      expect(created.body.showCosts).toBe(false); // apagado por defecto
      ids[x.brand] = created.body.id;
      await pool.query('INSERT INTO products (id, name, brand_raw, brand_id) VALUES ($1, $2, $3, $4)', [x.product, 'Crema', x.brand, created.body.id]);
    }
    await pool.query(`INSERT INTO users (email, name, password_hash, role, brand_id) VALUES ('gastos@marca.demo', 'CEO', $1, 'brand', $2)`, [await hashPassword('demo12345a'), ids[A.brand]]);
    brand = await login('gastos@marca.demo');
    await saveRawOrder(rawOrder(991000001));
    await saveRawOrder(rawOrder(991000002, { payment_status: 'pending' }));
    await saveRawOrder(rawOrder(991000003, { status: 'cancelled' }));
    fees = (await admin.get('/api/admin/fees').expect(200)).body;
  });
  afterAll(async () => { await cleanup(); await pool.end(); });

  it('sin permiso, la marca no ve los gastos ni las tarifas', async () => {
    await brand.get(`/api/dashboard/costs?${range}`).expect(403);
    await brand.get('/api/admin/fees').expect(403);
    await brand.put('/api/admin/fees').send({}).expect(403);
  });

  it('el admin los ve y sabe qué tarifa falta', async () => {
    const r = await admin.get(`/api/dashboard/costs?${range}&brandId=${ids[A.brand]}`).expect(200);
    // 75% del pedido: 300 de venta, 30 de descuento y 90 de los 120 de envío.
    expect(r.body.current).toMatchObject({ orders: 1, gross: 300, discounts: 30, shipping: 90, platform: 0, payment: 0, total: 120, remaining: 180 });
    expect(r.body.notes.paymentMissing).toEqual({ providers: [PROVIDER], orders: 1 });
    expect(fees.rates.find((x: any) => x.provider === PROVIDER)).toMatchObject({ method: 'credit_card', orders: 1, paymentRate: null, platformRate: null });
  });

  it('con las tarifas registradas calcula las comisiones; las partes de las marcas suman el pedido', async () => {
    const rates = [{ provider: PROVIDER, method: 'credit_card', paymentRate: 0.04, paymentFixed: 4, platformRate: 0.01 }];
    await admin.put('/api/admin/fees').send({ vatRate: 0.16, shippingFallback: null, rates }).expect(200);
    const get = async (b: string) => (await admin.get(`/api/dashboard/costs?${range}&brandId=${ids[b]}`).expect(200)).body.current;
    const [a, b] = [await get(A.brand), await get(B.brand)];
    // Pedido de 360: comisión (360 × 4% + 4) × 1.16 = 21.344; plataforma 3.60.
    expect(a).toMatchObject({ payment: 16.01, platform: 2.7 });
    expect(a.payment + b.payment).toBeCloseTo(21.34, 1);
    expect(a.platform + b.platform).toBeCloseTo(3.6, 2);
    expect(a.shipping + b.shipping).toBeCloseTo(120, 2);
  });

  it('solo cuenta pedidos pagados aunque el filtro pida todos', async () => {
    const all = await admin.get(`/api/dashboard/costs?${range}&brandId=${ids[A.brand]}&status=all`).expect(200);
    expect(all.body.current.orders).toBe(1);
  });

  it('con permiso, la marca ve solo su parte, aunque pida otra', async () => {
    await admin.patch(`/api/admin/brands/${ids[A.brand]}`).send({ showCosts: true }).expect(200);
    expect((await brand.get('/api/auth/me').expect(200)).body.brand.showCosts).toBe(true);
    const own = await brand.get(`/api/dashboard/costs?${range}&brandId=${ids[B.brand]}`).expect(200);
    expect(own.body.current.gross).toBe(300);
    await brand.get('/api/admin/fees').expect(403);
  });

  it('rechaza tarifas fuera de rango', async () => {
    await admin.put('/api/admin/fees').send({ vatRate: 0.16, shippingFallback: null, rates: [{ provider: PROVIDER, method: '', paymentRate: 3.4, paymentFixed: 0, platformRate: 0 }] }).expect(400);
  });
});
