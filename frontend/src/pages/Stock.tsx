import { useMemo, useState } from 'react';
import type { StockRow } from '../api/types';
import { Card, ErrorBox, PageTitle, Spinner, StockBadge } from '../components/ui';
import { money, num, num1 } from '../lib/format';
import { useDash } from '../lib/session';

const ORDER = { out: 0, low: 1, ok: 2, unlimited: 3 };

export default function Stock() {
  const q = useDash<{ threshold: number; rows: StockRow[] }>('/stock');
  const [only, setOnly] = useState(false);
  const rows = useMemo(() => {
    const r = [...(q.data?.rows ?? [])].sort((a, b) => ORDER[a.level] - ORDER[b.level] || (a.daysOfStock ?? 9e9) - (b.daysOfStock ?? 9e9));
    return only ? r.filter((x) => x.level === 'low' || x.level === 'out') : r;
  }, [q.data, only]);
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Spinner />;
  const counts = { out: 0, low: 0, ok: 0, unlimited: 0 };
  for (const r of q.data.rows) counts[r.level]++;
  return (
    <div>
      <PageTitle title="Inventario">Stock actual en la tienda y cuántos días alcanza al ritmo de venta de los últimos 30 días.</PageTitle>
      <div className="mb-4 grid grid-cols-3 gap-3">
        {([['out', 'Agotadas'], ['low', 'Stock bajo'], ['ok', 'En stock']] as const).map(([k, l]) => (
          <div key={k} className="card p-4">
            <StockBadge level={k} />
            <div className="mt-1 font-display text-[28px] font-semibold">{counts[k]}</div>
            <div className="text-[12px] text-muted">{l === 'Stock bajo' ? `≤ ${q.data!.threshold} u. o < 14 días` : 'variantes'}</div>
          </div>
        ))}
      </div>
      <Card action={
        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-[14px]">
          <input type="checkbox" id="only-alerts" checked={only} onChange={(e) => setOnly(e.target.checked)} className="h-4 w-4 accent-[var(--series-1)]" />
          Solo alertas
        </label>
      } title="Variantes">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[14px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-muted">
                <th className="py-2 pr-3 font-medium">Producto</th>
                <th className="py-2 pr-3 font-medium">Estado</th>
                <th className="py-2 pr-3 text-right font-medium">Stock</th>
                <th className="py-2 pr-3 text-right font-medium">Vendidas 30 d</th>
                <th className="py-2 pr-3 text-right font-medium">Ritmo diario</th>
                <th className="py-2 text-right font-medium">Cobertura</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.variantId} className="border-b border-line last:border-0">
                  <td className="py-2.5 pr-3"><span className="block font-medium">{r.productName}</span><span className="text-[12px] text-muted">{r.variant ?? 'Única'} · {r.sku ?? 'Sin SKU'} · {money(r.price)}</span></td>
                  <td className="py-2.5 pr-3"><StockBadge level={r.level} /></td>
                  <td className="tnum py-2.5 pr-3 text-right font-medium">{r.stock === null ? '—' : num(r.stock)}</td>
                  <td className="tnum py-2.5 pr-3 text-right">{num(r.unitsLast30)}</td>
                  <td className="tnum py-2.5 pr-3 text-right">{num1(r.velocityPerDay)}</td>
                  <td className="tnum py-2.5 text-right">{r.daysOfStock === null ? '—' : `${Math.round(r.daysOfStock)} días`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
