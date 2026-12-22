import { timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { addDays, todayLocal } from '../services/dates.js';
import * as m from '../services/metrics.js';

/** Endpoints para automatizaciones de n8n (reporte semanal, alertas). Protegidos con X-Internal-Key. */
export const internalRouter = Router();

function requireKey(req: Request, res: Response, next: NextFunction) {
  const key = req.header('x-internal-key') ?? '';
  const ok = config.internalApiKey.length >= 24 &&
    key.length === config.internalApiKey.length &&
    timingSafeEqual(Buffer.from(key), Buffer.from(config.internalApiKey));
  if (!ok) return res.status(401).json({ error: 'clave interna inválida' });
  next();
}
internalRouter.use(requireKey);

/**
 * Quién recibe el reporte de una marca: sus usuarios activos (si la marca lo permite)
 * más los correos extra configurados, sin repetir.
 */
export function reportRecipients(users: { email: string; name: string | null }[], extraEmails: string[], includeUsers: boolean) {
  const out: { email: string; name: string | null }[] = [];
  const seen = new Set<string>();
  const add = (email: string, name: string | null) => {
    const key = email.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ email: key, name });
  };
  if (includeUsers) for (const u of users) add(u.email, u.name);
  for (const e of extraEmails ?? []) add(e, null);
  return out;
}

internalRouter.get('/weekly-report', async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 92);
  const to = addDays(todayLocal(), -1);
  const from = addDays(to, -(days - 1));
  const f: m.Filters = { from, to, status: 'confirmed', products: [] };
  const { rows: brands } = await query(`SELECT id, name, report_emails, report_to_users FROM brands WHERE active ORDER BY name`);
  const out = [];
  for (const b of brands) {
    const [summary, prods, stock, users] = await Promise.all([
      m.summary(b.id, f), m.products(b.id, f), m.stock(b.id),
      query(`SELECT email, name FROM users WHERE brand_id = $1 AND active`, [b.id]),
    ]);
    out.push({
      brand: { id: b.id, name: b.name },
      recipients: reportRecipients(users.rows, b.report_emails, b.report_to_users),
      period: summary.period,
      current: summary.current,
      previous: summary.previous,
      goal: summary.goal,
      topProducts: prods.filter((p) => p.revenue > 0).slice(0, 3).map((p) => ({ name: p.name, units: p.units, revenue: p.revenue })),
      lowStock: stock.rows.filter((r) => r.level === 'low' || r.level === 'out')
        .map((r) => ({ product: r.productName, variant: r.variant, stock: r.stock, daysOfStock: r.daysOfStock })),
      dashboardUrl: config.appUrl,
    });
  }
  res.json({ generatedAt: new Date().toISOString(), from, to, brands: out });
});
