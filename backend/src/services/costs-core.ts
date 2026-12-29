/**
 * Cálculo de los gastos de un período. Sin dependencias de Node ni de la base:
 * lo usan el backend y el modo demo del navegador.
 *
 * - Descuentos y envíos son datos de Tienda Nube.
 * - El costo por transacción de Tienda Nube y la comisión del medio de pago NO vienen en el pedido:
 *   se calculan con las tarifas que registra un admin. Sin tarifa no se inventa un número: se avisa.
 * - Cuando un pedido mezcla marcas, los montos del pedido se reparten según el peso de los productos.
 */

/** Pedido marcado como pagado a mano o con un medio propio (transferencia, efectivo): no hay pasarela que cobre. */
export const MANUAL_PROVIDER = 'Pago manual';

export interface CostOrder {
  /** Fecha local de la tienda (YYYY-MM-DD). */
  date: string;
  /** Solo de las líneas elegidas (marca y filtros). */
  gross: number;
  discount: number;
  /** Parte del pedido que corresponde a esas líneas (0 a 1). */
  share: number;
  /** Del pedido completo, con envío. */
  total: number;
  shippingOwner: number | null;
  shippingCustomer: number | null;
  pickup: boolean;
  provider: string | null;
  method: string | null;
  installments: number | null;
  storefront: string | null;
}
export interface FeeRate {
  provider: string;
  method: string;
  paymentRate: number | null;
  paymentFixed: number | null;
  platformRate: number | null;
}
export interface CostSettings { vatRate: number; shippingFallback: number | null; rates: FeeRate[] }

export const COST_TYPES = ['discounts', 'shipping', 'platform', 'payment'] as const;
export type CostType = (typeof COST_TYPES)[number];

export interface CostTotals extends Record<CostType, number> {
  orders: number;
  /** Venta bruta: el total del que se restan los gastos. */
  gross: number;
  /** Suma de los cuatro tipos. */
  total: number;
  /** Venta bruta menos gastos. */
  remaining: number;
  /** Detalle del envío: lo que costaron las guías y lo que pagaron los clientes en esos pedidos. */
  shippingCost: number;
  shippingPaid: number;
}
export interface CostNotes {
  /** Pedidos con envío a domicilio en los que Tienda Nube no informó el costo. */
  shippingUnknown: number;
  /** Costo por envío usado en esos pedidos; null = no se sumaron. */
  shippingFallback: number | null;
  /** Medios de pago con ventas en el período y sin tarifa registrada, y cuántos pedidos afectan. */
  paymentMissing: { providers: string[]; orders: number };
  platformMissing: { providers: string[]; orders: number };
  /** Pedidos pagados a plazos: si son meses sin intereses, su costo extra no está incluido. */
  installments: number;
}
export type CostPoint = { period: string } & Record<CostType, number>;
export type Granularity = 'day' | 'week' | 'month';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Tarifas que no hace falta registrar: un pago manual no pasa por ninguna pasarela y Tienda Nube no cobra
 * costo por transacción en las ventas con Pago Nube.
 */
export function defaultRate(provider: string): Pick<FeeRate, 'paymentRate' | 'paymentFixed' | 'platformRate'> {
  const manual = provider === MANUAL_PROVIDER;
  return { paymentRate: manual ? 0 : null, paymentFixed: manual ? 0 : null, platformRate: /^(pago|pagos) ?nube$/i.test(provider.trim()) ? 0 : null };
}

const rateKey = (provider: string, method: string) => `${provider.toLowerCase()}|${method.toLowerCase()}`;

/** Une lo registrado con los valores por defecto. */
export function effectiveRate(rates: Map<string, FeeRate>, provider: string, method: string) {
  const saved = rates.get(rateKey(provider, method));
  const base = defaultRate(provider);
  return {
    paymentRate: saved?.paymentRate ?? base.paymentRate,
    paymentFixed: saved?.paymentFixed ?? base.paymentFixed,
    platformRate: saved?.platformRate ?? base.platformRate,
  };
}
export const rateMap = (rates: FeeRate[]) => new Map(rates.map((r) => [rateKey(r.provider, r.method), r]));

