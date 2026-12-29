import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db/pool.js';
import {
  audit, clearSession, hashPassword, issueSession, passwordProblems, requireAuth, verifyPassword,
} from '../auth/session.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' },
});

// Hash ficticio para que el tiempo de respuesta no revele si el email existe.
const DUMMY_HASH = bcrypt.hashSync('usuario-inexistente', 12);

authRouter.post('/login', loginLimiter, async (req, res) => {
  const body = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Email o contraseña inválidos' });
  const { rows } = await query(
    `SELECT u.id, u.password_hash, u.active, u.role, b.active AS brand_active
       FROM users u LEFT JOIN brands b ON b.id = u.brand_id WHERE lower(u.email) = lower($1)`,
    [body.data.email],
  );
  const u = rows[0];
  const ok = await verifyPassword(body.data.password, u?.password_hash ?? DUMMY_HASH);
  if (!u || !ok || !u.active || (u.role === 'brand' && !u.brand_active)) {
    await audit(u?.id ?? null, 'login_failed', { email: body.data.email.toLowerCase() }, req.ip);
    return res.status(401).json({ error: 'Email o contraseña incorrectos' });
  }
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
  await audit(u.id, 'login', null, req.ip);
  issueSession(res, u.id);
  res.json({ ok: true });
});

authRouter.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const u = req.user!;
  let brand = null;
  if (u.brandId) {
    const { rows } = await query('SELECT id, name, slug, logo_url, customers_panel, customers_contact, show_costs FROM brands WHERE id = $1', [u.brandId]);
    const b = rows[0];
    brand = b ? {
      id: b.id, name: b.name, slug: b.slug, logoUrl: b.logo_url, customersPanel: b.customers_panel, customersContact: b.customers_contact,
      showCosts: b.show_costs,
    } : null;
  }
  res.json({ user: u, brand });
});

authRouter.patch('/me', requireAuth, async (req, res) => {
  const body = z.object({ name: z.string().trim().min(2).max(120) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Nombre inválido' });
  await query('UPDATE users SET name = $2, updated_at = now() WHERE id = $1', [req.user!.id, body.data.name]);
  res.json({ ok: true });
});

authRouter.post('/me/password', requireAuth, async (req, res) => {
  const body = z.object({ current: z.string().min(1), next: z.string().min(1).max(200) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Datos inválidos' });
  const problem = passwordProblems(body.data.next);
  if (problem) return res.status(400).json({ error: problem });
  const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user!.id]);
  if (!(await verifyPassword(body.data.current, rows[0].password_hash))) {
    return res.status(400).json({ error: 'La contraseña actual no es correcta' });
  }
  await query('UPDATE users SET password_hash = $2, must_change_password = false, updated_at = now() WHERE id = $1', [
    req.user!.id, await hashPassword(body.data.next),
  ]);
  await audit(req.user!.id, 'password_changed', null, req.ip);
  res.json({ ok: true });
});
