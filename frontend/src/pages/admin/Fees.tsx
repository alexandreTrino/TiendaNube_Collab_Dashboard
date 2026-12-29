import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { get, put } from '../../api/client';
import type { Fees as FeesData } from '../../api/types';
import { Button, Card, Empty, ErrorBox, Field, PageTitle, Spinner, inputCls } from '../../components/ui';
import { num } from '../../lib/format';

const METHOD: Record<string, string> = {
  credit_card: 'Tarjeta de crédito', debit_card: 'Tarjeta de débito', wire_transfer: 'Transferencia', bank_transfer: 'Transferencia', ticket: 'Efectivo (Oxxo y similares)',
  cash: 'Efectivo', wallet: 'Monedero digital', digital_wallet: 'Monedero digital',
};
const methodLabel = (m: string) => METHOD[m] ?? (m ? m.replace(/[_-]+/g, ' ') : '');
/** Valores en texto mientras se editan; los porcentajes se escriben como 3.39, no como 0.0339. */
interface RateDraft { provider: string; method: string; orders: number; payment: string; fixed: string; platform: string }
interface Draft { vat: string; shipping: string; rates: RateDraft[] }

const toPct = (n: number | null) => (n === null ? '' : String(Number((n * 100).toFixed(3))));
const fromPct = (s: string) => (s.trim() === '' ? null : Number((Number(s) / 100).toFixed(5)));
const toDraft = (d: FeesData): Draft => ({
  vat: toPct(d.vatRate), shipping: d.shippingFallback === null ? '' : String(d.shippingFallback),
  rates: d.rates.map((r) => ({ provider: r.provider, method: r.method, orders: r.orders, payment: toPct(r.paymentRate), fixed: r.paymentFixed === null ? '' : String(r.paymentFixed), platform: toPct(r.platformRate) })),
});

export default function Fees() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin-fees'], queryFn: () => get<FeesData>('/admin/fees') });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (q.data && !draft) setDraft(toDraft(q.data)); }, [q.data, draft]);

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data || !draft) return <Spinner />;
  const edit = (patch: Partial<Draft>) => { setDraft({ ...draft, ...patch }); setMsg(''); };
  const setRate = (i: number, k: 'payment' | 'fixed' | 'platform') => (e: React.ChangeEvent<HTMLInputElement>) =>
    edit({ rates: draft.rates.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)) });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const saved = await put<FeesData>('/admin/fees', {
        vatRate: fromPct(draft.vat) ?? 0, shippingFallback: draft.shipping === '' ? null : Number(draft.shipping),
        rates: draft.rates.map((r) => ({ provider: r.provider, method: r.method, paymentRate: fromPct(r.payment), paymentFixed: r.fixed === '' ? null : Number(r.fixed), platformRate: fromPct(r.platform) })),
      });
      qc.setQueryData(['admin-fees'], saved);
      qc.invalidateQueries({ queryKey: ['dash', '/costs'] });
      setDraft(toDraft(saved)); setError(''); setMsg('Tarifas guardadas. Los gastos de todos los períodos ya se calculan con ellas.');
    } catch (err: any) { setError(err.message); }
  };
  const ship = q.data.shipping;

  return (
    <div className="space-y-5">
      <PageTitle title="Gastos y comisiones">Tienda Nube no entrega las comisiones cobradas en cada pedido. Con estas tarifas se calculan los gastos que ves en el Resumen.</PageTitle>
      <form onSubmit={save} className="space-y-5">
        <Card title="Tarifas por medio de pago" subtitle="Aparecen solos los medios con los que ya te pagaron. Una tarifa vacía se avisa como dato que falta; si no cobra, escribe 0.">
          {!draft.rates.length ? <Empty title="Todavía no hay pedidos pagados con medio de pago">Si acabas de actualizar, espera unos minutos a que se recargue el histórico.</Empty> : (
            <ul className="divide-y divide-[var(--line)]">
              {draft.rates.map((r, i) => (
                <li key={`${r.provider}|${r.method}`} className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]">
                  <div>
                    <div className="font-medium">{r.provider}</div>
                    <div className="text-[13px] text-muted">{[methodLabel(r.method), `${num(r.orders)} ${r.orders === 1 ? 'pedido pagado' : 'pedidos pagados'}`].filter(Boolean).join(' · ')}</div>
                  </div>
                  <Field label="Comisión (%)"><input type="number" min={0} max={100} step="any" inputMode="decimal" className={inputCls} value={r.payment} onChange={setRate(i, 'payment')} placeholder="Sin registrar" /></Field>
                  <Field label="Cargo fijo (MXN)"><input type="number" min={0} step="any" inputMode="decimal" className={inputCls} value={r.fixed} onChange={setRate(i, 'fixed')} placeholder="0" /></Field>
                  <Field label="Costo de Tienda Nube (%)"><input type="number" min={0} max={100} step="any" inputMode="decimal" className={inputCls} value={r.platform} onChange={setRate(i, 'platform')} placeholder="Sin registrar" /></Field>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Otros datos">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="IVA sobre la comisión y el cargo fijo (%)" htmlFor="fee-vat" hint="Si tu tarifa ya incluye IVA, o no quieres contarlo como gasto, escribe 0."
              help="Se suma a la comisión del medio de pago. No se suma al costo de Tienda Nube: si tu factura le agrega IVA, escribe ese porcentaje con el IVA incluido (por ejemplo, 1% más IVA es 1.16).">
              <input id="fee-vat" type="number" min={0} max={100} step="any" inputMode="decimal" className={inputCls} value={draft.vat} onChange={(e) => edit({ vat: e.target.value })} />
            </Field>
            <Field label="Costo por envío cuando Tienda Nube no lo informa (MXN)" htmlFor="fee-ship" hint={`Opcional. Tienda Nube informa el costo en ${num(ship.reported)} de ${num(ship.orders)} pedidos pagados con envío.`}
              help="Un promedio de lo que pagas por guía. Se usa solo en los pedidos sin costo informado, y el Resumen lo marca como estimado. Vacío: esos envíos no se suman y se avisa cuántos son.">
              <input id="fee-ship" type="number" min={0} step="any" inputMode="decimal" className={inputCls} value={draft.shipping} onChange={(e) => edit({ shipping: e.target.value })} placeholder="No estimar" />
            </Field>
          </div>
        </Card>
        {error && <p className="text-[14px] text-down" role="alert">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">Guardar tarifas</Button>
          {msg && <span className="text-[13px] text-up" role="status">{msg}</span>}
        </div>
      </form>
    </div>
  );
}
