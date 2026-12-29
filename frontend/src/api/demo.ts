/**
 * Backend simulado para el modo demo: misma forma de respuesta que la API real,
 * calculada en el navegador sobre datos de DEMOSTRACIÓN (no son ventas reales).
 */
import { DEMO_FEES, generateDemoData, type DemoOrder } from '../../../backend/src/scripts/demo-data';
import * as costs from '../../../backend/src/services/costs-core';
import * as core from '../../../backend/src/services/customers-core';
import { ApiError } from './errors';
import type { AdminBrand, AdminUser } from './types';

type P = Record<string, any>;
const data = generateDemoData(new Date());
const TZ_OFFSET = 6 * 3600000; // Ciudad de México, UTC-6
const localIso = (iso: string) => new Date(Date.parse(iso) - TZ_OFFSET).toISOString();
const today = localIso(new Date().toISOString()).slice(0, 10);

const brands: AdminBrand[] = [
  { id: 1, name: 'We Flow', slug: 'we-flow', tnBrandName: 'We Flow', logoUrl: null, description: 'Herramientas y aceites para el cuidado corporal y el drenaje linfático.',
    contactName: 'Equipo We Flow', contactEmail: 'hola@weflow.example', commissionRate: 0.35, showPayout: true, monthlyGoal: 150000, lowStockThreshold: 5, active: true, reportEmails: ['ceo@weflow.example'], reportToUsers: true, reportRecipients: 2, customersPanel: true, customersContact: true, showCosts: false },
  { id: 2, name: 'Paradise', slug: 'paradise', tnBrandName: 'Paradise', logoUrl: null, description: 'Marca propia de Paradise MX.',
    contactName: 'Paradise MX', contactEmail: 'hola@paradisemx.example', commissionRate: null, showPayout: false, monthlyGoal: 80000, lowStockThreshold: 10, active: true, reportEmails: [], reportToUsers: true, reportRecipients: 0, customersPanel: true, customersContact: false, showCosts: false },
];
const users: AdminUser[] = [
  { id: 1, email: 'admin@paradise.demo', name: 'Admin Paradise', role: 'admin', brandId: null, brandName: null, active: true, mustChangePassword: false, lastLoginAt: new Date().toISOString(), createdAt: '2026-11-01T12:00:00Z' },
  { id: 2, email: 'ceo@weflow.demo', name: 'CEO We Flow', role: 'brand', brandId: 1, brandName: 'We Flow', active: true, mustChangePassword: false, lastLoginAt: new Date().toISOString(), createdAt: '2026-11-02T12:00:00Z' },
];
let session: AdminUser | null = null;

const brandOf = (productId: number) => {
  const p = data.products.find((x) => x.id === productId);
  return brands.find((b) => p && b.tnBrandName.toLowerCase() === p.brand.toLowerCase())?.id ?? null;
};
const productBrand = new Map(data.products.map((p) => [p.id, brandOf(p.id)]));

interface Row { o: DemoOrder; local: string; productId: number; variantId: number; name: string; variant: string | null; sku: string | null; quantity: number; unitPrice: number; gross: number; discount: number; net: number; brandId: number | null }
const rows: Row[] = data.orders.flatMap((o) => {
  const local = localIso(o.createdAt);
  return o.items.map((i) => ({ o, local, productId: i.productId, variantId: i.variantId, name: i.name, variant: i.variantLabel, sku: i.sku,
    quantity: i.quantity, unitPrice: i.unitPrice, gross: i.gross, discount: i.discount, net: i.net, brandId: productBrand.get(i.productId) ?? null }));
});

const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1;
const prevPeriod = (from: string, to: string) => { const len = days(from, to); const pt = addDays(from, -1); return { from: addDays(pt, -(len - 1)), to: pt }; };

