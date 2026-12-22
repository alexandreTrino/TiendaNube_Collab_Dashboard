import { existsSync } from 'node:fs';

// Carga .env en desarrollo (en Docker las variables llegan por docker-compose).
if (existsSync('.env')) process.loadEnvFile('.env');
else if (existsSync('../.env')) process.loadEnvFile('../.env');

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}

const isProd = process.env.NODE_ENV === 'production';

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: req('DATABASE_URL', isProd ? undefined : 'postgres://collab:collab@localhost:5432/collab'),
  jwtSecret: req('JWT_SECRET', isProd ? undefined : 'dev-only-secret-change-me'),
  sessionDays: Number(process.env.SESSION_DAYS ?? 7),
  cookieSecure: (process.env.COOKIE_SECURE ?? (isProd ? 'true' : 'false')) === 'true',
  appUrl: process.env.APP_URL ?? 'http://localhost:5173',
  timezone: process.env.REPORT_TIMEZONE ?? 'America/Mexico_City',
  internalApiKey: process.env.INTERNAL_API_KEY ?? '',
  tn: {
    storeId: process.env.TN_STORE_ID ?? '',
    accessToken: process.env.TN_ACCESS_TOKEN ?? '',
    clientId: process.env.TN_CLIENT_ID ?? '',
    clientSecret: process.env.TN_CLIENT_SECRET ?? '',
    apiVersion: process.env.TN_API_VERSION ?? '2025-03',
    apiBase: process.env.TN_API_BASE ?? 'https://api.tiendanube.com',
    userAgent: process.env.TN_USER_AGENT ?? 'Paradise Collab Dashboard (https://paradisemx.shop)',
    // Desde cuándo traer pedidos en la primera sincronización.
    backfillFrom: process.env.TN_BACKFILL_FROM ?? '2024-01-01',
  },
  syncIntervalMinutes: Number(process.env.SYNC_INTERVAL_MINUTES ?? 15),
  serveFrontend: process.env.SERVE_FRONTEND !== 'false',
};
