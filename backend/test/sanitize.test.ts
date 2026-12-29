import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { orderDiscount, sanitizeOrder, sanitizeProduct, shippingOwnerCost } from '../src/tiendanube/sanitize.js';
import { validHmac } from '../src/routes/webhooks.js';

const rawOrder = {
  id: 2159244580, number: 618, status: 'open', payment_status: 'paid', currency: 'MXN',
  created_at: '2026-12-21T15:06:28+0000', completed_at: { date: '2026-12-21 15:06:28.000000', timezone: 'UTC' },
  subtotal: '1150.00', discount: '0.00', shipping_cost_customer: '149.00', total: '1184.00',
  contact_email: 'cliente@example.com', contact_phone: '+5255', contact_name: 'Cliente Real', contact_identification: 'XAXX010101000',
  customer: { id: 1, name: 'Cliente Real', email: 'cliente@example.com', phone: '+5255' },
  shipping_address: { name: 'Cliente Real', address: 'Calle 1', number: '23', zipcode: '01000', city: 'Ciudad de México', province: 'Ciudad de México', phone: '+5255' },
  billing_name: 'Cliente Real', billing_address: 'Calle 1', note: 'tocar el timbre', client_details: { browser_ip: '1.2.3.4' },
  coupon: [{ code: 'WEFLOW15' }],
  products: [
    { id: 1, product_id: 10, variant_id: 100, name: 'Desodorante', price: '225.00', quantity: '2', sku: 'A', variant_values: ['Mango', '60ml'] },
    { id: 2, product_id: 20, variant_id: 200, name: 'Aceite', price: '700.00', quantity: '1', sku: null, variant_values: [] },
  ],
};

describe('sanitizeOrder', () => {
  it('no conserva ningún dato personal del cliente', () => {
    const { order, items } = sanitizeOrder(rawOrder);
    const dump = JSON.stringify({ order, items });
    for (const pii of ['Cliente Real', 'cliente@example.com', '+5255', 'Calle 1', '01000', 'XAXX010101000', 'timbre', '1.2.3.4']) {
      expect(dump).not.toContain(pii);
    }
    expect(order.shipping_province).toBe('Ciudad de México');
    expect(order.coupon_codes).toEqual(['WEFLOW15']);
  });

  it('calcula el descuento sin el envío y lo prorratea por línea', () => {
    // 1150 + 149 - 1184 = 115 de descuento (10%)
    expect(orderDiscount(rawOrder)).toBe(115);
    const { items } = sanitizeOrder(rawOrder);
    expect(items[0]).toMatchObject({ gross: 450, discount: 45, net: 405, variant_label: 'Mango · 60ml' });
    expect(items[1]).toMatchObject({ gross: 700, discount: 70, net: 630 });
    expect(items.reduce((s, i) => s + i.discount, 0)).toBeCloseTo(115, 2);
  });

  it('sin costo de envío usa los campos de descuento', () => {
    expect(orderDiscount({ subtotal: '6000.00', discount: '600.00', total: '5400.00' })).toBe(600);
    // Cupón y medio de pago por separado, más una promoción; sin contar dos veces.
    expect(orderDiscount({
      subtotal: '1000.00', discount: '150.00', discount_coupon: '100.00', discount_gateway: '50.00',
      promotional_discount: { total_discount_amount: '20.00' }, total: '830.00',
    })).toBe(170);
  });
});

describe('datos para los gastos', () => {
  it('lee el costo del envío del pedido o de sus paquetes', () => {
    expect(shippingOwnerCost({ shipping_cost_owner: '128.50' })).toBe(128.5);
    const pack = (value: number | null) => ({ shipping: { merchant_cost: { value, currency: 'MXN' } }, recipient: { name: 'Cliente Real' } });
    expect(shippingOwnerCost({ fulfillments: [pack(100), pack(28.5)] })).toBe(128.5);
    expect(shippingOwnerCost({ shipping_cost_owner: '0.00', fulfillment_orders: [pack(90)] })).toBe(90);
    // Sin aggregates solo llegan los ids de los paquetes.
    expect(shippingOwnerCost({ fulfillments: [{ id: '01H' }] })).toBeNull();
    expect(shippingOwnerCost({})).toBeNull();
  });

  it('identifica el medio de pago sin guardar datos de la tarjeta ni del destinatario', () => {
    const { order } = sanitizeOrder({
      ...rawOrder, gateway: 'a1b2', gateway_name: 'Pago Nube', storefront: 'store', shipping_pickup_type: 'ship',
      payment_details: { method: 'credit_card', credit_card_company: 'visa', installments: '3' },
      fulfillments: [{ recipient: { name: 'Cliente Real' }, shipping: { merchant_cost: { value: 120 } } }],
    });
    expect(order).toMatchObject({ payment_provider: 'Pago Nube', payment_method: 'credit_card', installments: 3, shipping_owner: 120, pickup: false });
    expect(JSON.stringify(order)).not.toMatch(/visa|Cliente Real/);
  });

  it('agrupa los pagos fuera de una pasarela como pago manual', () => {
    for (const o of [{ gateway: 'not-provided', gateway_name: '' }, { gateway: 'offline', gateway_name: 'Transferencia Bancaria' }, {}]) {
      expect(sanitizeOrder({ ...rawOrder, ...o }).order).toMatchObject({ payment_provider: 'Pago manual', payment_method: null });
    }
    expect(sanitizeOrder({ ...rawOrder, gateway_name: 'PayPal' }).order.payment_provider).toBe('PayPal');
  });

  it('solo cuenta como recolección cuando el cliente la eligió', () => {
    const pickup = (o: object) => sanitizeOrder({ ...rawOrder, ...o }).order.pickup;
    expect(pickup({ shipping_pickup_type: 'pickup', storefront: 'store' })).toBe(true);
    expect(pickup({ shipping_pickup_type: 'pickup', storefront: 'form' })).toBe(false);
    expect(pickup({ shipping_pickup_type: 'ship', storefront: 'store' })).toBe(false);
  });
});

describe('sanitizeProduct', () => {
  it('arma etiquetas de variante y lee nombres localizados', () => {
    const { product, variants } = sanitizeProduct({
      id: 5, name: { es: 'Desodorante natural' }, brand: ' We Flow ', handle: { es: 'desodorante' }, published: true,
      images: [{ src: 'https://img/x.jpg' }], attributes: [{ es: 'Aroma' }, { es: 'Tamaño' }],
      variants: [{ id: 50, values: [{ es: 'Mango' }, { es: '60ml' }], price: '225.00', promotional_price: null, stock: 7, sku: 'S1' }],
    });
    expect(product).toMatchObject({ name: 'Desodorante natural', brand_raw: 'We Flow', image_url: 'https://img/x.jpg' });
    expect(variants[0]).toMatchObject({ label: 'Aroma: Mango · Tamaño: 60ml', price: 225, stock: 7 });
  });
});

describe('firma de webhooks', () => {
  it('acepta solo la firma HMAC-SHA256 correcta', () => {
    const body = Buffer.from('{"store_id":1,"event":"order/paid","id":9}');
    const sig = createHmac('sha256', 'secreto').update(body).digest('hex');
    expect(validHmac(body, sig, 'secreto')).toBe(true);
    expect(validHmac(body, sig, 'otro')).toBe(false);
    expect(validHmac(body, undefined, 'secreto')).toBe(false);
  });
});
