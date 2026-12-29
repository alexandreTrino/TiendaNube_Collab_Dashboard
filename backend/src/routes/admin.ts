import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { audit, hashPassword, passwordProblems } from '../auth/session.js';
import { getClient } from '../tiendanube/client.js';
import { contactPermissionsChanged, getState, reattributeBrands, registerWebhooks, runSync } from '../tiendanube/sync.js';
import { feesSchema, getFees, saveFees } from '../services/costs.js';
import { CONFIRMED } from '../services/metrics.js';
import { config } from '../config.js';

export const adminRouter = Router();

const slugify = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const brandSchema = z.object({
  name: z.string().trim().min(2).max(120),
  tnBrandName: z.string().trim().min(1).max(120),
  logoUrl: z.string().url().max(500).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  contactName: z.string().max(120).nullable().optional(),
  contactEmail: z.string().email().max(200).nullable().optional(),
  commissionRate: z.number().min(0).max(1).nullable().optional(),
  showPayout: z.boolean().optional(),
  monthlyGoal: z.number().min(0).nullable().optional(),
  lowStockThreshold: z.number().int().min(0).max(10000).optional(),
  active: z.boolean().optional(),
  reportEmails: z.array(z.string().trim().toLowerCase().email().max(200)).max(30)
    .transform((list) => [...new Set(list)]).optional(),
  reportToUsers: z.boolean().optional(),
  // Acceso a clientes, apagado mientras un admin no lo active: nivel 1 (panel) y nivel 2 (panel y datos personales).
  customersPanel: z.boolean().optional(),
  customersContact: z.boolean().optional(),
  // La marca ve el detalle de gastos (descuentos, envíos y comisiones). Apagado por defecto.
  showCosts: z.boolean().optional(),
});

/** El nivel 2 incluye el 1: dar los datos personales activa el panel, y quitar el panel quita los datos. */
function customerLevels<T extends { customersPanel?: boolean; customersContact?: boolean }>(b: T): T {
  if (b.customersContact && b.customersPanel === false) {
    throw new z.ZodError([{ code: 'custom', path: ['customersContact'], message: 'El acceso completo incluye el panel de clientes', input: b }]);
  }
  if (b.customersContact) return { ...b, customersPanel: true };
  if (b.customersPanel === false) return { ...b, customersContact: false };
  return b;
}

/** Aplica un cambio en el permiso de datos de contacto: borra lo que ya no se puede ver o carga lo que falta. */
async function applyContactPermission() {
  if (await contactPermissionsChanged()) runSync('incremental').catch(() => {});
}

const brandOut = (b: any) => ({
  id: b.id, name: b.name, slug: b.slug, tnBrandName: b.tn_brand_name, logoUrl: b.logo_url, description: b.description,
  contactName: b.contact_name, contactEmail: b.contact_email, commissionRate: b.commission_rate, showPayout: b.show_payout,
  monthlyGoal: b.monthly_goal, lowStockThreshold: b.low_stock_threshold, active: b.active,
  reportEmails: b.report_emails ?? [], reportToUsers: b.report_to_users ?? true,
  customersPanel: b.customers_panel, customersContact: b.customers_contact, showCosts: b.show_costs,
  products: b.products ?? undefined, users: b.users ?? undefined, reportRecipients: b.report_recipients ?? undefined,
});

adminRouter.get('/brands', async (_req, res) => {
  const { rows } = await query(
    `SELECT b.*, (SELECT COUNT(*)::int FROM products p WHERE p.brand_id = b.id AND NOT p.deleted) AS products,
            (SELECT COUNT(*)::int FROM users u WHERE u.brand_id = b.id) AS users,
            (SELECT COUNT(*)::int FROM (
               SELECT lower(u.email) FROM users u WHERE u.brand_id = b.id AND u.active AND b.report_to_users
               UNION SELECT lower(x) FROM unnest(b.report_emails) AS x) AS r) AS report_recipients
       FROM brands b ORDER BY b.name`,
  );
  res.json(rows.map(brandOut));
});

/** Valores del campo "Marca" en Tienda Nube que todavía no tienen una marca creada aquí. */
adminRouter.get('/brands/unassigned', async (_req, res) => {
  const { rows } = await query(
    `SELECT brand_raw AS name, COUNT(*)::int AS products FROM products
      WHERE brand_id IS NULL AND brand_raw IS NOT NULL AND NOT deleted GROUP BY brand_raw ORDER BY products DESC`,
  );
  const noBrand = await query(`SELECT COUNT(*)::int AS n FROM products WHERE brand_raw IS NULL AND NOT deleted`);
  res.json({ brands: rows, productsWithoutBrand: noBrand.rows[0].n });
});

