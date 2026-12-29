/**
 * Transforma las respuestas de la API de Tienda Nube en filas para la base.
 * Es una LISTA BLANCA: solo se copian los campos necesarios para el dashboard.
 * Cualquier dato del cliente final (nombre, email, teléfono, dirección, documento,
 * notas, IP) se descarta aquí. La única excepción vive aparte, en customer.ts: nombre,
 * correo y teléfono para las marcas a las que Paradise les dio ese permiso.
 */

import { MANUAL_PROVIDER } from '../services/costs-core.js';

type Localized = string | Record<string, string> | null | undefined;

export function pickLocale(v: Localized, prefer = ['es', 'es_MX', 'pt', 'en']): string | null {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  for (const k of prefer) if (v[k]) return v[k];
  const first = Object.values(v).find(Boolean);
  return first ?? null;
}

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '0'));
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : num(v));
const round2 = (n: number) => Math.round(n * 100) / 100;
const dateOrNull = (v: any): string | null => {
  if (!v) return null;
  if (typeof v === 'object' && v.date) return new Date(v.date.replace(' ', 'T') + 'Z').toISOString();
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export interface ProductRow {
  id: number;
  name: string;
  brand_raw: string | null;
  handle: string | null;
  image_url: string | null;
  published: boolean | null;
  tn_created_at: string | null;
  tn_updated_at: string | null;
}
export interface VariantRow {
  id: number;
  product_id: number;
  label: string | null;
  sku: string | null;
  price: number | null;
  promotional_price: number | null;
  stock: number | null;
}

export function sanitizeProduct(p: any): { product: ProductRow; variants: VariantRow[] } {
  const attributes: string[] = (p.attributes ?? []).map((a: Localized) => pickLocale(a) ?? '');
  const product: ProductRow = {
    id: Number(p.id),
    name: pickLocale(p.name) ?? `Producto ${p.id}`,
    brand_raw: typeof p.brand === 'string' && p.brand.trim() ? p.brand.trim() : null,
    handle: pickLocale(p.handle),
    image_url: p.images?.[0]?.src ?? null,
    published: typeof p.published === 'boolean' ? p.published : null,
    tn_created_at: dateOrNull(p.created_at),
    tn_updated_at: dateOrNull(p.updated_at),
  };
  const variants: VariantRow[] = (p.variants ?? []).map((v: any) => {
    const values: string[] = (v.values ?? []).map((x: Localized) => pickLocale(x) ?? '');
    const label = values.length
      ? values.map((val, i) => (attributes[i] ? `${attributes[i]}: ${val}` : val)).join(' · ')
      : null;
    return {
      id: Number(v.id),
      product_id: Number(p.id),
      label,
      sku: v.sku || null,
      price: numOrNull(v.price),
      promotional_price: numOrNull(v.promotional_price) || null,
      stock: v.stock === null || v.stock === undefined || v.stock === '' ? null : Math.trunc(num(v.stock)),
    };
  });
  return { product, variants };
}

export interface OrderRow {
  id: number;
  number: number;
  status: string;
  payment_status: string;
  currency: string;
  created_at: string;
  paid_at: string | null;
  cancelled_at: string | null;
  subtotal: number;
  discount_total: number;
  shipping_customer: number | null;
  shipping_owner: number | null;
  pickup: boolean;
  payment_provider: string | null;
  payment_method: string | null;
  installments: number | null;
  total: number;
  shipping_province: string | null;
  shipping_city: string | null;
  storefront: string | null;
  coupon_codes: string[];
  tn_updated_at: string | null;
}
export interface OrderItemRow {
  id: number;
  order_id: number;
  product_id: number | null;
  variant_id: number | null;
  name: string;
  variant_label: string | null;
  sku: string | null;
  unit_price: number;
  quantity: number;
  gross: number;
  discount: number;
  net: number;
}

function variantLabel(item: any): string | null {
  const vv = item.variant_values;
  if (!Array.isArray(vv) || vv.length === 0) return null;
  return vv
    .map((x: any) => (typeof x === 'string' ? x : x?.name && x?.value ? `${x.name}: ${x.value}` : pickLocale(x?.value ?? x)))
    .filter(Boolean)
    .join(' · ');
}

/** Descuento total del pedido (cupón + medio de pago + promociones), sin contar el envío. */
export function orderDiscount(o: any): number {
  const subtotal = num(o.subtotal);
  const total = num(o.total);
  let d: number;
  if (o.shipping_cost_customer !== undefined && o.shipping_cost_customer !== null) {
    // Lo más fiable: lo que faltó pagar respecto a productos + envío.
    d = subtotal + num(o.shipping_cost_customer) - total;
  } else {
    // Sin el costo de envío: descuento del pedido (cupón + medio de pago) más el de promociones.
    const base = Math.max(num(o.discount), num(o.discount_coupon) + num(o.discount_gateway));
    d = base + num(o.promotional_discount?.total_discount_amount);
  }
  return Math.min(Math.max(round2(d), 0), subtotal);
}

/**
 * Costo del envío para la tienda. Según la versión de la API viene en el pedido (shipping_cost_owner) o en
 * sus paquetes (merchant_cost, con aggregates=fulfillment_orders). NULL = no lo informó en ningún lado.
 */
export function shippingOwnerCost(o: any): number | null {
  const direct = numOrNull(o.shipping_cost_owner);
  if (direct) return direct;
  const packages = [o.fulfillments, o.fulfillment_orders].find((x) => Array.isArray(x) && x.length) ?? [];
  const costs = packages.map((p: any) => numOrNull(p?.shipping?.merchant_cost?.value)).filter((n: number | null) => n !== null);
  return costs.length ? round2(costs.reduce((s: number, n: number) => s + n, 0)) : direct;
}

/** Recolección en un punto físico. En pedidos cargados a mano o por API ese tipo es solo el valor por defecto. */
function isPickup(o: any): boolean {
  if (o.shipping === 'pickup-point' || o.storefront === 'pos') return true;
  return o.shipping_pickup_type === 'pickup' && !['form', 'api'].includes(o.storefront);
}

/** Medio de pago del pedido: qué pasarela y con qué método. Sin datos de la tarjeta ni del comprador. */
function payment(o: any) {
  const gateway = String(o.gateway ?? '').trim();
  const name = String(o.gateway_name ?? '').replace(/\s+/g, ' ').trim();
  const known = (v: string) => (v && v !== 'not-provided' ? v : '');
  if (['', 'offline', 'internal', 'not-provided'].includes(gateway) && (gateway || !known(name))) {
    return { payment_provider: MANUAL_PROVIDER, payment_method: null, installments: null };
  }
  const method = known(String(o.payment_details?.method ?? '').trim()).slice(0, 60);
  const installments = Math.trunc(num(o.payment_details?.installments));
  return { payment_provider: (known(name) || gateway).slice(0, 120), payment_method: method || null, installments: installments > 0 ? installments : null };
}

export function sanitizeOrder(o: any): { order: OrderRow; items: OrderItemRow[] } {
  const ship = o.shipping_address ?? {};
  const discount = orderDiscount(o);
  const rawItems: any[] = o.products ?? [];
  const items: OrderItemRow[] = rawItems.map((it) => {
    const unit = num(it.price);
    const qty = Math.trunc(num(it.quantity)) || 0;
    const gross = round2(unit * qty);
    return {
      id: Number(it.id),
      order_id: Number(o.id),
      product_id: it.product_id ? Number(it.product_id) : null,
      variant_id: it.variant_id ? Number(it.variant_id) : null,
      name: pickLocale(it.name) ?? 'Producto',
      variant_label: variantLabel(it),
      sku: it.sku || null,
      unit_price: unit,
      quantity: qty,
      gross,
      discount: 0,
      net: gross,
    };
  });
  // Prorrateo del descuento del pedido según el peso de cada línea.
  const sumGross = items.reduce((s, i) => s + i.gross, 0);
  if (discount > 0 && sumGross > 0) {
    let assigned = 0;
    items.forEach((i, idx) => {
      const share = idx === items.length - 1 ? round2(discount - assigned) : round2((discount * i.gross) / sumGross);
      assigned = round2(assigned + share);
      i.discount = Math.min(share, i.gross);
      i.net = round2(i.gross - i.discount);
    });
  }
  const coupons: string[] = Array.isArray(o.coupon)
    ? o.coupon.map((c: any) => (typeof c === 'string' ? c : c?.code)).filter(Boolean)
    : [];
  const order: OrderRow = {
    id: Number(o.id),
    number: Number(o.number),
    status: String(o.status ?? 'open'),
    payment_status: String(o.payment_status ?? 'pending'),
    currency: String(o.currency ?? 'MXN'),
    created_at: dateOrNull(o.completed_at) ?? dateOrNull(o.created_at) ?? new Date().toISOString(),
    paid_at: dateOrNull(o.paid_at),
    cancelled_at: dateOrNull(o.cancelled_at),
    subtotal: num(o.subtotal),
    discount_total: discount,
    shipping_customer: numOrNull(o.shipping_cost_customer),
    shipping_owner: shippingOwnerCost(o),
    pickup: isPickup(o),
    ...payment(o),
    total: num(o.total),
    shipping_province: (ship.province || o.billing_province || null)?.toString().trim() || null,
    shipping_city: (ship.city || o.billing_city || null)?.toString().trim() || null,
    storefront: o.storefront ?? null,
    coupon_codes: coupons,
    tn_updated_at: dateOrNull(o.updated_at),
  };
  return { order, items };
}

/*
 * Los pedidos se piden completos, sin el parámetro `fields`: la API rechaza en ese filtro
 * campos que sí devuelve en la respuesta completa (como shipping_cost_customer, que hace falta
 * para calcular bien el descuento). sanitizeOrder copia solo los campos de arriba, sin datos
 * del cliente, y las pruebas lo verifican.
 */

/** Campos que se piden a la API para los productos. */
export const PRODUCT_FIELDS = [
  'id', 'name', 'brand', 'handle', 'images', 'published', 'created_at', 'updated_at', 'attributes', 'variants',
].join(',');