interface F { from: string; to: string; status: string; products: number[]; province?: string }
function filters(p: P): F {
  const to = p.to || today;
  let from = p.from || addDays(to, -29);
  if (from > to) from = to;
  const products = String(p.products ?? '').split(',').map(Number).filter((n) => n > 0);
  return { from, to, status: p.status || 'confirmed', products, province: p.province || undefined };
}
const statusOk = (o: DemoOrder, s: string) => {
  const confirmed = o.status !== 'cancelled' && ['paid', 'partially_paid', 'partially_refunded'].includes(o.paymentStatus);
  if (s === 'confirmed') return confirmed;
  if (s === 'pending') return o.status !== 'cancelled' && ['pending', 'authorized'].includes(o.paymentStatus);
  if (s === 'cancelled') return o.status === 'cancelled' || ['refunded', 'voided'].includes(o.paymentStatus);
  return true;
};
const select = (b: number, f: F) => rows.filter((r) => r.brandId === b && r.local.slice(0, 10) >= f.from && r.local.slice(0, 10) <= f.to &&
  statusOk(r.o, f.status) && (!f.products.length || f.products.includes(r.productId)) && (!f.province || r.o.province === f.province));

function totals(b: number, f: F) {
  const rs = select(b, f);
  const orders = new Set(rs.map((r) => r.o.id)).size;
  const revenue = rs.reduce((s, r) => s + r.net, 0);
  const units = rs.reduce((s, r) => s + r.quantity, 0);
  return { revenue, gross: rs.reduce((s, r) => s + r.gross, 0), discount: rs.reduce((s, r) => s + r.discount, 0), units, orders,
    productsSold: new Set(rs.map((r) => r.productId)).size, avgTicket: orders ? revenue / orders : 0, unitsPerOrder: orders ? units / orders : 0 };
}

const trunc = (d: string, g: string) => {
  if (g === 'month') return `${d.slice(0, 7)}-01`;
  if (g === 'week') { const x = new Date(`${d}T00:00:00Z`); const dow = (x.getUTCDay() + 6) % 7; return addDays(d, -dow); }
  return d;
};
function series(b: number, f: F, g: string) {
  const out = new Map<string, { period: string; revenue: number; units: number; orders: Set<number> }>();
  for (let d = trunc(f.from, g); d <= trunc(f.to, g); d = g === 'month' ? `${addDays(d, 32).slice(0, 7)}-01` : addDays(d, g === 'week' ? 7 : 1)) {
    out.set(d, { period: d, revenue: 0, units: 0, orders: new Set() });
  }
  for (const r of select(b, f)) {
    const k = out.get(trunc(r.local.slice(0, 10), g));
    if (k) { k.revenue += r.net; k.units += r.quantity; k.orders.add(r.o.id); }
  }
  return [...out.values()].map((x) => ({ period: x.period, revenue: Math.round(x.revenue * 100) / 100, units: x.units, orders: x.orders.size }));
}
const autoG = (f: F) => { const d = days(f.from, f.to); return d <= 62 ? 'day' : d <= 210 ? 'week' : 'month'; };
const tsWithPrev = (b: number, f: F, g?: string) => { const gr = g || autoG(f); return { granularity: gr, current: series(b, f, gr), previous: series(b, { ...f, ...prevPeriod(f.from, f.to) }, gr) }; };

