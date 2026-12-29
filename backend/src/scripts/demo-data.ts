/**
 * Generador determinístico de datos de DEMOSTRACIÓN (no son ventas reales).
 * Lo usan el seed del backend y el modo demo del frontend.
 * Sin dependencias de Node para poder importarse también en el navegador.
 */

export interface DemoVariant { id: number; label: string | null; sku: string | null; price: number; stock: number | null }
export interface DemoProduct { id: number; name: string; brand: string; imageUrl: string | null; published: boolean; createdAt: string; variants: DemoVariant[] }
export interface DemoItem { id: number; productId: number; variantId: number; name: string; variantLabel: string | null; sku: string | null; unitPrice: number; quantity: number; gross: number; discount: number; net: number }
export interface DemoOrder { id: number; number: number; status: string; paymentStatus: string; createdAt: string; province: string; city: string; coupons: string[]; subtotal: number; discount: number; shipping: number; total: number; items: DemoItem[]; customerId: number;
  /** Costo del envío para la tienda (null = la tienda no lo informa) y medio de pago. */
  shippingOwner: number | null; provider: string; method: string | null; installments: number }
/** Persona inventada: correo en example.com y teléfono con ceros. */
export interface DemoCustomer { id: number; name: string; email: string; phone: string; acceptsMarketing: boolean; province: string; city: string }
/** Tarifas inventadas para la demo. */
export const DEMO_FEES = {
  vatRate: 0.16, shippingFallback: null as number | null,
  rates: [
    { provider: 'Pago Nube', method: 'credit_card', paymentRate: 0.034, paymentFixed: 3, platformRate: 0 },
    { provider: 'Pago Nube', method: 'debit_card', paymentRate: 0.034, paymentFixed: 3, platformRate: 0 },
    { provider: 'Kueski Pay', method: 'wire_transfer', paymentRate: 0.05, paymentFixed: 0, platformRate: 0.01 },
    { provider: 'PayPal', method: 'wallet', paymentRate: 0.04, paymentFixed: 4, platformRate: 0.01 },
  ],
};
export interface DemoData { products: DemoProduct[]; orders: DemoOrder[]; customers: DemoCustomer[] }

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STATES: [string, string, number][] = [
  ['Ciudad de México', 'Ciudad de México', 22], ['Estado de México', 'Naucalpan', 14], ['Jalisco', 'Guadalajara', 10],
  ['Nuevo León', 'Monterrey', 9], ['Puebla', 'Puebla', 5], ['Querétaro', 'Querétaro', 5], ['Guanajuato', 'León', 4],
  ['Veracruz', 'Xalapa', 4], ['Yucatán', 'Mérida', 3], ['Baja California', 'Tijuana', 3], ['Chihuahua', 'Chihuahua', 3],
  ['Sonora', 'Hermosillo', 3], ['Coahuila', 'Saltillo', 2], ['Michoacán', 'Morelia', 2], ['Quintana Roo', 'Cancún', 2],
  ['San Luis Potosí', 'San Luis Potosí', 2], ['Aguascalientes', 'Aguascalientes', 2], ['Morelos', 'Cuernavaca', 2],
  ['Tamaulipas', 'Tampico', 2], ['Sinaloa', 'Culiacán', 1],
];
const HOURS = [1, 1, 0.5, 0.3, 0.2, 0.3, 0.6, 1.2, 2, 2.6, 3, 3.4, 4, 4.2, 3.6, 3.2, 3, 3.2, 3.6, 4.2, 5, 5.4, 4.4, 2.4];

