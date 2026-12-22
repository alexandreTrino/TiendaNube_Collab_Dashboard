import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { config } from './config.js';
import { loadUser, requireAdmin, requireAuth, requireJson } from './auth/session.js';
import { authRouter } from './routes/auth.js';
import { dashboardRouter } from './routes/dashboard.js';
import { adminRouter } from './routes/admin.js';
import { webhooksRouter } from './routes/webhooks.js';
import { tnOAuthRouter } from './routes/tiendanube-oauth.js';
import { internalRouter } from './routes/internal.js';
import { query } from './db/pool.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'"],
        },
      },
    }),
  );

  // Webhooks antes del parser JSON: necesitan el cuerpo crudo para validar la firma.
  app.use('/webhooks', webhooksRouter);

  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(loadUser);

  app.get('/api/health', async (_req, res) => {
    await query('SELECT 1');
    res.json({ ok: true });
  });
  app.use('/api', requireJson);
  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', requireAuth, dashboardRouter);
  app.use('/api/admin', requireAuth, requireAdmin, adminRouter);
  app.use('/api/tiendanube', tnOAuthRouter);
  app.use('/api/internal', internalRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'No encontrado' }));

  // Frontend compilado (React) servido por el mismo servidor.
  const here = dirname(fileURLToPath(import.meta.url));
  const web = [join(here, '../../frontend/dist'), join(here, '../public')].find((p) => existsSync(join(p, 'index.html')));
  if (config.serveFrontend && web) {
    app.use(express.static(web, { index: false, maxAge: '7d' }));
    app.get(/^(?!\/api|\/webhooks).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(web, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) return res.status(400).json({ error: 'Parámetros inválidos', details: err.issues });
    console.error(err);
    res.status(500).json({ error: 'Error interno' });
  });
  return app;
}
