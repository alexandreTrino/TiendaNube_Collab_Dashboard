const mxn0 = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
const mxn2 = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2 });
const int = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
const dec1 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat('es-MX', { notation: 'compact', maximumFractionDigits: 1 });

export const money = (n: number) => mxn0.format(n || 0);
export const money2 = (n: number) => mxn2.format(n || 0);
export const moneyCompact = (n: number) => (Math.abs(n) >= 10000 ? `$${compact.format(n)}` : money(n));
export const num = (n: number) => int.format(n || 0);
export const num1 = (n: number) => dec1.format(n || 0);
/** Existencias. `null` = la tienda no lleva control de stock de ese producto. */
export const stockText = (n: number | null) => (n === null ? 'Sin límite' : num(n));
export const pct = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`;

export function delta(cur: number, prev: number): number | null {
  if (!prev) return cur ? null : 0;
  return (cur - prev) / prev;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "2026-12-21" -> "21 dic" (sin pasar por UTC). */
export function shortDate(d: string, withYear = false) {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return `${day} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ''}`;
}
export function monthLabel(d: string) {
  const [y, m] = d.slice(0, 7).split('-').map(Number);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}
export function dateTime(iso: string) {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
}
export function dateOnly(iso: string) {
  return new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
}

/** Hoy en la zona horaria de la tienda (YYYY-MM-DD). */
export function todayMx(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
}
/** Período inmediatamente anterior y de la misma duración (igual que en el backend). */
export function previousPeriod(from: string, to: string) {
  const prevTo = addDays(from, -1);
  return { from: addDays(prevTo, 1 - daysBetween(from, to)), to: prevTo };
}

export const PAYMENT_LABEL: Record<string, string> = {
  paid: 'Pagado', partially_paid: 'Pago parcial', partially_refunded: 'Reembolso parcial', pending: 'Pendiente',
  authorized: 'Autorizado', refunded: 'Reembolsado', voided: 'Anulado', abandoned: 'Abandonado',
};
/** Enlace de WhatsApp. A un número mexicano de 10 dígitos le falta la lada del país. */
export function whatsappUrl(phone: string | null | undefined) {
  const d = (phone ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return `https://wa.me/${d.length === 10 ? `52${d}` : d}`;
}

export const STATUS_LABEL: Record<string, string> = { open: 'Abierto', closed: 'Cerrado', cancelled: 'Cancelado' };

export const storage = {
  get<T>(key: string, fallback: T): T {
    try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
  },
  set(key: string, value: unknown) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
  },
};