const PRODUCTS: DemoProduct[] = [
  { id: 379798554, name: 'Aceite multifuncional anticelulitis', brand: 'We Flow', imageUrl: null, published: true, createdAt: '2025-10-20T17:00:00Z',
    variants: [{ id: 1635477498, label: null, sku: 'WF-ACE-01', price: 625, stock: 38 }] },
  { id: 379820986, name: 'Gua sha de madera para drenaje linfático', brand: 'We Flow', imageUrl: null, published: true, createdAt: '2025-10-20T17:00:00Z',
    variants: [{ id: 1635539270, label: null, sku: 'WF-GSM-01', price: 549, stock: 22 }] },
  { id: 379833069, name: 'Cepillo corporal para células muertas', brand: 'We Flow', imageUrl: null, published: true, createdAt: '2025-10-21T17:00:00Z',
    variants: [{ id: 1635576193, label: null, sku: 'WF-CEP-01', price: 350, stock: 4 }] },
  { id: 379835710, name: 'Aceite capilar fortalecedor', brand: 'We Flow', imageUrl: null, published: true, createdAt: '2025-10-21T17:00:00Z',
    variants: [{ id: 1635580575, label: null, sku: 'WF-CAP-01', price: 550, stock: 61 }] },
  { id: 379990358, name: 'Guasha anticelulitis de jade', brand: 'We Flow', imageUrl: null, published: true, createdAt: '2025-10-22T17:00:00Z',
    variants: [{ id: 1636014191, label: null, sku: 'WF-JAD-01', price: 600, stock: 0 }] },
  { id: 330219312, name: 'Desodorante natural spray alumbre unisex', brand: 'Paradise', imageUrl: null, published: true, createdAt: '2024-03-01T17:00:00Z',
    variants: [
      { id: 1626657034, label: 'Aroma: Árbol de Té · Tamaño: 60ml', sku: 'PD-DES-AT', price: 225, stock: 140 },
      { id: 1626657036, label: 'Aroma: Mango · Tamaño: 60ml', sku: 'PD-DES-MA', price: 225, stock: 90 },
      { id: 1644043186, label: 'Aroma: Naranja · Tamaño: 60ml', sku: 'PD-DES-NA', price: 225, stock: 75 },
      { id: 1626657040, label: 'Aroma: Sport Men · Tamaño: 60ml', sku: 'PD-DES-SM', price: 225, stock: 60 },
    ] },
  { id: 330219327, name: 'Shampoo anticaída natural estimulante vegano 250ml', brand: 'Paradise', imageUrl: null, published: true, createdAt: '2024-03-01T17:00:00Z',
    variants: [{ id: 1469488429, label: null, sku: 'PD-SHA-01', price: 250, stock: 120 }] },
  { id: 330219331, name: 'Tónico capilar natural y estimulante vegano', brand: 'Paradise', imageUrl: null, published: true, createdAt: '2024-03-01T17:00:00Z',
    variants: [{ id: 1626650096, label: 'Tamaño: 30ml', sku: 'PD-TON-30', price: 149, stock: 80 }] },
];

/** Popularidad relativa de cada producto (We Flow + Paradise). */
const WEIGHT: Record<number, number> = {
  379798554: 5, 379820986: 3, 379833069: 2.2, 379835710: 2.6, 379990358: 1.6,
  330219312: 14, 330219327: 5, 330219331: 3,
};

const FIRST_NAMES = ['Valeria', 'Sofía', 'Regina', 'Camila', 'Ximena', 'Fernanda', 'Daniela', 'Mariana', 'Andrea', 'Renata', 'Paola', 'Lucía', 'Natalia', 'Jimena',
  'Diego', 'Emilio', 'Rodrigo', 'Santiago', 'Karla', 'Adriana', 'Montserrat', 'Elena', 'Julieta', 'Abril', 'Romina', 'Ivanna', 'Mateo', 'Alejandra'];
const LAST_NAMES = ['Aguilar', 'Bautista', 'Cárdenas', 'Domínguez', 'Escobedo', 'Fuentes', 'Galindo', 'Herrera', 'Ibarra', 'Juárez', 'Luna', 'Montes', 'Navarro',
  'Ochoa', 'Paredes', 'Quiroz', 'Robles', 'Salinas', 'Tapia', 'Urbina', 'Villegas', 'Zamora'];