function byProduct(b: number, f: F) {
  const m = new Map<number, { revenue: number; units: number; orders: Set<number> }>();
  for (const r of select(b, f)) {
    const x = m.get(r.productId) ?? { revenue: 0, units: 0, orders: new Set<number>() };
    x.revenue += r.net; x.units += r.quantity; x.orders.add(r.o.id); m.set(r.productId, x);
  }
  return m;
}
function products(b: number, f: F) {
  const cur = byProduct(b, f); const old = byProduct(b, { ...f, ...prevPeriod(f.from, f.to) });
  const total = [...cur.values()].reduce((s, x) => s + x.revenue, 0);
  return data.products.filter((p) => productBrand.get(p.id) === b && (!f.products.length || f.products.includes(p.id))).map((p) => {
    const c = cur.get(p.id); const o = old.get(p.id);
    const stock = p.variants.some((v) => v.stock === null) ? null : p.variants.reduce((s, v) => s + (v.stock ?? 0), 0);
    return { id: p.id, name: p.name, imageUrl: p.imageUrl, published: p.published, variants: p.variants.length,
      minPrice: Math.min(...p.variants.map((v) => v.price)), maxPrice: Math.max(...p.variants.map((v) => v.price)), stock,
      revenue: c?.revenue ?? 0, units: c?.units ?? 0, orders: c?.orders.size ?? 0, avgPrice: c?.units ? c.revenue / c.units : 0,
      share: total ? (c?.revenue ?? 0) / total : 0, previousRevenue: o?.revenue ?? 0, previousUnits: o?.units ?? 0 };
  }).sort((a, b2) => b2.revenue - a.revenue || b2.units - a.units);
}
function geo(b: number, f: F) {
  const m = new Map<string, { province: string; revenue: number; units: number; orders: Set<number> }>();
  for (const r of select(b, f)) {
    const x = m.get(r.o.province) ?? { province: r.o.province, revenue: 0, units: 0, orders: new Set<number>() };
    x.revenue += r.net; x.units += r.quantity; x.orders.add(r.o.id); m.set(r.o.province, x);
  }
  return [...m.values()].map((x) => ({ province: x.province, revenue: x.revenue, units: x.units, orders: x.orders.size })).sort((a, c) => c.revenue - a.revenue);
}
function heatmap(b: number, f: F) {
  const m = new Map<string, { dow: number; hour: number; orders: Set<number>; revenue: number }>();
  for (const r of select(b, f)) {
    const d = new Date(r.local); const dow = ((d.getUTCDay() + 6) % 7) + 1; const hour = d.getUTCHours(); const k = `${dow}-${hour}`;
    const x = m.get(k) ?? { dow, hour, orders: new Set<number>(), revenue: 0 };
    x.orders.add(r.o.id); x.revenue += r.net; m.set(k, x);
  }
  return [...m.values()].map((x) => ({ dow: x.dow, hour: x.hour, orders: x.orders.size, revenue: x.revenue }));
}
function stock(b: number) {
  const brand = brands.find((x) => x.id === b)!;
  const from = addDays(today, -29);
  const sold = new Map<number, number>();
  for (const r of rows) if (r.brandId === b && r.local.slice(0, 10) >= from && statusOk(r.o, 'confirmed')) sold.set(r.variantId, (sold.get(r.variantId) ?? 0) + r.quantity);
  const list = data.products.filter((p) => productBrand.get(p.id) === b).flatMap((p) => p.variants.map((v) => {
    const u = sold.get(v.id) ?? 0; const vel = u / 30; const dos = v.stock === null ? null : vel > 0 ? v.stock / vel : null;
    let level: 'unlimited' | 'out' | 'low' | 'ok' = 'ok';
    if (v.stock === null) level = 'unlimited'; else if (v.stock <= 0) level = 'out'; else if (v.stock <= brand.lowStockThreshold || (dos !== null && dos < 14)) level = 'low';
    return { productId: p.id, productName: p.name, imageUrl: p.imageUrl, variantId: v.id, variant: v.label, sku: v.sku, price: v.price, stock: v.stock,
      unitsLast30: u, velocityPerDay: vel, daysOfStock: dos, level };
  }));
  return { threshold: brand.lowStockThreshold, rows: list };
}
const customerOf = (b: number, o: DemoOrder) => {
  const c = buyers.get(o.customerId);
  return c && brands.find((x) => x.id === b)!.customersContact && statusOk(o, 'confirmed') ? { name: c.name, email: c.email, phone: c.phone } : null;
};
function sales(b: number, f: F, page: number, pageSize: number) {
  const byOrder = new Map<number, Row[]>();
  for (const r of select(b, f)) byOrder.set(r.o.id, [...(byOrder.get(r.o.id) ?? []), r]);
  const all = [...byOrder.values()].sort((a, c) => c[0].o.createdAt.localeCompare(a[0].o.createdAt));
  return { page, pageSize, total: all.length, rows: all.slice((page - 1) * pageSize, page * pageSize).map((rs) => {
    const o = rs[0].o;
    return { orderNumber: o.number, date: o.createdAt, status: o.status, paymentStatus: o.paymentStatus, province: o.province, city: o.city, coupons: o.coupons, customer: customerOf(b, o),
      items: rs.map((r) => ({ productId: r.productId, name: r.name, variant: r.variant, sku: r.sku, quantity: r.quantity, unitPrice: r.unitPrice, discount: r.discount, net: r.net })),
      units: rs.reduce((s, r) => s + r.quantity, 0), gross: rs.reduce((s, r) => s + r.gross, 0), discount: rs.reduce((s, r) => s + r.discount, 0), net: rs.reduce((s, r) => s + r.net, 0) };
  }) };
}
// ---------- Gastos ----------

