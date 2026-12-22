/**
 * Prueba de integración contra Postgres (requiere DATABASE_URL con el seed de demo cargado).
 * Verifica que un usuario de marca nunca vea datos de otra marca.
 */
import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

const enabled = Boolean(process.env.DATABASE_URL);
const d = enabled ? describe : describe.skip;

d('aislamiento por marca', async () => {
  const { createApp } = await import('../src/app.js');
  const { pool } = await import('../src/db/pool.js');
  const app = createApp();
  afterAll(() => pool.end());

  const login = async (email: string) => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email, password: 'demo12345a' }).expect(200);
    return agent;
  };

  it('ignora brandId de la URL para un usuario de marca', async () => {
    const brand = await login('ceo@weflow.demo');
    const own = await brand.get('/api/dashboard/summary?from=2026-01-01&to=2026-12-31').expect(200);
    const forced = await brand.get('/api/dashboard/summary?from=2026-01-01&to=2026-12-31&brandId=2').expect(200);
    expect(forced.body.current.revenue).toBe(own.body.current.revenue);
  });

  it('no deja abrir productos de otra marca ni el panel admin', async () => {
    const brand = await login('ceo@weflow.demo');
    await brand.get('/api/dashboard/products/330219312').expect(404);
    await brand.get('/api/admin/brands').expect(403);
  });

  it('las ventas listadas solo traen productos de la marca y ningún dato del cliente', async () => {
    const brand = await login('ceo@weflow.demo');
    const prods = await brand.get('/api/dashboard/products').expect(200);
    const ids = new Set(prods.body.map((p: any) => p.id));
    const res = await brand.get('/api/dashboard/sales?from=2025-01-01&to=2026-12-31&pageSize=100').expect(200);
    for (const row of res.body.rows) {
      for (const it of row.items) expect(ids.has(it.productId)).toBe(true);
      expect(Object.keys(row)).not.toEqual(expect.arrayContaining(['email', 'customer', 'name', 'phone']));
    }
  });

  it('exige sesión', async () => {
    await request(app).get('/api/dashboard/summary').expect(401);
  });
});
