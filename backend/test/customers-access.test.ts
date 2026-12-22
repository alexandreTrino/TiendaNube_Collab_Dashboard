/**
 * Permisos del panel de clientes contra Postgres (requiere DATABASE_URL con el seed de demo cargado).
 * Crea su propia marca para no interferir con otras pruebas.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

const enabled = Boolean(process.env.DATABASE_URL);
const d = enabled ? describe : describe.skip;
const BRAND = 'Marca de prueba permisos';
const PRODUCT = 990000001;
const PII = ['Berta Permisos', 'berta.permisos@example.com', '0000 9876'];

const rawOrder = (id: number, over: object = {}) => ({
  id, number: id - 990000000, status: 'open', payment_status: 'paid', currency: 'MXN', created_at: '2026-12-10T18:00:00+0000',
  subtotal: '100.00', shipping_cost_customer: '0', total: '100.00', contact_name: PII[0], contact_email: PII[1], contact_phone: '+52 00 0000 9876',
  shipping_address: { province: 'Jalisco', city: 'Guadalajara', address: 'Calle Secreta 1' },
  products: [{ id: id + 100, product_id: PRODUCT, variant_id: 1, name: 'Crema de prueba', price: '100.00', quantity: '1' }], ...over,
});

d('permisos sobre clientes', async () => {
  const { createApp } = await import('../src/app.js');
  const { pool } = await import('../src/db/pool.js');
  const { hashPassword } = await import('../src/auth/session.js');
  const { contactPermissionsChanged, saveRawOrder } = await import('../src/tiendanube/sync.js');
  const app = createApp();
  let brandId = 0;
  let admin: ReturnType<typeof request.agent>;
  let brand: ReturnType<typeof request.agent>;
  const range = 'from=2026-12-01&to=2026-12-31';
  const stored = async () => (await pool.query('SELECT * FROM customers WHERE email = $1', [PII[1]])).rows.length;
  const cleanup = async () => {
    await pool.query('DELETE FROM orders WHERE id BETWEEN 990000000 AND 990000099');
    await pool.query('DELETE FROM products WHERE id = $1', [PRODUCT]);
    await pool.query('DELETE FROM brands WHERE name = $1', [BRAND]);
    await pool.query('DELETE FROM customers WHERE email = $1', [PII[1]]);
    await pool.query(`DELETE FROM sync_state WHERE key = 'contacts_reload'`);
  };
  const allow = async (perm: object) => { await admin.patch(`/api/admin/brands/${brandId}`).send(perm).expect(200); };

  beforeAll(async () => {
    await cleanup();
    const login = async (email: string) => {
      const agent = request.agent(app);
      await agent.post('/api/auth/login').send({ email, password: 'demo12345a' }).expect(200);
      return agent;
    };
    admin = await login('admin@demo.local');
    const created = await admin.post('/api/admin/brands').send({ name: BRAND, tnBrandName: BRAND }).expect(201);
    expect(created.body).toMatchObject({ customersPanel: false, customersContact: false }); // apagados por defecto
    brandId = created.body.id;
    await pool.query('INSERT INTO products (id, name, brand_raw, brand_id) VALUES ($1, $2, $3, $4)', [PRODUCT, 'Crema de prueba', BRAND, brandId]);
    await pool.query(`INSERT INTO users (email, name, password_hash, role, brand_id) VALUES ('permisos@marca.demo', 'CEO', $1, 'brand', $2)`, [await hashPassword('demo12345a'), brandId]);
    brand = await login('permisos@marca.demo');
    await saveRawOrder(rawOrder(990000001));
  });
  afterAll(async () => { await cleanup(); await pool.end(); });

  it('por defecto la marca no ve clientes y no se guarda ningún dato personal', async () => {
    for (const path of ['customers', 'customers/overview', 'customers.csv', 'customers/ABC']) await brand.get(`/api/dashboard/${path}?${range}`).expect(403);
    const sales = await brand.get(`/api/dashboard/sales?${range}`).expect(200);
    expect(sales.body.rows).toHaveLength(1);
    expect(sales.body.rows[0].customer).toBeNull();
    expect(await stored()).toBe(0);
  });

  it('nivel 1: ve métricas y lista, sin identificar a nadie', async () => {
    await allow({ customersPanel: true });
    const o = await brand.get(`/api/dashboard/customers/overview?${range}`).expect(200);
    expect(o.body.current).toMatchObject({ customers: 1, newCustomers: 1, newToStore: 1 });
    const list = await brand.get(`/api/dashboard/customers?${range}`).expect(200);
    expect(list.body).toMatchObject({ total: 1, contact: false });
    expect(list.body.rows[0].contact).toBeNull();
    const code = list.body.rows[0].code;
    const detail = await brand.get(`/api/dashboard/customers/${code}`).expect(200);
    const csv = await brand.get(`/api/dashboard/customers.csv?${range}`).expect(200);
    for (const pii of PII) for (const body of [JSON.stringify([o.body, list.body, detail.body]), csv.text]) expect(body).not.toContain(pii);
    expect(csv.text).not.toContain('correo');
    // El código no es el seudónimo interno ni sirve para cruzar marcas.
    const { rows } = await pool.query('SELECT customer_key FROM orders WHERE id = 990000001');
    expect(rows[0].customer_key.toUpperCase()).not.toContain(code);
    const sales = await brand.get(`/api/dashboard/sales?${range}`).expect(200);
    const salesCsv = await brand.get(`/api/dashboard/sales.csv?${range}`).expect(200);
    for (const pii of PII) expect(JSON.stringify(sales.body) + salesCsv.text).not.toContain(pii);
    expect(await stored()).toBe(0);
  });

  it('nivel 2: se pide releer el histórico y entonces ve los datos de sus compradores', async () => {
    await allow({ customersPanel: false });
    await allow({ customersContact: true }); // incluye el nivel 1
    expect((await brand.get('/api/auth/me').expect(200)).body.brand).toMatchObject({ customersPanel: true, customersContact: true });
    await admin.patch(`/api/admin/brands/${brandId}`).send({ customersPanel: false, customersContact: true }).expect(400);
    const pending = await pool.query(`SELECT 1 FROM sync_state WHERE key = 'contacts_reload'`);
    expect(pending.rows).toHaveLength(1);
    await saveRawOrder(rawOrder(990000001));
    const list = await brand.get(`/api/dashboard/customers?${range}`).expect(200);
    expect(list.body.rows[0].contact).toMatchObject({ name: PII[0], email: PII[1] });
    const sales = await brand.get(`/api/dashboard/sales?${range}`).expect(200);
    expect(sales.body.rows[0].customer).toMatchObject({ name: PII[0], email: PII[1] });
    expect((await brand.get(`/api/dashboard/sales.csv?${range}`).expect(200)).text).toContain(PII[1]);
    const dump = JSON.stringify((await pool.query('SELECT * FROM customers WHERE email = $1', [PII[1]])).rows);
    expect(dump).not.toContain('Calle Secreta');
  });

  it('otra marca con permiso no ve a los clientes de esta', async () => {
    const other = request.agent(app);
    await other.post('/api/auth/login').send({ email: 'ceo@weflow.demo', password: 'demo12345a' }).expect(200);
    const list = await other.get(`/api/dashboard/customers?${range}&scope=all&q=berta&brandId=${brandId}`).expect(200);
    expect(list.body.total).toBe(0);
  });

  it('no guarda ni muestra el contacto si el pedido no está pagado', async () => {
    await saveRawOrder(rawOrder(990000001, { payment_status: 'pending' }));
    await contactPermissionsChanged();
    expect(await stored()).toBe(0);
    const sales = await brand.get(`/api/dashboard/sales?${range}&status=pending`).expect(200);
    expect(sales.body.rows[0].customer).toBeNull();
    await saveRawOrder(rawOrder(990000001));
    expect(await stored()).toBe(1);
  });

  it('la marca no puede cambiar su propio nivel', async () => {
    await brand.patch(`/api/admin/brands/${brandId}`).send({ customersContact: true }).expect(403);
  });

  it('al bajar al nivel 1 se borran los datos guardados y el panel sigue', async () => {
    await allow({ customersContact: false });
    expect(await stored()).toBe(0);
    const list = await brand.get(`/api/dashboard/customers?${range}`).expect(200);
    expect(list.body.rows[0].contact).toBeNull();
  });

  it('al quitar el panel también se quita el acceso completo', async () => {
    await allow({ customersContact: true });
    await saveRawOrder(rawOrder(990000001));
    expect(await stored()).toBe(1);
    await allow({ customersPanel: false });
    expect(await stored()).toBe(0);
    await brand.get(`/api/dashboard/customers?${range}`).expect(403);
    const sales = await brand.get(`/api/dashboard/sales?${range}`).expect(200);
    expect(sales.body.rows[0].customer).toBeNull();
  });
});