let fees: costs.CostSettings = DEMO_FEES;
/** Igual que en el backend: solo pedidos pagados, y de cada uno la parte que corresponde a la marca. */
function costOrders(b: number, f: F): costs.CostOrder[] {
  const byOrder = new Map<number, Row[]>();
  for (const r of select(b, { ...f, status: 'confirmed' })) byOrder.set(r.o.id, [...(byOrder.get(r.o.id) ?? []), r]);
  return [...byOrder.values()].map((rs) => {
    const o = rs[0].o; const gross = rs.reduce((s, r) => s + r.gross, 0);
    return { date: rs[0].local.slice(0, 10), gross, discount: rs.reduce((s, r) => s + r.discount, 0), share: gross / o.subtotal, total: o.total,
      shippingOwner: o.shippingOwner, shippingCustomer: o.shipping, pickup: false, provider: o.provider, method: o.method, installments: o.installments, storefront: 'store' };
  });
}
function costsRoute(b: number, f: F, g?: string) {
  if (session!.role !== 'admin' && !brands.find((x) => x.id === b)!.showCosts) throw new ApiError(403, 'El detalle de gastos no está activado para tu marca. Pídelo a tu contacto en Paradise.');
  return costs.costsOverview(costOrders(b, f), costOrders(b, { ...f, ...prevPeriod(f.from, f.to) }), fees, f, (g || autoG(f)) as costs.Granularity);
}
function feesRoute() {
  const paidOrders = data.orders.filter((o) => statusOk(o, 'confirmed'));
  return { ...fees, shipping: { orders: paidOrders.length, reported: paidOrders.filter((o) => o.shippingOwner).length },
    rates: fees.rates.map((r) => { const os = paidOrders.filter((o) => o.provider === r.provider && (o.method ?? '') === r.method); return { ...r, orders: os.length, lastOrder: os[os.length - 1]?.createdAt ?? null }; }).sort((a, c) => c.orders - a.orders) };
}

// ---------- Clientes ----------

const buyers = new Map(data.customers.map((c) => [c.id, c]));
/** Código por marca, como en el backend (aquí basta un hash sencillo: los clientes son inventados). */
const codeOf = (b: number, id: number) => {
  let h = 2166136261;
  for (const ch of `${b}:${id}:demo`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0).toString(16).padStart(8, '0') + (id % 256).toString(16).padStart(2, '0')).toUpperCase();
};
const paid = rows.filter((r) => statusOk(r.o, 'confirmed'));
const brandCustomers = (b: number) => core.buildCustomers(paid.filter((r) => r.brandId === b).map((r) => ({
  customer: codeOf(b, r.o.customerId), orderId: r.o.id, orderNumber: r.o.number, at: r.o.createdAt, date: r.local.slice(0, 10), productId: r.productId,
  product: r.name, variant: r.variant, quantity: r.quantity, net: r.net, province: r.o.province, city: r.o.city })));
const storeFirst = (b: number) => {
  const m = new Map<string, string>();
  for (const r of paid) { const k = codeOf(b, r.o.customerId); const d = r.local.slice(0, 10); if (d < (m.get(k) ?? '9')) m.set(k, d); }
  return m;
};
const contactsOf = (b: number) => (brands.find((x) => x.id === b)!.customersContact
  ? new Map(data.customers.map((c) => [codeOf(b, c.id), { name: c.name, email: c.email, phone: c.phone, acceptsMarketing: c.acceptsMarketing }])) : null);
function customersRoute(b: number, f: F, p: P, sub: string) {
  if (session!.role !== 'admin' && !brands.find((x) => x.id === b)!.customersPanel) throw new ApiError(403, 'El panel de clientes no está activado para tu marca. Pídelo a tu contacto en Paradise.');
  const all = brandCustomers(b); const contacts = contactsOf(b);
  if (sub === '/customers/overview') {
    const orders = new Set(paid.filter((r) => r.brandId === b).map((r) => r.o.id)).size;
    return { ...core.customersOverview(all, f, prevPeriod(f.from, f.to), storeFirst(b), today, p.granularity || undefined), coverage: { orders, identified: orders } };
  }
  if (sub === '/customers') {
    const page = Number(p.page) || 1; const size = Number(p.pageSize) || 25;
    const list = core.listCustomers(all, f, { scope: p.scope || 'period', kind: p.kind || 'all', segment: p.segment || undefined, due: p.due === '1', q: p.q, sort: p.sort || 'recent' }, today, contacts);
    return { page, pageSize: size, total: list.length, contact: contacts !== null, rows: list.slice((page - 1) * size, page * size) };
  }
  const code = sub.split('/')[2]; const d = core.customerDetail(all, code, today, contacts?.get(code) ?? null);
  if (!d) throw new ApiError(404, 'Cliente no encontrado');
  return { ...d, contactAllowed: contacts !== null };
}