adminRouter.post('/brands', async (req, res) => {
  const b = customerLevels(brandSchema.parse(req.body));
  const { rows } = await query(
    `INSERT INTO brands (name, slug, tn_brand_name, logo_url, description, contact_name, contact_email, commission_rate,
                         show_payout, monthly_goal, low_stock_threshold, active, report_emails, report_to_users,
                         customers_panel, customers_contact, show_costs)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
    [b.name, slugify(b.name), b.tnBrandName, b.logoUrl ?? null, b.description ?? null, b.contactName ?? null,
      b.contactEmail ?? null, b.commissionRate ?? null, b.showPayout ?? false, b.monthlyGoal ?? null,
      b.lowStockThreshold ?? 5, b.active ?? true, b.reportEmails ?? [], b.reportToUsers ?? true,
      b.customersPanel ?? false, b.customersContact ?? false, b.showCosts ?? false],
  );
  await reattributeBrands();
  if (b.customersContact) await applyContactPermission();
  await audit(req.user!.id, 'brand_created', { id: rows[0].id }, req.ip);
  res.status(201).json(brandOut(rows[0]));
});

adminRouter.patch('/brands/:id', async (req, res) => {
  const b = customerLevels(brandSchema.partial().parse(req.body));
  const map: Record<string, string> = {
    name: 'name', tnBrandName: 'tn_brand_name', logoUrl: 'logo_url', description: 'description', contactName: 'contact_name',
    contactEmail: 'contact_email', commissionRate: 'commission_rate', showPayout: 'show_payout', monthlyGoal: 'monthly_goal',
    lowStockThreshold: 'low_stock_threshold', active: 'active', reportEmails: 'report_emails', reportToUsers: 'report_to_users',
    customersPanel: 'customers_panel', customersContact: 'customers_contact',
    showCosts: 'show_costs',
  };
  const sets: string[] = [];
  const params: unknown[] = [Number(req.params.id)];
  for (const [k, col] of Object.entries(map)) {
    if (k in b) {
      params.push((b as any)[k]);
      sets.push(`${col} = $${params.length}`);
    }
  }
  if (!sets.length) return res.status(400).json({ error: 'Nada que actualizar' });
  const { rows } = await query(`UPDATE brands SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`, params);
  if (!rows[0]) return res.status(404).json({ error: 'Marca no encontrada' });
  if ('tnBrandName' in b) await reattributeBrands();
  if ('customersContact' in b) await applyContactPermission();
  await audit(req.user!.id, 'brand_updated', {
    id: rows[0].id, fields: Object.keys(b), customersPanel: b.customersPanel, customersContact: b.customersContact,
  }, req.ip);
  res.json(brandOut(rows[0]));
});

// ---------- Gastos: tarifas de la plataforma y de los medios de pago ----------

adminRouter.get('/fees', async (_req, res) => {
  res.json(await getFees());
});

adminRouter.put('/fees', async (req, res) => {
  const body = feesSchema.parse(req.body);
  await saveFees(body);
  await audit(req.user!.id, 'fees_updated', body, req.ip);
  res.json(await getFees());
});

// ---------- Usuarios ----------

const userOut = (u: any) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, brandId: u.brand_id, brandName: u.brand_name ?? null,
  active: u.active, mustChangePassword: u.must_change_password, lastLoginAt: u.last_login_at, createdAt: u.created_at,
});

const tempPassword = () => randomBytes(9).toString('base64url') + '7a';

adminRouter.get('/users', async (_req, res) => {
  const { rows } = await query(
    `SELECT u.*, b.name AS brand_name FROM users u LEFT JOIN brands b ON b.id = u.brand_id ORDER BY u.role, b.name, u.name`,
  );
  res.json(rows.map(userOut));
});

adminRouter.post('/users', async (req, res) => {
  const body = z.object({
    email: z.string().email().max(200),
    name: z.string().trim().min(2).max(120),
    role: z.enum(['admin', 'brand']),
    brandId: z.number().int().nullable().optional(),
    password: z.string().max(200).optional(),
  }).parse(req.body);
  if (body.role === 'brand' && !body.brandId) return res.status(400).json({ error: 'Elige la marca del usuario' });
  const password = body.password || tempPassword();
  const problem = passwordProblems(password);
  if (problem) return res.status(400).json({ error: problem });
  try {
    const { rows } = await query(
      `INSERT INTO users (email, name, password_hash, role, brand_id, must_change_password)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [body.email.toLowerCase(), body.name, await hashPassword(password), body.role,
        body.role === 'brand' ? body.brandId : null, !body.password],
    );
    await audit(req.user!.id, 'user_created', { id: rows[0].id }, req.ip);
    // La contraseña temporal se muestra UNA sola vez al admin para que la comparta por un canal seguro.
    res.status(201).json({ user: userOut(rows[0]), temporaryPassword: body.password ? undefined : password });
  } catch (e: any) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe un usuario con ese email' });
    throw e;
  }
});