/** Gastos de un pedido, ya en la parte que corresponde a las líneas elegidas. `null` = no se puede saber. */
function orderCosts(o: CostOrder, s: CostSettings, rates: Map<string, FeeRate>) {
  const provider = o.provider ?? MANUAL_PROVIDER;
  const r = effectiveRate(rates, provider, o.method ?? '');
  // Un envío a domicilio con costo 0 no es gratis para la tienda: es que Tienda Nube no lo informó.
  const reported = o.shippingOwner !== null && o.shippingOwner > 0;
  const shippingUnknown = !reported && !o.pickup;
  const cost = reported ? o.shippingOwner : shippingUnknown ? s.shippingFallback : 0;
  const payment = r.paymentRate === null || o.total <= 0
    ? (o.total <= 0 ? 0 : null)
    : (o.total * r.paymentRate + (r.paymentFixed ?? 0)) * (1 + s.vatRate);
  // Tienda Nube no cobra costo por transacción en los pedidos cargados a mano desde el administrador.
  const platform = o.storefront === 'form' || o.total <= 0 ? 0 : r.platformRate === null ? null : o.total * r.platformRate;
  const part = (n: number | null) => (n === null ? null : n * o.share);
  return {
    provider, shippingUnknown,
    shippingCost: part(cost) ?? 0,
    shippingPaid: cost === null ? 0 : (o.shippingCustomer ?? 0) * o.share,
    payment: part(payment), platform: part(platform),
  };
}

export function costTotals(orders: CostOrder[], s: CostSettings): { totals: CostTotals; notes: CostNotes } {
  const rates = rateMap(s.rates);
  const sum = { gross: 0, discounts: 0, shippingCost: 0, shippingPaid: 0, platform: 0, payment: 0 };
  const missing = { payment: new Set<string>(), platform: new Set<string>() };
  let shippingUnknown = 0, paymentMissing = 0, platformMissing = 0, installments = 0;
  for (const o of orders) {
    const c = orderCosts(o, s, rates);
    sum.gross += o.gross;
    sum.discounts += o.discount;
    sum.shippingCost += c.shippingCost;
    sum.shippingPaid += c.shippingPaid;
    sum.platform += c.platform ?? 0;
    sum.payment += c.payment ?? 0;
    if (c.shippingUnknown) shippingUnknown++;
    if (c.payment === null) { paymentMissing++; missing.payment.add(c.provider); }
    if (c.platform === null) { platformMissing++; missing.platform.add(c.provider); }
    if ((o.installments ?? 1) > 1) installments++;
  }
  const gross = round2(sum.gross), discounts = round2(sum.discounts), platform = round2(sum.platform), payment = round2(sum.payment);
  const shippingCost = round2(sum.shippingCost), shippingPaid = round2(sum.shippingPaid);
  const shipping = round2(shippingCost - shippingPaid);
  const total = round2(discounts + shipping + platform + payment);
  return {
    totals: { orders: orders.length, gross, discounts, shipping, platform, payment, total, remaining: round2(gross - total), shippingCost, shippingPaid },
    notes: {
      shippingUnknown, shippingFallback: s.shippingFallback,
      paymentMissing: { providers: [...missing.payment].sort(), orders: paymentMissing },
      platformMissing: { providers: [...missing.platform].sort(), orders: platformMissing },
      installments,
    },
  };
}

const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function bucketOf(d: string, g: Granularity) {
  if (g === 'month') return `${d.slice(0, 7)}-01`;
  if (g === 'week') return addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
  return d;
}

/** Gastos por día, semana (desde el lunes) o mes, con ceros donde no hubo ventas. */
export function costSeries(orders: CostOrder[], s: CostSettings, range: { from: string; to: string }, g: Granularity): CostPoint[] {
  const groups = new Map<string, CostOrder[]>();
  for (let d = bucketOf(range.from, g); d <= range.to; d = g === 'month' ? `${addDays(d, 32).slice(0, 7)}-01` : addDays(d, g === 'week' ? 7 : 1)) groups.set(d, []);
  for (const o of orders) groups.get(bucketOf(o.date, g))?.push(o);
  return [...groups].map(([period, list]) => {
    const t = costTotals(list, s).totals;
    return { period, discounts: t.discounts, shipping: t.shipping, platform: t.platform, payment: t.payment };
  });
}

export function costsOverview(current: CostOrder[], previous: CostOrder[], s: CostSettings, range: { from: string; to: string }, g: Granularity) {
  const cur = costTotals(current, s);
  return { granularity: g, current: cur.totals, previous: costTotals(previous, s).totals, notes: cur.notes, series: costSeries(current, s, range, g) };
}
export type CostsOverview = ReturnType<typeof costsOverview>;