const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(n);
const DOW = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
function insights(b: number, f: F) {
  const cur = totals(b, f); const old = totals(b, { ...f, ...prevPeriod(f.from, f.to) }); const prods = products(b, f);
  const out: any[] = [];
  if (!cur.revenue) out.push({ tone: 'neutral', title: 'Sin ventas en este período', detail: 'Prueba un rango de fechas más amplio.' });
  else if (old.revenue) {
    const g = (cur.revenue - old.revenue) / old.revenue;
    out.push({ tone: g >= 0 ? 'positive' : 'negative', title: `Ventas ${g >= 0 ? 'arriba' : 'abajo'} ${Math.abs(g * 100).toFixed(0)}% vs. período anterior`, detail: `${money(cur.revenue)} contra ${money(old.revenue)} en los ${days(f.from, f.to)} días previos.` });
  }
  const top = prods.find((p) => p.revenue > 0);
  if (top) out.push({ tone: 'neutral', title: `${top.name} lidera`, detail: `${(top.share * 100).toFixed(0)}% de tus ventas (${top.units} unidades).` });
  const mv = prods.filter((p) => p.previousRevenue > 0 && p.revenue > 0).map((p) => ({ p, d: (p.revenue - p.previousRevenue) / p.previousRevenue })).sort((a, c) => c.d - a.d)[0];
  if (mv && mv.d > 0.2) out.push({ tone: 'positive', title: `${mv.p.name} acelera`, detail: `+${(mv.d * 100).toFixed(0)}% en ventas frente al período anterior.` });
  const dows = new Map<number, number>(); for (const c of heatmap(b, f)) dows.set(c.dow, (dows.get(c.dow) ?? 0) + c.revenue);
  const best = [...dows.entries()].sort((a, c) => c[1] - a[1])[0];
  if (best && cur.orders >= 5) out.push({ tone: 'neutral', title: `El ${DOW[best[0]]} es tu mejor día`, detail: 'Buen momento para lanzar promociones o contenido.' });
  const g0 = geo(b, f)[0]; if (g0 && cur.revenue) out.push({ tone: 'neutral', title: `${g0.province} es tu estado #1`, detail: `${((g0.revenue / cur.revenue) * 100).toFixed(0)}% de la venta neta.` });
  const low = stock(b).rows.filter((r) => r.level === 'low' || r.level === 'out');
  if (low.length) out.push({ tone: 'warning', title: `${low.length} variante(s) con stock bajo o agotado`, detail: low.slice(0, 2).map((r) => r.productName).join(', ') });
  return out;
}

function brandFor(p: P) {
  if (!session) throw new ApiError(401, 'No autenticado');
  if (session.role === 'brand') return session.brandId!;
  return Number(p.brandId) || brands.find((b) => b.active)!.id;
}

export async function demoRequest<T>(method: string, path: string, p: P, body: any): Promise<T> {
  await new Promise((r) => setTimeout(r, 120));
  const r = route(method, path, p, body);
  return JSON.parse(JSON.stringify(r)) as T;
}

