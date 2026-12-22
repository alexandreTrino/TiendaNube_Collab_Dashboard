import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { query } from '../db/pool.js';

export const COOKIE = 'cd_session';

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: 'admin' | 'brand';
  brandId: number | null;
  mustChangePassword: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
      /** Marca sobre la que se consulta: la del usuario, o la elegida por un admin. */
      brandId?: number;
    }
  }
}

export const hashPassword = (plain: string) => bcrypt.hash(plain, 12);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

export function passwordProblems(p: string): string | null {
  if (p.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
  if (!/[a-zA-Z]/.test(p) || !/\d/.test(p)) return 'Usa letras y números.';
  return null;
}

export function issueSession(res: Response, userId: number) {
  const token = jwt.sign({ sub: String(userId) }, config.jwtSecret, { expiresIn: `${config.sessionDays}d` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    maxAge: config.sessionDays * 24 * 3600 * 1000,
    path: '/',
  });
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE, { path: '/' });
}

/** Lee la sesión y vuelve a cargar al usuario en cada petición (desactivar un usuario corta su acceso al instante). */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next();
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string; iat: number };
    const { rows } = await query(
      `SELECT u.id, u.email, u.name, u.role, u.brand_id, u.must_change_password, u.updated_at
         FROM users u LEFT JOIN brands b ON b.id = u.brand_id
        WHERE u.id = $1 AND u.active AND (u.role = 'admin' OR b.active)`,
      [Number(payload.sub)],
    );
    const u = rows[0];
    if (u) {
      req.user = {
        id: u.id, email: u.email, name: u.name, role: u.role, brandId: u.brand_id,
        mustChangePassword: u.must_change_password,
      };
    }
  } catch {
    /* token inválido o vencido: sigue como anónimo */
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: 'No autenticado' });
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Solo para administradores de Paradise' });
  next();
}

/**
 * Fija req.brandId. Un usuario de marca SIEMPRE queda limitado a su propia marca,
 * aunque mande otro brandId en la URL. Un admin puede elegir la marca con ?brandId=.
 */
export async function resolveBrand(req: Request, res: Response, next: NextFunction) {
  const u = req.user!;
  if (u.role === 'brand') {
    req.brandId = u.brandId!;
    return next();
  }
  const asked = Number(req.query.brandId);
  if (Number.isInteger(asked) && asked > 0) {
    req.brandId = asked;
    return next();
  }
  const { rows } = await query('SELECT id FROM brands WHERE active ORDER BY name LIMIT 1');
  if (!rows[0]) return res.status(404).json({ error: 'Aún no hay marcas creadas' });
  req.brandId = rows[0].id;
  next();
}

/** Protección CSRF simple: las peticiones que cambian datos deben ser JSON (un formulario de otro sitio no puede enviarlo). */
export function requireJson(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.is('application/json')) return res.status(415).json({ error: 'Se esperaba JSON' });
  next();
}

export async function audit(userId: number | null, action: string, meta: unknown, ip?: string) {
  await query('INSERT INTO audit_log (user_id, action, meta, ip) VALUES ($1, $2, $3, $4)', [
    userId, action, meta ? JSON.stringify(meta) : null, ip ?? null,
  ]).catch(() => {});
}