/** Reparte los pedidos entre compradores inventados: unos compran una vez y otros vuelven a su ritmo. */
function assignCustomers(orders: DemoOrder[], products: DemoProduct[], seed: number): DemoCustomer[] {
  const rnd = mulberry32(seed);
  const brandOf = new Map(products.map((p) => [p.id, p.brand]));
  const customers: DemoCustomer[] = [];
  const state: { last: number; loyalty: number; brands: Set<string> }[] = [];
  for (const o of orders) {
    const at = Date.parse(o.createdAt);
    const brands = o.items.map((i) => brandOf.get(i.productId) ?? '');
    let idx = -1;
    if (state.length > 15 && rnd() < 0.42) {
      // Entre varios candidatos, vuelve quien está más cerca de cumplir unos 40 días y ya conoce la marca.
      let best = Infinity;
      for (let k = 0; k < 14; k++) {
        const c = Math.floor(rnd() * state.length);
        const days = (at - state[c].last) / 86400000;
        if (days < 5) continue;
        const score = Math.abs(days - 40) * (1.3 - state[c].loyalty) + (brands.some((b) => state[c].brands.has(b)) ? 0 : 60);
        if (score < best) { best = score; idx = c; }
      }
    }
    if (idx < 0) {
      idx = customers.length;
      const first = FIRST_NAMES[Math.floor(rnd() * FIRST_NAMES.length)];
      const last = LAST_NAMES[Math.floor(rnd() * LAST_NAMES.length)];
      const user = `${first}.${last}${idx + 1}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      customers.push({ id: 900000 + idx, name: `${first} ${last}`, email: `${user}@example.com`, phone: `+52 00 0000 ${String(idx + 1).padStart(4, '0')}`,
        acceptsMarketing: rnd() < 0.7, province: o.province, city: o.city });
      state.push({ last: at, loyalty: rnd(), brands: new Set() });
    }
    o.customerId = customers[idx].id;
    o.province = customers[idx].province;
    o.city = customers[idx].city;
    if (o.paymentStatus === 'paid') state[idx].last = at;
    for (const b of brands) state[idx].brands.add(b);
  }
  return customers;
}

/** Medio de pago y costo de la guía de cada pedido, con su propio azar para no alterar el resto de la demo. */
function assignCosts(orders: DemoOrder[], seed: number) {
  const rnd = mulberry32(seed);
  for (const o of orders) {
    const r = rnd();
    [o.provider, o.method] = r < 0.55 ? ['Pago Nube', 'credit_card'] : r < 0.8 ? ['Pago Nube', 'debit_card'] : r < 0.92 ? ['Kueski Pay', 'wire_transfer'] : ['PayPal', 'wallet'];
    o.installments = o.method === 'credit_card' && rnd() < 0.08 ? 3 : 1;
    o.shippingOwner = rnd() < 0.06 ? null : Math.round((112 + rnd() * 58) * 100) / 100;
  }
}

export function generateDemoData(today = new Date(), days = 400, seed = 20261221): DemoData {
  const rnd = mulberry32(seed);
  const pick = <T,>(arr: [T, number][]): T => {
    const total = arr.reduce((s, [, w]) => s + w, 0);
    let r = rnd() * total;
    for (const [v, w] of arr) { if ((r -= w) <= 0) return v; }
    return arr[arr.length - 1][0];
  };
  const products = PRODUCTS.map((p) => ({ ...p, variants: p.variants.map((v) => ({ ...v })) }));
  const orders: DemoOrder[] = [];
  let orderId = 2100000000;
  let number = 100;
  let itemId = 3700000000;
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  for (let d = days; d >= 0; d--) {
    const dayStart = end - d * 86400000;
    const date = new Date(dayStart);
    const progress = 1 - d / days; // crecimiento a lo largo del año
    const dow = date.getUTCDay();
    const month = date.getUTCMonth();
    let base = 2.2 + progress * 5.5;
    if (dow === 0 || dow === 1) base *= 1.25; // domingos y lunes más fuertes
    if (month === 10 && date.getUTCDate() >= 13 && date.getUTCDate() <= 20) base *= 2.4; // Buen Fin
    if (month === 11 && date.getUTCDate() <= 22) base *= 1.35; // temporada navideña
    if (month === 4 && date.getUTCDate() <= 12) base *= 1.4; // Día de las Madres
    const n = Math.max(0, Math.round(base + (rnd() - 0.5) * base * 0.9));
    for (let k = 0; k < n; k++) {
      const hour = pick(HOURS.map((w, h) => [h, w] as [number, number]));
      // Hora local de CDMX (UTC-6) -> UTC
      const created = new Date(dayStart + (hour + 6) * 3600000 + Math.floor(rnd() * 3600000));
      if (created.getTime() > today.getTime()) continue;
      const nItems = pick([[1, 55], [2, 30], [3, 11], [4, 4]] as [number, number][]);
      const chosen = new Set<number>();
      const items: DemoItem[] = [];
      for (let i = 0; i < nItems; i++) {
        const avail = products.filter((p) => !chosen.has(p.id) && Date.parse(p.createdAt) <= created.getTime());
        if (!avail.length) break;
        const p = pick(avail.map((x) => [x, WEIGHT[x.id] ?? 1] as [DemoProduct, number]));
        chosen.add(p.id);
        const v = p.variants[Math.floor(rnd() * p.variants.length)];
        const qty = pick([[1, 78], [2, 17], [3, 5]] as [number, number][]);
        items.push({ id: itemId++, productId: p.id, variantId: v.id, name: p.name, variantLabel: v.label, sku: v.sku,
          unitPrice: v.price, quantity: qty, gross: v.price * qty, discount: 0, net: v.price * qty });
      }
      if (!items.length) continue;
      const subtotal = items.reduce((s, i) => s + i.gross, 0);
      const hasCoupon = rnd() < 0.22;
      const coupon = hasCoupon ? pick([['BIENVENIDA10', 5], ['WEFLOW15', 3], ['BUENFIN20', month === 10 ? 8 : 0.1], ['PARADISE10', 3]] as [string, number][]) : null;
      const rate = coupon ? Number(coupon.replace(/\D/g, '')) / 100 : 0;
      const discount = Math.round(subtotal * rate * 100) / 100;
      let assigned = 0;
      items.forEach((it, idx) => {
        const share = idx === items.length - 1 ? Math.round((discount - assigned) * 100) / 100 : Math.round(discount * it.gross / subtotal * 100) / 100;
        assigned += share;
        it.discount = share;
        it.net = Math.round((it.gross - share) * 100) / 100;
      });
      const shipping = subtotal - discount >= 799 ? 0 : 149;
      const [province, city] = pick(STATES.map(([s, c, w]) => [[s, c], w] as [[string, string], number]));
      const r = rnd();
      const age = (today.getTime() - created.getTime()) / 86400000;
      let status = age > 6 ? 'closed' : 'open';
      let paymentStatus = 'paid';
      if (r < 0.04) { status = 'cancelled'; paymentStatus = r < 0.02 ? 'voided' : 'refunded'; }
      else if (r < 0.07 && age < 4) paymentStatus = 'pending';
      orders.push({
        id: orderId++, number: number++, status, paymentStatus, createdAt: created.toISOString(), province, city,
        coupons: coupon ? [coupon] : [], subtotal, discount, shipping, total: subtotal - discount + shipping, items, customerId: 0,
        shippingOwner: null, provider: '', method: null, installments: 1,
      });
    }
  }
  orders.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  orders.forEach((o, i) => { o.number = 100 + i; });
  assignCosts(orders, seed + 2);
  return { products, orders, customers: assignCustomers(orders, products, seed + 1) };
}
