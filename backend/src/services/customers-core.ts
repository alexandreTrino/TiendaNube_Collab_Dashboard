/**
 * Cálculos del panel de clientes de UNA marca. Funciones puras y sin dependencias de Node:
 * las usan el backend (con datos de Postgres) y el prototipo (con datos de demostración).
 *
 * Definiciones:
 * - Cliente: persona con al menos un pedido pagado que incluyó productos de la marca.
 * - Nuevo en el período: su PRIMERA compra de la marca (en todo el historial) cae en el período.
 * - Regresó: compró en el período y ya había comprado de la marca antes de que empezara.
 */

export interface PurchaseLine {
  /** Código opaco del cliente, distinto para cada marca. */
  customer: string;
  orderId: number;
  orderNumber: number;
  /** Fecha y hora ISO, para ordenar. */
  at: string;
  /** Día local de la tienda, YYYY-MM-DD. */
  date: string;
  productId: number | null;
  product: string;
  variant: string | null;
  quantity: number;
  net: number;
  province: string | null;
  city: string | null;
}
export interface ContactInfo { name: string | null; email: string | null; phone: string | null; acceptsMarketing: boolean | null }

export interface CustomerOrder { id: number; number: number; at: string; date: string; net: number; units: number; province: string | null; city: string | null; items: { productId: number | null; name: string; variant: string | null; quantity: number; net: number }[] }
export interface Customer { code: string; orders: CustomerOrder[]; first: string; last: string; revenue: number; units: number }

export type SegmentId = 'fan' | 'repeat' | 'first' | 'at_risk' | 'dormant';
export type Bucket = 'day' | 'week' | 'month';
export interface CustomerFilters { from: string; to: string; province?: string; products: number[] }
export interface CustomerInsight { tone: 'positive' | 'negative' | 'neutral' | 'warning'; title: string; detail: string; filter?: { segment?: SegmentId; due?: boolean } }

export const SEGMENT_IDS: SegmentId[] = ['fan', 'repeat', 'first', 'at_risk', 'dormant'];
/** Días sin comprar a partir de los cuales un cliente está en riesgo / dormido. */
export const AT_RISK_DAYS = 90;
export const DORMANT_DAYS = 180;
/** Muestra mínima para hablar de patrones (tasas, ritmos): con menos, un solo cliente mueve todo. */
export const MIN_SAMPLE = 5;

const NO_PROVINCE = 'Sin dato';
const DAY = 86400000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const addDays = (d: string, n: number) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
export const daysApart = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);
const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (list: number[]) => list.reduce((s, n) => s + n, 0);

