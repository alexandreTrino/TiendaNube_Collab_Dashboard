import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { audit, requireAdmin, requireAuth } from '../auth/session.js';
import { TnClient } from '../tiendanube/client.js';
import { registerWebhooks, runSync } from '../tiendanube/sync.js';

/**
 * Conexión con la tienda: un admin pulsa "Conectar Tienda Nube", autoriza la app
 * y Tienda Nube vuelve a /api/tiendanube/callback con un código que se cambia por el token.
 */
export const tnOAuthRouter = Router();

tnOAuthRouter.get('/install', requireAuth, requireAdmin, (req, res) => {
  if (!config.tn.clientId) return res.status(400).send('Falta TN_CLIENT_ID en la configuración');
  const state = randomBytes(16).toString('hex');
  res.cookie('tn_oauth_state', state, { httpOnly: true, secure: config.cookieSecure, sameSite: 'lax', maxAge: 10 * 60 * 1000 });
  res.redirect(`https://www.tiendanube.com/apps/${encodeURIComponent(config.tn.clientId)}/authorize?state=${state}`);
});

tnOAuthRouter.get('/callback', requireAuth, requireAdmin, async (req, res) => {
  const code = String(req.query.code ?? '');
  const state = String(req.query.state ?? '');
  const expected = req.cookies?.tn_oauth_state;
  if (expected && state && state !== expected) return res.status(400).send('Estado OAuth inválido');
  if (!code) return res.status(400).send('Falta el código de autorización');
  const r = await fetch('https://www.tiendanube.com/apps/authorize/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: config.tn.clientId,
      client_secret: config.tn.clientSecret,
      grant_type: 'authorization_code',
      code,
    }),
  });
  const data: any = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) return res.status(400).send(`No se pudo obtener el token: ${data.error_description ?? r.status}`);
  await query(
    `INSERT INTO tn_credentials (id, store_id, access_token, scope, updated_at) VALUES (1, $1, $2, $3, now())
     ON CONFLICT (id) DO UPDATE SET store_id = EXCLUDED.store_id, access_token = EXCLUDED.access_token,
       scope = EXCLUDED.scope, updated_at = now()`,
    [String(data.user_id), data.access_token, data.scope ?? null],
  );
  res.clearCookie('tn_oauth_state');
  await audit(req.user!.id, 'tiendanube_connected', { store_id: String(data.user_id), scope: data.scope }, req.ip);
  const client = new TnClient({ storeId: String(data.user_id), accessToken: data.access_token });
  registerWebhooks(client).catch((e) => console.error('[webhooks]', e));
  runSync('full').catch(() => {});
  res.redirect('/admin/sync?connected=1');
});