adminRouter.patch('/users/:id', async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(120).optional(),
    active: z.boolean().optional(),
    brandId: z.number().int().optional(),
  }).parse(req.body);
  const id = Number(req.params.id);
  if (id === req.user!.id && body.active === false) return res.status(400).json({ error: 'No puedes desactivarte a ti mismo' });
  const { rows } = await query(
    `UPDATE users SET name = COALESCE($2, name), active = COALESCE($3, active),
            brand_id = CASE WHEN role = 'brand' THEN COALESCE($4, brand_id) ELSE brand_id END, updated_at = now()
      WHERE id = $1 RETURNING *`,
    [id, body.name ?? null, body.active ?? null, body.brandId ?? null],
  );
  if (!rows[0]) return res.status(404).json({ error: 'Usuario no encontrado' });
  await audit(req.user!.id, 'user_updated', { id, fields: Object.keys(body) }, req.ip);
  res.json(userOut(rows[0]));
});

adminRouter.post('/users/:id/reset-password', async (req, res) => {
  const password = tempPassword();
  const { rowCount } = await query(
    'UPDATE users SET password_hash = $2, must_change_password = true, updated_at = now() WHERE id = $1',
    [Number(req.params.id), await hashPassword(password)],
  );
  if (!rowCount) return res.status(404).json({ error: 'Usuario no encontrado' });
  await audit(req.user!.id, 'password_reset', { id: Number(req.params.id) }, req.ip);
  res.json({ temporaryPassword: password });
});

// ---------- Sincronización ----------

adminRouter.get('/sync/status', async (_req, res) => {
  const client = await getClient();
  const [lastRun, orders, products, counts, webhooks, customers, reload] = await Promise.all([
    getState('last_run'), getState('orders'), getState('products'),
    query(`SELECT (SELECT COUNT(*)::int FROM orders) AS orders, (SELECT COUNT(*)::int FROM products WHERE NOT deleted) AS products,
                  (SELECT MAX(created_at) FROM orders) AS last_order`),
    query(`SELECT COUNT(*) FILTER (WHERE processed_at IS NULL)::int AS pending,
                  COUNT(*) FILTER (WHERE received_at > now() - interval '24 hours')::int AS last24h,
                  MAX(received_at) AS last_received FROM webhook_events`),
    query(`SELECT COUNT(*)::int AS paid, COUNT(o.customer_key)::int AS identified,
                  COUNT(DISTINCT o.customer_key)::int AS customers, (SELECT COUNT(*)::int FROM customers) AS contacts
             FROM orders o WHERE ${CONFIRMED}`),
    getState('contacts_reload'),
  ]);
  res.json({
    connected: Boolean(client),
    lastRun, orders, products,
    counts: counts.rows[0],
    webhooks: webhooks.rows[0],
    customers: { ...customers.rows[0], loading: Boolean(reload) },
    // Con el token de una aplicación a medida no hay webhooks: su firma requiere TN_CLIENT_SECRET.
    webhooksEnabled: Boolean(config.tn.clientSecret),
    syncIntervalMinutes: Math.max(config.syncIntervalMinutes, 5),
  });
});

adminRouter.post('/sync/run', async (req, res) => {
  const mode = z.object({ mode: z.enum(['incremental', 'full']).default('incremental') }).parse(req.body ?? {}).mode;
  await audit(req.user!.id, 'sync_run', { mode }, req.ip);
  // Se ejecuta en segundo plano: la carga completa puede tardar varios minutos.
  runSync(mode).catch(() => {});
  res.status(202).json({ started: true, mode });
});

adminRouter.post('/sync/webhooks', async (req, res) => {
  const client = await getClient();
  if (!client) return res.status(400).json({ error: 'Primero conecta Tienda Nube' });
  if (!config.tn.clientSecret) {
    return res.status(400).json({ error: 'Los webhooks requieren la app de socios (TN_CLIENT_SECRET). Con el token de aplicación a medida los cambios se revisan cada pocos minutos.' });
  }
  res.json(await registerWebhooks(client));
});