function route(method: string, path: string, p: P, body: any): unknown {
  if (path === '/auth/login') {
    const u = users.find((x) => x.email === String(body?.email).toLowerCase() && x.active);
    if (!u || body?.password !== 'demo12345a') throw new ApiError(401, 'Email o contraseña incorrectos');
    session = u; return { ok: true };
  }
  if (path === '/auth/logout') { session = null; return { ok: true }; }
  if (!session) throw new ApiError(401, 'No autenticado');
  if (path === '/auth/me' && method === 'GET') {
    const b = session.brandId ? brands.find((x) => x.id === session!.brandId)! : null;
    return { user: { id: session.id, email: session.email, name: session.name, role: session.role, brandId: session.brandId, mustChangePassword: false },
      brand: b ? { id: b.id, name: b.name, slug: b.slug, logoUrl: b.logoUrl, customersPanel: b.customersPanel, customersContact: b.customersContact, showCosts: b.showCosts } : null };
  }
  if (path === '/auth/me') { session.name = body.name; return { ok: true }; }
  if (path === '/auth/me/password') {
    if (body.current !== 'demo12345a') throw new ApiError(400, 'La contraseña actual no es correcta');
    return { ok: true };
  }
  if (path.startsWith('/dashboard')) {
    const b = brandFor(p); const f = filters(p); const sub = path.replace('/dashboard', '');
    if (sub === '/brand') {
      const br = brands.find((x) => x.id === b)!; const ps = data.products.filter((x) => productBrand.get(x.id) === b);
      const first = rows.find((r) => r.brandId === b);
      return { ...br, commissionRate: br.showPayout || session.role === 'admin' ? br.commissionRate : null, products: ps.length,
        publishedProducts: ps.filter((x) => x.published).length, partnerSince: ps.map((x) => x.createdAt).sort()[0] ?? null,
        firstSale: first?.o.createdAt ?? null, today };
    }
    if (sub === '/summary') {
      const br = brands.find((x) => x.id === b)!; const cur = totals(b, f); const pp = prevPeriod(f.from, f.to);
      const ms = `${today.slice(0, 8)}01`; const mtd = totals(b, { from: ms, to: today, status: 'confirmed', products: [] }).revenue;
      const [y, m] = today.split('-').map(Number); const dim = new Date(Date.UTC(y, m, 0)).getUTCDate(); const el = Number(today.slice(8));
      return { period: { from: f.from, to: f.to, days: days(f.from, f.to) }, previousPeriod: pp, current: cur, previous: totals(b, { ...f, ...pp }),
        byStatus: Object.fromEntries(['confirmed', 'pending', 'cancelled'].map((s) => { const t = totals(b, { ...f, status: s }); return [s, { orders: t.orders, revenue: t.revenue, units: t.units }]; })),
        payout: br.showPayout && br.commissionRate !== null ? { commissionRate: br.commissionRate, commission: cur.revenue * br.commissionRate, payout: cur.revenue * (1 - br.commissionRate) } : null,
        goal: br.monthlyGoal ? { goal: br.monthlyGoal, monthToDate: mtd, progress: mtd / br.monthlyGoal, projected: (mtd / el) * dim, daysLeft: dim - el } : null,
        lastSync: new Date(Date.now() - 4 * 60000).toISOString() };
    }
    if (sub === '/timeseries') return tsWithPrev(b, f, p.granularity);
    if (sub === '/products') return products(b, f);
    if (sub.startsWith('/products/')) {
      const id = Number(sub.split('/')[2]); const prod = data.products.find((x) => x.id === id && productBrand.get(x.id) === b);
      if (!prod) throw new ApiError(404, 'Producto no encontrado');
      const pf = { ...f, products: [id] }; const vm = new Map<number, { units: number; revenue: number }>();
      for (const r of select(b, pf)) { const x = vm.get(r.variantId) ?? { units: 0, revenue: 0 }; x.units += r.quantity; x.revenue += r.net; vm.set(r.variantId, x); }
      const ids = new Set(select(b, pf).map((r) => r.o.id)); const co = new Map<number, Set<number>>();
      for (const r of rows) if (ids.has(r.o.id) && r.productId !== id && r.brandId === b) co.set(r.productId, (co.get(r.productId) ?? new Set()).add(r.o.id));
      const last30 = totals(b, { from: addDays(today, -29), to: today, status: 'confirmed', products: [id] }).units;
      const st = prod.variants.some((v) => v.stock === null) ? null : prod.variants.reduce((s, v) => s + (v.stock ?? 0), 0);
      const vel = last30 / 30;
      return { product: { id, name: prod.name, imageUrl: prod.imageUrl, published: prod.published, createdAt: prod.createdAt },
        current: totals(b, pf), previous: totals(b, { ...pf, ...prevPeriod(f.from, f.to) }), series: tsWithPrev(b, pf),
        variants: prod.variants.map((v) => ({ id: v.id, label: v.label, sku: v.sku, price: v.price, promotional_price: null, stock: v.stock, units: vm.get(v.id)?.units ?? 0, revenue: vm.get(v.id)?.revenue ?? 0 })).sort((a, c) => c.units - a.units),
        provinces: geo(b, pf).slice(0, 8).map((g) => ({ province: g.province, units: g.units, revenue: g.revenue })),
        coPurchase: [...co.entries()].map(([pid, s]) => ({ id: pid, name: data.products.find((x) => x.id === pid)!.name, orders: s.size })).sort((a, c) => c.orders - a.orders).slice(0, 5),
        stock: { total: st, unitsLast30: last30, velocityPerDay: vel, daysOfStock: st !== null && vel > 0 ? st / vel : null } };
    }
    if (sub === '/costs') return costsRoute(b, f, p.granularity);
    if (sub.startsWith('/customers')) return customersRoute(b, f, p, sub);
    if (sub === '/geo') return geo(b, f);
    if (sub === '/heatmap') return heatmap(b, f);
    if (sub === '/sales') return sales(b, f, Number(p.page) || 1, Number(p.pageSize) || 25);
    if (sub === '/stock') return stock(b);
    if (sub === '/insights') return insights(b, f);
    if (sub === '/provinces') return [...new Set(rows.filter((r) => r.brandId === b).map((r) => r.o.province))].sort();
  }
  if (path.startsWith('/admin')) {
    if (session.role !== 'admin') throw new ApiError(403, 'Solo para administradores de Paradise');
    if (path === '/admin/brands' && method === 'GET') return brands.map((b) => ({ ...b, products: data.products.filter((x) => productBrand.get(x.id) === b.id).length, users: users.filter((u) => u.brandId === b.id).length }));
    if (path === '/admin/brands/unassigned') return { brands: [], productsWithoutBrand: 0 };
    if (path === '/admin/brands' && method === 'POST') { const nb = { ...body, id: brands.length + 1, slug: String(body.name).toLowerCase().replace(/\W+/g, '-'), active: true }; brands.push(nb); return nb; }
    if (path.startsWith('/admin/brands/')) { const b = brands.find((x) => x.id === Number(path.split('/')[3]))!; Object.assign(b, body); return b; }
    if (path === '/admin/fees') { if (method === 'PUT') fees = body; return feesRoute(); }
    if (path === '/admin/users' && method === 'GET') return users;
    if (path === '/admin/users' && method === 'POST') {
      if (users.some((u) => u.email === body.email)) throw new ApiError(409, 'Ya existe un usuario con ese email');
      const u: AdminUser = { id: users.length + 1, email: body.email, name: body.name, role: body.role, brandId: body.brandId ?? null,
        brandName: brands.find((b) => b.id === body.brandId)?.name ?? null, active: true, mustChangePassword: true, lastLoginAt: null, createdAt: new Date().toISOString() };
      users.push(u); return { user: u, temporaryPassword: 'Demo-' + Math.random().toString(36).slice(2, 8) + '7a' };
    }
    if (path.endsWith('/reset-password')) return { temporaryPassword: 'Demo-' + Math.random().toString(36).slice(2, 8) + '7a' };
    if (path.startsWith('/admin/users/')) { const u = users.find((x) => x.id === Number(path.split('/')[3]))!; Object.assign(u, body); return u; }
    if (path === '/admin/sync/status') return { connected: true, lastRun: { at: new Date(Date.now() - 4 * 60000).toISOString(), mode: 'incremental', products: data.products.length, orders: 3, error: null },
      counts: { orders: data.orders.length, products: data.products.length, last_order: data.orders[data.orders.length - 1].createdAt }, webhooks: { pending: 0, last24h: 14, last_received: new Date(Date.now() - 50 * 60000).toISOString() }, webhooksEnabled: true, syncIntervalMinutes: 15,
      customers: { paid: new Set(paid.map((r) => r.o.id)).size, identified: new Set(paid.map((r) => r.o.id)).size, customers: new Set(paid.map((r) => r.o.customerId)).size,
        contacts: new Set(paid.filter((r) => brands.find((b) => b.id === r.brandId)?.customersContact).map((r) => r.o.customerId)).size, loading: false } };
    if (path === '/admin/sync/run') return { started: true };
    if (path === '/admin/sync/webhooks') return { url: 'https://dashboard.paradisemx.shop/webhooks/tiendanube', created: [], existing: ['order/created', 'order/paid'] };
  }
  throw new ApiError(404, 'No encontrado');
}
