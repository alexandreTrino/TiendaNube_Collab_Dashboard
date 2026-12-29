import { describe, expect, it } from 'vitest';
import { costsOverview, costSeries, costTotals, MANUAL_PROVIDER, type CostOrder, type CostSettings } from '../src/services/costs-core.js';

const order = (over: Partial<CostOrder> = {}): CostOrder => ({
  date: '2026-12-10', gross: 1000, discount: 100, share: 1, total: 900, shippingOwner: 130, shippingCustomer: 0, pickup: false,
  provider: 'Pago Nube', method: 'credit_card', installments: 1, storefront: 'store', ...over,
});
const settings = (over: Partial<CostSettings> = {}): CostSettings => ({
  vatRate: 0.16, shippingFallback: null,
  rates: [
    { provider: 'Pago Nube', method: 'credit_card', paymentRate: 0.03, paymentFixed: 3, platformRate: null },
    { provider: 'Kueski Pay', method: 'wire_transfer', paymentRate: 0.05, paymentFixed: null, platformRate: 0.01 },
  ], ...over,
});

describe('gastos por tipo', () => {
  it('separa el total en descuentos, envío, plataforma y medio de pago', () => {
    const { totals, notes } = costTotals([order()], settings());
    // Comisión: (900 × 3% + 3) × 1.16 = 34.80. Con Pago Nube, Tienda Nube no cobra costo por transacción.
    expect(totals).toMatchObject({ gross: 1000, discounts: 100, shipping: 130, platform: 0, payment: 34.8, total: 264.8, remaining: 735.2 });
    expect(notes.platformMissing.orders + notes.paymentMissing.orders + notes.shippingUnknown).toBe(0);
  });

  it('cobra el costo por transacción en otros medios de pago, sobre el total con envío', () => {
    const { totals } = costTotals([order({ provider: 'kueski pay', method: 'wire_transfer', total: 1050, shippingCustomer: 150 })], settings());
    expect(totals.platform).toBe(10.5);
    expect(totals.payment).toBe(60.9);
  });

  it('al envío le resta lo que pagó el cliente', () => {
    const { totals } = costTotals([order({ shippingCustomer: 99 })], settings());
    expect(totals).toMatchObject({ shippingCost: 130, shippingPaid: 99, shipping: 31 });
  });

  it('en un pedido con varias marcas solo cuenta la parte de esta', () => {
    const { totals } = costTotals([order({ gross: 250, discount: 25, share: 0.25 })], settings());
    expect(totals).toMatchObject({ gross: 250, discounts: 25, shipping: 32.5, payment: 8.7 });
  });

  it('los tipos siempre suman el total', () => {
    const list = Array.from({ length: 37 }, (_, i) => order({ gross: 333.33 + i, discount: 11.11, share: 1 / 3, total: 987.65 + i, shippingOwner: 121.37 }));
    const { totals: t } = costTotals(list, settings());
    expect(t.discounts + t.shipping + t.platform + t.payment).toBeCloseTo(t.total, 2);
    expect(t.gross - t.total).toBeCloseTo(t.remaining, 2);
  });
});

describe('lo que no se sabe se avisa, no se inventa', () => {
  it('sin tarifa registrada no suma nada y nombra el medio de pago', () => {
    const { totals, notes } = costTotals([order(), order({ provider: 'PayPal', method: 'wallet' })], settings());
    expect(totals.payment).toBe(34.8);
    expect(notes.paymentMissing).toEqual({ providers: ['PayPal'], orders: 1 });
    expect(notes.platformMissing).toEqual({ providers: ['PayPal'], orders: 1 });
  });

  it('un envío a domicilio con costo 0 o vacío es un dato que falta, y lo que pagó el cliente no se resta', () => {
    const list = [order({ shippingOwner: null, shippingCustomer: 99 }), order({ shippingOwner: 0 }), order({ shippingOwner: null, pickup: true })];
    const { totals, notes } = costTotals(list, settings());
    expect(totals.shipping).toBe(0);
    expect(notes.shippingUnknown).toBe(2);
    expect(costTotals(list, settings({ shippingFallback: 120 })).totals.shipping).toBe(141);
  });

  it('un pago manual no paga comisión, y un pedido cargado a mano tampoco paga a Tienda Nube', () => {
    const { totals, notes } = costTotals([order({ provider: MANUAL_PROVIDER, method: null, storefront: 'form' })], settings());
    expect(totals).toMatchObject({ payment: 0, platform: 0 });
    expect(notes.paymentMissing.orders + notes.platformMissing.orders).toBe(0);
  });

  it('un pedido con total 0 no paga comisiones y cuenta los pagos a meses', () => {
    const { totals, notes } = costTotals([order({ total: 0, discount: 1000 }), order({ installments: 3 })], settings());
    expect(totals.payment).toBe(34.8);
    expect(notes.installments).toBe(1);
  });
});

describe('gastos por fecha', () => {
  it('llena los días sin ventas y agrupa por semana desde el lunes', () => {
    const list = [order(), order({ date: '2026-12-13' }), order({ date: '2026-12-14' })];
    const days = costSeries(list, settings(), { from: '2026-12-10', to: '2026-12-14' }, 'day');
    expect(days.map((d) => d.discounts)).toEqual([100, 0, 0, 100, 100]);
    const weeks = costSeries(list, settings(), { from: '2026-12-10', to: '2026-12-14' }, 'week');
    expect(weeks.map((d) => [d.period, d.discounts])).toEqual([['2026-12-07', 200], ['2026-12-14', 100]]);
    const months = costSeries(list, settings(), { from: '2026-11-20', to: '2026-12-14' }, 'month');
    expect(months.map((d) => [d.period, d.discounts])).toEqual([['2026-11-01', 0], ['2026-12-01', 300]]);
  });

  it('un período vacío da ceros', () => {
    const o = costsOverview([], [], settings(), { from: '2026-12-01', to: '2026-12-02' }, 'day');
    expect(o.current).toMatchObject({ orders: 0, gross: 0, total: 0, remaining: 0 });
    expect(o.series).toHaveLength(2);
  });
});
