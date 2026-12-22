import { describe, expect, it } from 'vitest';
import {
  buildCustomers, customerDetail, customersOverview, dueWindow, listCustomers, segmentOf, type PurchaseLine,
} from '../src/services/customers-core.js';

const today = '2026-12-21';
let id = 0;
/** Una compra de un solo producto. */
const buy = (customer: string, date: string, product = 1, net = 100, province = 'Jalisco'): PurchaseLine => ({
  customer, orderId: ++id, orderNumber: id, at: `${date}T18:00:00.000Z`, date, productId: product, product: `Producto ${product}`, variant: null, quantity: 1, net, province, city: null,
});
const f = { from: '2026-12-01', to: '2026-12-21', products: [] as number[] };
const prev = { from: '2026-11-10', to: '2026-11-30' };
const overview = (lines: PurchaseLine[], filters: any = f, storeFirst = new Map<string, string>()) =>
  customersOverview(buildCustomers(lines), filters, prev, storeFirst, today);

describe('clientes nuevos y que regresan', () => {
  const lines = [
    buy('ANA', '2026-12-05'), buy('ANA', '2026-12-15'), // nueva, y repite dentro del período
    buy('LUZ', '2026-12-08'), // nueva para la marca, pero ya compraba en la tienda
    buy('EVA', '2026-03-01'), buy('EVA', '2026-12-10'), // regresó
    buy('IVO', '2026-11-15'), // solo período anterior
  ];

  it('cuenta como nuevo solo a quien nunca había comprado de la marca', () => {
    const o = overview(lines, f, new Map([['ANA', '2026-12-05'], ['LUZ', '2025-01-01'], ['EVA', '2026-03-01'], ['IVO', '2026-11-15']]));
    expect(o.current).toMatchObject({ customers: 3, newCustomers: 2, returning: 1, newToStore: 1, orders: 4, revenue: 400, revenueNew: 300, revenueReturning: 100 });
    expect(o.previous).toMatchObject({ customers: 1, newCustomers: 1, returning: 0 });
  });

  it('la suma de nuevos de la gráfica coincide con el total, en cualquier agrupación', () => {
    for (const g of ['day', 'week', 'month'] as const) {
      const o = customersOverview(buildCustomers(lines), f, prev, new Map(), today, g);
      expect(o.series.points.reduce((s, p) => s + p.newCustomers, 0)).toBe(o.current.newCustomers);
    }
  });

  it('un filtro no convierte en nuevo a un cliente antiguo', () => {
    const o = overview([buy('EVA', '2026-03-01', 1), buy('EVA', '2026-12-10', 2, 50), buy('ANA', '2026-12-05', 1)], { ...f, products: [2] });
    expect(o.current).toMatchObject({ customers: 1, newCustomers: 0, returning: 1, revenue: 50 });
    expect(overview(lines, { ...f, province: 'Puebla' }).current.customers).toBe(0);
  });

  it('sin ventas no falla', () => {
    const o = overview([]);
    expect(o.base).toMatchObject({ customers: 0, repeatRate: 0, dueWindow: null });
    expect(o.insights).toHaveLength(1);
  });
});

describe('segmentos', () => {
  const seg = (...dates: string[]) => segmentOf(buildCustomers(dates.map((d) => buy('X', d)))[0], today);
  it('clasifica por número de pedidos y días sin comprar', () => {
    expect(seg('2026-12-01')).toBe('first');
    expect(seg('2026-11-01', '2026-12-01')).toBe('repeat');
    expect(seg('2026-10-01', '2026-11-01', '2026-12-01')).toBe('fan');
    expect(seg('2026-09-22')).toBe('first'); // 90 días exactos
    expect(seg('2026-09-21')).toBe('at_risk');
    expect(seg('2026-06-23')).toBe('dormant'); // 181 días
  });
});

describe('recompra', () => {
  const five = ['A', 'B', 'C', 'D', 'E'].flatMap((c) => [buy(c, '2026-10-01'), buy(c, '2026-10-31')]);
  it('solo propone una ventana con muestra suficiente', () => {
    expect(dueWindow(buildCustomers(five.slice(0, 8)))).toBeNull();
    expect(dueWindow(buildCustomers(five))).toEqual({ from: 23, to: 45 });
  });
  it('lista a quienes están en su momento de volver', () => {
    const all = buildCustomers([...five, buy('HOY', '2026-12-20'), buy('YA', '2026-11-21')]);
    const rows = listCustomers(all, f, { scope: 'all', kind: 'all', due: true, sort: 'recent' }, today, null);
    expect(rows.map((r) => r.code)).toEqual(['YA']);
  });
});

describe('lista y ficha', () => {
  const all = buildCustomers([buy('ANA', '2026-12-05', 1, 300), buy('EVA', '2026-03-01', 1), buy('EVA', '2026-12-10', 2), buy('IVO', '2026-11-15')]);
  const contacts = new Map([['ANA', { name: 'Ana Núñez', email: 'ana@example.com', phone: '+52 00 0000 1234', acceptsMarketing: true }]]);
  const opts = { scope: 'period', kind: 'all', sort: 'recent' } as const;
  const codes = (o: object, c: typeof contacts | null = null) => listCustomers(all, f, { ...opts, ...o }, today, c).map((r) => r.code);

  it('filtra por tipo, segmento y alcance', () => {
    expect(codes({})).toEqual(['EVA', 'ANA']);
    expect(codes({ kind: 'new' })).toEqual(['ANA']);
    expect(codes({ kind: 'returning' })).toEqual(['EVA']);
    expect(codes({ scope: 'all', sort: 'revenue' })).toEqual(['ANA', 'EVA', 'IVO']);
    expect(codes({ scope: 'all', segment: 'repeat' })).toEqual(['EVA']);
  });

  it('busca por nombre, sin acentos, o teléfono solo cuando hay permiso de contacto', () => {
    expect(codes({ q: 'nunez' }, contacts)).toEqual(['ANA']);
    expect(codes({ q: '0000 1234' }, contacts)).toEqual(['ANA']);
    expect(codes({ q: 'nunez' })).toEqual([]);
  });

  it('la ficha trae historial, ritmo y próxima compra estimada', () => {
    const d = customerDetail(all, 'EVA', today, null)!;
    expect(d).toMatchObject({ orders: 2, revenue: 200, contact: null, rhythm: { days: 284, source: 'own', nextDate: '2027-09-20' } });
    expect(d.history.map((h) => h.items[0].productId)).toEqual([2, 1]);
    expect(customerDetail(all, 'NADIE', today, null)).toBeNull();
  });
});
