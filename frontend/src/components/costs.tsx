import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChartColumn, List } from 'lucide-react';
import type { CostsOverview, CostType } from '../api/types';
import { delta, money, num, pct } from '../lib/format';
import { useBrandAccess, useDash, useFilters } from '../lib/session';
import { CostsChart, COST_META } from './charts';
import { Delta, Empty, ErrorBox, Segmented, Spinner } from './ui';

const orders = (n: number) => `${num(n)} ${n === 1 ? 'pedido' : 'pedidos'}`;

/** De dónde sale cada número y qué le falta. */
function costNotes({ current: t, notes: n }: CostsOverview): Record<CostType, { text: string; missing?: string; empty: boolean }> {
  const noFee = (m: { providers: string[]; orders: number }) =>
    m.orders ? `Falta la tarifa de ${m.providers.join(', ')} (${orders(m.orders)}): no está sumada.` : undefined;
  const shippingMissing = !n.shippingUnknown ? undefined : n.shippingFallback === null
    ? `Tienda Nube no informa el costo de ${orders(n.shippingUnknown)}: no está sumado.`
    : `En ${orders(n.shippingUnknown)} sin costo informado se usó ${money(n.shippingFallback)} por envío (estimado).`;
  return {
    discounts: { text: 'Cupones, promociones y descuentos por forma de pago.', empty: false },
    shipping: {
      text: t.shippingCost ? `Los envíos costaron ${money(t.shippingCost)} y los clientes pagaron ${money(t.shippingPaid)}.` : 'Costo de los envíos menos lo que pagaron los clientes.',
      missing: shippingMissing, empty: n.shippingUnknown > 0 && n.shippingFallback === null && t.shippingCost === 0,
    },
    platform: {
      text: 'Lo que cobra Tienda Nube por venta. Calculado con la tarifa registrada; con Pago Nube no se cobra.',
      missing: noFee(n.platformMissing), empty: n.platformMissing.orders > 0 && t.platform === 0,
    },
    payment: {
      text: `Porcentaje, cargo fijo e IVA. Calculado con la tarifa registrada${n.installments ? `; si ${orders(n.installments)} a plazos fueron meses sin intereses, ese costo extra no está incluido` : ''}.`,
      missing: noFee(n.paymentMissing), empty: n.paymentMissing.orders > 0 && t.payment === 0,
    },
  };
}

function Row({ color, label, children, share, value, strong }: { color?: string; label: string; children?: ReactNode; share?: string; value: string; strong?: boolean }) {
  return (
    <li className={`flex items-start gap-3 py-2.5 ${strong ? 'font-semibold' : ''}`}>
      <i className="mt-[5px] inline-block h-3 w-3 shrink-0 rounded-[3px]" style={{ background: color ?? 'transparent' }} aria-hidden />
      <div className="flex-1">
        <div className="text-[14px]">{label}</div>
        {children}
      </div>
      <div className="shrink-0 text-right">
        <div className="tnum text-[15px] font-semibold">{value}</div>
        {share && <div className="tnum text-[12px] font-normal text-muted">{share}</div>}
      </div>
    </li>
  );
}

/** Gastos del período: del total vendido, cuánto se fue en cada tipo y cuánto queda. */
export function CostsPanel() {
  const { f } = useFilters();
  const { isAdmin, costs: brandSees } = useBrandAccess();
  const q = useDash<CostsOverview>('/costs');
  const [mode, setMode] = useState<'type' | 'date'>('type');
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Spinner />;
  const t = q.data.current;
  if (!t.orders) return <Empty title="Sin ventas pagadas en el período">Los gastos se cuentan solo en pedidos pagados.</Empty>;
  const notes = costNotes(q.data);
  const incomplete = q.data.notes.paymentMissing.orders + q.data.notes.platformMissing.orders > 0 || (q.data.notes.shippingUnknown > 0 && q.data.notes.shippingFallback === null);
  const share = (n: number) => `${pct(t.gross ? n / t.gross : 0, 1)} de la venta`;
  const width = (n: number) => `${(Math.max(n, 0) / Math.max(t.gross, COST_META.reduce((s, m) => s + Math.max(t[m.id], 0), 0), 1)) * 100}%`;
  const parts = [...COST_META.map((m) => ({ ...m, value: t[m.id] })), { id: 'remaining', label: 'Queda', color: 'var(--series-1)', value: t.remaining }];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <div className="text-[13px] text-muted">Gastos del período{incomplete ? ' (incompleto: faltan datos)' : ''}</div>
          <div className="font-display text-[48px] font-semibold leading-none tracking-tight sm:text-[52px]">{money(t.total)}</div>
          <div className="mt-1.5"><Delta value={delta(t.total, q.data.previous.total)} goodWhenUp={false} /></div>
        </div>
        <div>
          <div className="text-[13px] text-muted">Venta bruta (antes de descuentos, sin envío)</div>
          <div className="mt-1 font-display text-[28px] font-semibold leading-none tracking-tight">{money(t.gross)}</div>
          <div className="mt-1.5 text-[13px] text-muted">{orders(t.orders)} {t.orders === 1 ? 'pagado' : 'pagados'}</div>
        </div>
      </div>
      <div className="mb-3 flex justify-end">
        <Segmented label="Cómo ver los gastos" value={mode} onChange={setMode} options={[
          { id: 'type', label: 'Por tipo', icon: <List size={15} aria-hidden /> },
          { id: 'date', label: 'Por fecha', icon: <ChartColumn size={15} aria-hidden /> },
        ]} />
      </div>
      {mode === 'date' ? <CostsChart data={q.data} /> : (
        <>
          <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`De ${money(t.gross)} vendidos: ${parts.map((p) => `${p.label} ${money(p.value)}`).join(', ')}`}>
            {parts.filter((p) => p.value > 0).map((p) => <div key={p.id} style={{ width: width(p.value), background: p.color }} title={`${p.label}: ${money(p.value)} (${share(p.value)})`} />)}
          </div>
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {COST_META.map((m) => {
              const n = notes[m.id];
              return (
                <Row key={m.id} color={m.color} label={m.id === 'shipping' ? 'Envíos que pagó la tienda' : m.label} value={n.empty ? 'Sin dato' : money(t[m.id])} share={n.empty ? undefined : share(t[m.id])}>
                  <div className="text-[12px] text-muted">{n.text}</div>
                  {n.missing && <div className="mt-0.5 text-[12px] font-medium">{n.missing}</div>}
                </Row>
              );
            })}
            <Row strong color="var(--series-1)" label="Queda después de gastos" value={money(t.remaining)} share={share(t.remaining)} />
          </ul>
        </>
      )}
      <div className="mt-3 space-y-1 border-t border-line pt-3 text-[12px] text-muted">
        {f.status !== 'confirmed' && <p>Los gastos cuentan solo pedidos pagados, sin importar el filtro de estado: la venta bruta puede ser distinta de la que ves en Ventas.</p>}
        <p>Si un pedido trae productos de varias marcas, sus gastos se reparten según el valor de los productos.</p>
        {isAdmin && (
          <p>
            {brandSees ? 'La marca también ve estos gastos.' : 'Solo Paradise ve estos gastos; para mostrarlos a la marca, actívalo en Marcas.'}{' '}
            <Link to="/admin/gastos" className="font-medium text-series hover:underline">Registrar tarifas</Link>
          </p>
        )}
      </div>
    </div>
  );
}
