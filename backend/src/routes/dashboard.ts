import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { audit, resolveBrand } from '../auth/session.js';
import * as costs from '../services/costs.js';
import * as customers from '../services/customers.js';
import * as m from '../services/metrics.js';
import { todayLocal } from '../services/dates.js';

export const dashboardRouter = Router();
dashboardRouter.use(resolveBrand);

dashboardRouter.get('/brand', async (req, res) => {
  const b = await m.getBrand(req.brandId!);
  if (!b) return res.status(404).json({ error: 'Marca no encontrada' });
  const counts = await query(
    `SELECT COUNT(*)::int AS products, COUNT(*) FILTER (WHERE published AND NOT deleted)::int AS published,
            MIN(tn_created_at) AS since
       FROM products WHERE brand_id = $1 AND NOT deleted`,
    [b.id],
  );
  const firstSale = await query(
    `SELECT MIN(o.created_at) AS first FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.brand_id = $1`,
    [b.id],
  );
  const isAdmin = req.user!.role === 'admin';
  res.json({
    id: b.id,
    name: b.name,
    slug: b.slug,
    logoUrl: b.logo_url,
    description: b.description,
    contactName: b.contact_name,
    contactEmail: b.contact_email,
    monthlyGoal: b.monthly_goal,
    lowStockThreshold: b.low_stock_threshold,
    // Las condiciones comerciales solo se muestran si Paradise lo habilita para la marca.
    commissionRate: b.show_payout || isAdmin ? b.commission_rate : null,
    showPayout: b.show_payout,
    customersPanel: b.customers_panel,
    customersContact: b.customers_contact,
    showCosts: b.show_costs,
    products: counts.rows[0].products,
    publishedProducts: counts.rows[0].published,
    partnerSince: counts.rows[0].since,
    firstSale: firstSale.rows[0].first,
    today: todayLocal(),
  });
});

dashboardRouter.get('/summary', async (req, res) => {
  res.json(await m.summary(req.brandId!, m.parseFilters(req.query)));
});

dashboardRouter.get('/timeseries', async (req, res) => {
  const g = z.enum(['day', 'week', 'month']).optional().parse(req.query.granularity || undefined);
  res.json(await m.timeseriesWithPrevious(req.brandId!, m.parseFilters(req.query), g));
});

dashboardRouter.get('/products', async (req, res) => {
  res.json(await m.products(req.brandId!, m.parseFilters(req.query)));
});

dashboardRouter.get('/products/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Producto inválido' });
  const detail = await m.productDetail(req.brandId!, id, m.parseFilters(req.query));
  if (!detail) return res.status(404).json({ error: 'Producto no encontrado' });
  res.json(detail);
});

dashboardRouter.get('/geo', async (req, res) => {
  res.json(await m.geo(req.brandId!, m.parseFilters(req.query)));
});

dashboardRouter.get('/heatmap', async (req, res) => {
  res.json(await m.heatmap(req.brandId!, m.parseFilters(req.query)));
});

dashboardRouter.get('/sales', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize) || 25));
  res.json(await m.sales(req.brandId!, m.parseFilters(req.query), page, pageSize));
});

dashboardRouter.get('/sales.csv', async (req, res) => {
  const f = m.parseFilters(req.query);
  if ((await customers.customerAccess(req.brandId!)).contact) {
    await audit(req.user!.id, 'sales_contacts_exported', { brandId: req.brandId, from: f.from, to: f.to }, req.ip);
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ventas_${f.from}_${f.to}.csv"`);
  res.send(await m.salesCsv(req.brandId!, f));
});

// ---------- Gastos ----------

/** Un admin siempre ve los gastos; la marca, solo si Paradise lo activó para ella. */
dashboardRouter.get('/costs', async (req, res) => {
  if (req.user!.role !== 'admin' && !(await m.getBrand(req.brandId!))?.show_costs) {
    return res.status(403).json({ error: 'El detalle de gastos no está activado para tu marca. Pídelo a tu contacto en Paradise.' });
  }
  const g = z.enum(['day', 'week', 'month']).optional().parse(req.query.granularity || undefined);
  res.json(await costs.overview(req.brandId!, m.parseFilters(req.query), g));
});

// ---------- Clientes ----------

/**
 * El panel de clientes es opcional por marca. Un admin siempre puede verlo (para revisarlo antes de activarlo),
 * pero los datos de contacto dependen solo del permiso de la marca: sin él, ni siquiera están guardados.
 */
async function requireCustomersPanel(req: Request, res: Response, next: NextFunction) {
  if (req.user!.role !== 'admin' && !(await customers.customerAccess(req.brandId!)).panel) {
    return res.status(403).json({ error: 'El panel de clientes no está activado para tu marca. Pídelo a tu contacto en Paradise.' });
  }
  next();
}
dashboardRouter.use(['/customers', '/customers.csv'], requireCustomersPanel);

dashboardRouter.get('/customers/overview', async (req, res) => {
  const g = z.enum(['day', 'week', 'month']).optional().parse(req.query.granularity || undefined);
  res.json(await customers.overview(req.brandId!, m.parseFilters(req.query), g));
});

dashboardRouter.get('/customers', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize) || 25));
  res.json(await customers.list(req.brandId!, m.parseFilters(req.query), req.query, page, pageSize));
});

dashboardRouter.get('/customers.csv', async (req, res) => {
  const f = m.parseFilters(req.query);
  const out = await customers.csv(req.brandId!, f, req.query);
  await audit(req.user!.id, 'customers_exported', { brandId: req.brandId, rows: out.rows, contact: out.contact }, req.ip);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="clientes_${f.from}_${f.to}.csv"`);
  res.send(out.text);
});

dashboardRouter.get('/customers/:code', async (req, res) => {
  const d = await customers.detail(req.brandId!, String(req.params.code));
  if (!d) return res.status(404).json({ error: 'Cliente no encontrado' });
  res.json(d);
});

dashboardRouter.get('/stock', async (req, res) => {
  res.json(await m.stock(req.brandId!));
});

dashboardRouter.get('/insights', async (req, res) => {
  res.json(await m.insights(req.brandId!, m.parseFilters(req.query)));
});

dashboardRouter.get('/provinces', async (req, res) => {
  const { rows } = await query(
    `SELECT DISTINCT COALESCE(o.shipping_province, 'Sin dato') AS province
       FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.brand_id = $1 ORDER BY 1`,
    [req.brandId],
  );
  res.json(rows.map((r) => r.province));
});