function median(list: number[]): number | null {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function truncDate(d: string, g: Bucket): string {
  if (g === 'month') return `${d.slice(0, 7)}-01`;
  if (g === 'week') return addDays(d, -((new Date(ms(d)).getUTCDay() + 6) % 7));
  return d;
}
const nextBucket = (d: string, g: Bucket) => (g === 'month' ? `${addDays(d, 32).slice(0, 7)}-01` : addDays(d, g === 'week' ? 7 : 1));
export function autoBucket(from: string, to: string): Bucket {
  const d = daysApart(from, to) + 1;
  return d <= 31 ? 'day' : d <= 210 ? 'week' : 'month';
}

/** Agrupa las líneas de venta por cliente y pedido, en orden cronológico. */
export function buildCustomers(lines: PurchaseLine[]): Customer[] {
  const byCustomer = new Map<string, Map<number, CustomerOrder>>();
  for (const l of lines) {
    let orders = byCustomer.get(l.customer);
    if (!orders) byCustomer.set(l.customer, (orders = new Map()));
    let o = orders.get(l.orderId);
    if (!o) orders.set(l.orderId, (o = { id: l.orderId, number: l.orderNumber, at: l.at, date: l.date, net: 0, units: 0, province: l.province, city: l.city, items: [] }));
    o.net = round2(o.net + l.net);
    o.units += l.quantity;
    o.items.push({ productId: l.productId, name: l.product, variant: l.variant, quantity: l.quantity, net: l.net });
  }
  return [...byCustomer].map(([code, map]) => {
    const orders = [...map.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id - b.id);
    return { code, orders, first: orders[0].date, last: orders[orders.length - 1].date, revenue: round2(sum(orders.map((o) => o.net))), units: sum(orders.map((o) => o.units)) };
  });
}

export function segmentOf(c: Customer, today: string): SegmentId {
  const idle = daysApart(c.last, today);
  if (idle > DORMANT_DAYS) return 'dormant';
  if (idle > AT_RISK_DAYS) return 'at_risk';
  if (c.orders.length >= 3) return 'fan';
  return c.orders.length === 2 ? 'repeat' : 'first';
}

const matches = (o: CustomerOrder, f: Pick<CustomerFilters, 'province' | 'products'>) =>
  (!f.province || (o.province ?? NO_PROVINCE) === f.province) &&
  (!f.products.length || o.items.some((i) => i.productId !== null && f.products.includes(i.productId)));

/** Venta del pedido que cuenta con estos filtros: con filtro de producto, solo la de esos productos. */
const netOf = (o: CustomerOrder, f: Pick<CustomerFilters, 'products'>) =>
  (f.products.length ? sum(o.items.filter((i) => i.productId !== null && f.products.includes(i.productId)).map((i) => i.net)) : o.net);

const ordersIn = (c: Customer, f: CustomerFilters) => c.orders.filter((o) => o.date >= f.from && o.date <= f.to && matches(o, f));

function periodTotals(customers: Customer[], f: CustomerFilters, storeFirst: Map<string, string>) {
  const t = { customers: 0, newCustomers: 0, newToStore: 0, returning: 0, orders: 0, revenue: 0, revenueNew: 0, revenueReturning: 0, revenuePerCustomer: 0 };
  for (const c of customers) {
    const orders = ordersIn(c, f);
    if (!orders.length) continue;
    const net = sum(orders.map((o) => netOf(o, f)));
    t.customers++;
    t.orders += orders.length;
    t.revenue += net;
    if (c.first >= f.from) {
      t.newCustomers++;
      t.revenueNew += net;
      if ((storeFirst.get(c.code) ?? c.first) >= c.first) t.newToStore++;
    } else {
      t.returning++;
      t.revenueReturning += net;
    }
  }
  t.revenue = round2(t.revenue); t.revenueNew = round2(t.revenueNew); t.revenueReturning = round2(t.revenueReturning);
  t.revenuePerCustomer = t.customers ? round2(t.revenue / t.customers) : 0;
  return t;
}

function series(customers: Customer[], f: CustomerFilters, g: Bucket) {
  const out = new Map<string, { period: string; newCustomers: number; returning: number }>();
  for (let d = truncDate(f.from, g); d <= f.to; d = nextBucket(d, g)) out.set(d, { period: d, newCustomers: 0, returning: 0 });
  for (const c of customers) {
    const firstBucket = c.first >= f.from ? truncDate(c.first, g) : null;
    for (const b of new Set(ordersIn(c, f).map((o) => truncDate(o.date, g)))) {
      const p = out.get(b)!;
      if (b === firstBucket) p.newCustomers++; else p.returning++;
    }
  }
  return { granularity: g, points: [...out.values()] };
}

const GAP_BUCKETS: { label: string; max: number }[] = [
  { label: '0–15 días', max: 15 }, { label: '16–30 días', max: 30 }, { label: '31–60 días', max: 60 }, { label: '61–90 días', max: 90 }, { label: 'Más de 90 días', max: Infinity },
];
/** Días entre la primera y la segunda compra (en días distintos). */
const daysToSecond = (c: Customer): number | null => {
  const second = c.orders.find((o) => o.date > c.first);
  return second ? daysApart(c.first, second.date) : null;
};

function repurchase(customers: Customer[]) {
  const gaps = customers.map(daysToSecond).filter((n): n is number => n !== null);
  let min = -1;
  const buckets = GAP_BUCKETS.map(({ label, max }) => {
    const n = gaps.filter((g) => g > min && g <= max).length;
    min = max;
    return { label, customers: n };
  });
  return { sample: gaps.length, medianDays: median(gaps), buckets };
}

/** Ventana de recompra: entre el 75% y el 150% de los días típicos entre la primera y la segunda compra. */
export function dueWindow(customers: Customer[]): { from: number; to: number } | null {
  const r = repurchase(customers);
  if (r.medianDays === null || r.sample < MIN_SAMPLE) return null;
  return { from: Math.max(1, Math.round(r.medianDays * 0.75)), to: Math.max(2, Math.round(r.medianDays * 1.5)) };
}
const isDue = (c: Customer, w: { from: number; to: number } | null, today: string) => {
  if (!w) return false;
  const idle = daysApart(c.last, today);
  return idle >= w.from && idle <= w.to;
};

/** Productos con los que se entra a la marca, y cuántos de esos clientes volvieron a comprar. */
function entryProducts(customers: Customer[]) {
  const m = new Map<string, { productId: number | null; name: string; customers: number; returned: number }>();
  for (const c of customers) {
    const seen = new Set<string>();
    for (const i of c.orders[0].items) {
      const k = String(i.productId ?? i.name);
      if (seen.has(k)) continue;
      seen.add(k);
      const x = m.get(k) ?? { productId: i.productId, name: i.name, customers: 0, returned: 0 };
      x.customers++;
      if (c.orders.length > 1) x.returned++;
      m.set(k, x);
    }
  }
  return [...m.values()].map((x) => ({ ...x, repeatRate: x.returned / x.customers })).sort((a, b) => b.customers - a.customers || b.returned - a.returned);
}

/** Producto que más aparece en la segunda compra y no estaba en la primera. */
function nextProduct(customers: Customer[]) {
  const m = new Map<string, { from: string; to: string; customers: number }>();
  for (const c of customers) {
    if (c.orders.length < 2) continue;
    const first = new Map(c.orders[0].items.map((i) => [i.productId ?? i.name, i.name]));
    const added = new Map(c.orders[1].items.filter((i) => !first.has(i.productId ?? i.name)).map((i) => [i.productId ?? i.name, i.name]));
    for (const [a, from] of first) for (const [b, to] of added) {
      const k = `${a}>${b}`;
      const x = m.get(k) ?? { from, to, customers: 0 };
      x.customers++;
      m.set(k, x);
    }
  }
  return [...m.values()].sort((a, b) => b.customers - a.customers)[0] ?? null;
}

/** De quienes empezaron cada mes, qué parte compró de nuevo 1, 2, 3… meses después. */
function cohorts(customers: Customer[], today: string, months = 6) {
  const index = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;
  const now = index(today);
  return Array.from({ length: months }, (_, k) => now - (months - 1) + k).map((m) => {
    const list = customers.filter((c) => index(c.first) === m);
    return {
      month: `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`,
      customers: list.length,
      retention: Array.from({ length: months - 1 }, (_, i) => {
        const target = m + i + 1;
        if (target > now || !list.length) return null;
        return list.filter((c) => c.orders.some((o) => index(o.date) === target)).length / list.length;
      }),
    };
  });
}

const pctText = (n: number) => `${Math.round(n * 100)}%`;
const moneyText = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(n);
const count = (n: number, one: string, many: string) => `${n.toLocaleString('es-MX')} ${n === 1 ? one : many}`;

export function customersOverview(
  all: Customer[], f: CustomerFilters, prev: { from: string; to: string }, storeFirst: Map<string, string>, today: string, g?: Bucket,
) {
  const current = periodTotals(all, f, storeFirst);
  const previous = periodTotals(all, { ...f, ...prev }, storeFirst);
  // La "base" es todo el historial hasta hoy: solo se acota por estado y producto, no por fechas.
  const base = all.filter((c) => c.orders.some((o) => matches(o, f)));
  const repeaters = base.filter((c) => c.orders.length > 1);
  const revenue = sum(base.map((c) => c.revenue));
  const topN = Math.max(1, Math.round(base.length * 0.1));
  const topShare = revenue && base.length >= 10 ? sum(base.map((c) => c.revenue).sort((a, b) => b - a).slice(0, topN)) / revenue : null;
  const window = dueWindow(base);
  const segments = SEGMENT_IDS.map((id) => {
    const list = base.filter((c) => segmentOf(c, today) === id);
    return { id, customers: list.length, revenue: round2(sum(list.map((c) => c.revenue))) };
  });
  const rep = repurchase(base);
  const entry = entryProducts(base);

  const insights: CustomerInsight[] = [];
  if (!base.length) {
    insights.push({ tone: 'neutral', title: 'Todavía no hay clientes con estos filtros', detail: 'En cuanto se pague el primer pedido de tu marca, aquí verás quién compra y cuándo vuelve.' });
  } else {
    if (current.newCustomers) {
      const g0 = previous.newCustomers ? (current.newCustomers - previous.newCustomers) / previous.newCustomers : null;
      insights.push({
        tone: g0 === null || g0 >= 0 ? 'positive' : 'negative',
        title: count(current.newCustomers, 'cliente nuevo en el período', 'clientes nuevos en el período'),
        detail: g0 === null ? 'En el período anterior no hubo clientes nuevos.' : `${g0 >= 0 ? '+' : '−'}${pctText(Math.abs(g0))} frente a los ${previous.newCustomers.toLocaleString('es-MX')} del período anterior.`,
      });
      const known = current.newCustomers - current.newToStore;
      insights.push(known >= current.newToStore
        ? { tone: 'positive', title: 'La comunidad de Paradise descubre tu marca', detail: `${known} de tus ${current.newCustomers} clientes nuevos ya compraban en Paradise y ahora también te eligen.` }
        : { tone: 'positive', title: 'Tu marca atrae público nuevo', detail: `${current.newToStore} de tus ${current.newCustomers} clientes nuevos nunca habían comprado en Paradise.` });
    }
    if (window && rep.medianDays !== null) {
      const due = base.filter((c) => isDue(c, window, today)).length;
      insights.push({ tone: 'neutral', title: `La segunda compra llega a los ${Math.round(rep.medianDays)} días`, detail: `Es lo típico entre los ${rep.sample} clientes que volvieron. Un mensaje unos días antes puede adelantarla.` });
      if (due) insights.push({ tone: 'positive', title: `${count(due, 'cliente está', 'clientes están')} en su momento de recompra`, detail: `Compraron hace ${window.from} a ${window.to} días, justo cuando otros suelen volver.`, filter: { due: true } });
    }
    const loyalAtRisk = base.filter((c) => c.orders.length > 1 && segmentOf(c, today) === 'at_risk');
    if (loyalAtRisk.length) {
      insights.push({ tone: 'warning', title: `${count(loyalAtRisk.length, 'cliente que ya había vuelto se está', 'clientes que ya habían vuelto se están')} enfriando`, detail: `Llevan más de ${AT_RISK_DAYS} días sin comprar y suman ${moneyText(sum(loyalAtRisk.map((c) => c.revenue)))} en compras.`, filter: { segment: 'at_risk' } });
    }
    const sticky = entry.filter((e) => e.customers >= MIN_SAMPLE && e.returned > 0).sort((a, b) => b.repeatRate - a.repeatRate)[0];
    if (sticky) insights.push({ tone: 'neutral', title: `${sticky.name} es tu mejor puerta de entrada`, detail: `${pctText(sticky.repeatRate)} de quienes empezaron con este producto volvió a comprar de tu marca.` });
    const next = nextProduct(base);
    if (next && next.customers >= 3) insights.push({ tone: 'neutral', title: `Después de ${next.from}, prueban ${next.to}`, detail: `Es el cambio más común en la segunda compra (${next.customers} clientes). Buena idea para un kit o una recomendación.` });
    if (topShare !== null) insights.push({ tone: topShare > 0.5 ? 'warning' : 'neutral', title: `Tu mejor 10% de clientes hace el ${pctText(topShare)} de la venta`, detail: `${count(topN, 'persona', 'personas')} de ${base.length.toLocaleString('es-MX')}. Vale la pena consentirlas con adelantos o regalos.` });
    if (rep.sample < MIN_SAMPLE) insights.push({ tone: 'neutral', title: 'Aún hay pocas recompras para ver patrones', detail: `Con ${MIN_SAMPLE} clientes que regresen se activan el ritmo de recompra y la lista de a quién escribirle.` });
  }

  return {
    period: { from: f.from, to: f.to },
    previousPeriod: prev,
    current,
    previous,
    series: series(all, f, g ?? autoBucket(f.from, f.to)),
    base: {
      customers: base.length,
      repeatCustomers: repeaters.length,
      repeatRate: base.length ? repeaters.length / base.length : 0,
      revenuePerCustomer: base.length ? round2(revenue / base.length) : 0,
      dueWindow: window,
    },
    segments,
    repurchase: rep,
    entryProducts: entry.slice(0, 6),
    cohorts: cohorts(base, today),
    insights,
  };
}

// ---------- Lista de clientes ----------

export interface ListOptions {
  scope: 'period' | 'all';
  kind: 'all' | 'new' | 'returning';
  segment?: SegmentId;
  due?: boolean;
  q?: string;
  sort: 'recent' | 'revenue' | 'orders' | 'first';
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function topProduct(c: Customer): string | null {
  const m = new Map<string, number>();
  for (const o of c.orders) for (const i of o.items) m.set(i.name, (m.get(i.name) ?? 0) + i.quantity);
  return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function customerRow(c: Customer, today: string, contact: ContactInfo | null) {
  const last = c.orders[c.orders.length - 1];
  return {
    code: c.code, contact, province: last.province, city: last.city, segment: segmentOf(c, today),
    orders: c.orders.length, units: c.units, revenue: c.revenue, first: c.first, last: c.last,
    daysSinceLast: daysApart(c.last, today), topProduct: topProduct(c),
  };
}

export function listCustomers(all: Customer[], f: CustomerFilters, opts: ListOptions, today: string, contacts: Map<string, ContactInfo> | null) {
  const base = all.filter((c) => c.orders.some((o) => matches(o, f)));
  const window = opts.due ? dueWindow(base) : null;
  const q = fold((opts.q ?? '').trim());
  const digits = q.replace(/\D/g, '');
  return base
    .filter((c) => {
      if (opts.scope === 'period') {
        if (!ordersIn(c, f).length) return false;
        if (opts.kind === 'new' && c.first < f.from) return false;
        if (opts.kind === 'returning' && c.first >= f.from) return false;
      }
      if (opts.segment && segmentOf(c, today) !== opts.segment) return false;
      if (opts.due && !isDue(c, window, today)) return false;
      return true;
    })
    .map((c) => ({ ...customerRow(c, today, contacts?.get(c.code) ?? null), isNew: c.first >= f.from && c.first <= f.to }))
    .filter((r) => {
      if (!q) return true;
      const text = fold([r.code, r.city, r.province, r.contact?.name, r.contact?.email].filter(Boolean).join(' '));
      return text.includes(q) || (digits.length >= 4 && (r.contact?.phone ?? '').replace(/\D/g, '').includes(digits));
    })
    .sort((a, b) => {
      if (opts.sort === 'revenue') return b.revenue - a.revenue;
      if (opts.sort === 'orders') return b.orders - a.orders || b.revenue - a.revenue;
      if (opts.sort === 'first') return b.first.localeCompare(a.first);
      return b.last.localeCompare(a.last);
    });
}
export type CustomerRow = ReturnType<typeof listCustomers>[number];

// ---------- Ficha de un cliente ----------

export function customerDetail(all: Customer[], code: string, today: string, contact: ContactInfo | null) {
  const c = all.find((x) => x.code === code);
  if (!c) return null;
  const dates = [...new Set(c.orders.map((o) => o.date))];
  const own = dates.length > 1 ? daysApart(dates[0], dates[dates.length - 1]) / (dates.length - 1) : null;
  // Sin ritmo propio se usa el típico de la marca, si hay muestra suficiente.
  const rep = repurchase(all);
  const typical = rep.sample >= MIN_SAMPLE ? rep.medianDays : null;
  const every = own ?? typical;
  const products = new Map<string, { productId: number | null; name: string; units: number; revenue: number }>();
  for (const o of c.orders) for (const i of o.items) {
    const k = String(i.productId ?? i.name);
    const x = products.get(k) ?? { productId: i.productId, name: i.name, units: 0, revenue: 0 };
    x.units += i.quantity;
    x.revenue = round2(x.revenue + i.net);
    products.set(k, x);
  }
  return {
    ...customerRow(c, today, contact),
    avgTicket: round2(c.revenue / c.orders.length),
    rhythm: every === null ? null : { days: Math.round(every), source: own !== null ? 'own' as const : 'brand' as const, nextDate: addDays(c.last, Math.round(every)) },
    products: [...products.values()].sort((a, b) => b.units - a.units || b.revenue - a.revenue),
    history: [...c.orders].reverse().map((o) => ({ number: o.number, at: o.at, province: o.province, city: o.city, net: o.net, units: o.units, items: o.items })),
  };
}

export type CustomersOverview = ReturnType<typeof customersOverview>;
export type CustomerDetail = NonNullable<ReturnType<typeof customerDetail>>;
