import { createHmac, timingSafeEqual } from 'node:crypto';
import express, { Router } from 'express';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { processWebhookEvent } from '../tiendanube/sync.js';

export const webhooksRouter = Router();

export function validHmac(raw: Buffer, header: string | undefined, secret: string): boolean {
  if (!header || !secret) return false;
  const expected = createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(header.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}

// Cuerpo crudo: la firma se calcula sobre los bytes exactos que envía Tienda Nube.
webhooksRouter.post('/tiendanube', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  const raw = req.body as Buffer;
  if (!validHmac(raw, req.header('x-linkedstore-hmac-sha256'), config.tn.clientSecret)) {
    return res.status(401).json({ error: 'firma inválida' });
  }
  let payload: { event?: string; id?: number | string; store_id?: number | string };
  try {
    payload = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'JSON inválido' });
  }
  if (!payload.event || !payload.id) return res.status(200).json({ ignored: true });
  if (config.tn.storeId && String(payload.store_id) !== String(config.tn.storeId)) {
    return res.status(200).json({ ignored: true });
  }
  const { rows } = await query('INSERT INTO webhook_events (event, resource_id) VALUES ($1, $2) RETURNING id', [
    payload.event, Number(payload.id),
  ]);
  // Responder rápido (Tienda Nube exige 2xx en menos de 3 s) y procesar después.
  res.status(200).json({ ok: true });
  setImmediate(() => processWebhookEvent(rows[0].id).catch(() => {}));
});
