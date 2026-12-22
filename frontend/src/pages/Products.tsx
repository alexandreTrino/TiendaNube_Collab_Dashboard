import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDownUp, ImageOff, Search } from 'lucide-react';
import type { ProductRow } from '../api/types';
import { Card, Delta, Empty, ErrorBox, PageTitle, Spinner, inputCls } from '../components/ui';
import { delta, money, num, pct } from '../lib/format';
import { useDash } from '../lib/session';

type SortKey = 'revenue' | 'units' | 'orders' | 'growth' | 'stock';
const SORTS: { id: SortKey; label: string }[] = [
  { id: 'revenue', label: 'Venta neta' }, { id: 'units', label: 'Unidades' }, { id: 'orders', label: 'Pedidos' },
  { id: 'growth', label: 'Crecimiento' }, { id: 'stock', label: 'Stock' },
];

export function Thumb({ url, name, size = 40 }: { url: string | null; name: string; size?: number }) {
  return url ? (
    <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-lg object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-lg bg-brand-soft font-display font-semibold text-series" style={{ width: size, height: size }} aria-hidden>
      {name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase() || <ImageOff size={16} />}
    </span>
  );
}

export default function Products() {
  const q = useDash<ProductRow[]>('/products');
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('revenue');
  const rows = useMemo(() => {
    const list = (q.data ?? []).filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));
    const g = (p: ProductRow) => delta(p.revenue, p.previousRevenue) ?? (p.revenue > 0 ? 9e9 : -9e9);
    const key: Record<SortKey, (p: ProductRow) => number> = {
      revenue: (p) => p.revenue, units: (p) => p.units, orders: (p) => p.orders, growth: g, stock: (p) => p.stock ?? 9e9,
    };
    return [...list].sort((a, b) => (sort === 'stock' ? key[sort](a) - key[sort](b) : key[sort](b) - key[sort](a)));
  }, [q.data, search, sort]);

  if (q.error) return <ErrorBox error={q.error} />;
  return (
    <div>
      <PageTitle title="Productos">Rendimiento de cada producto de tu marca en el período. Toca uno para ver su detalle, variantes y stock.</PageTitle>
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <input className={`${inputCls} pl-9`} placeholder="Buscar producto" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar producto" />
          </div>
          <label className="relative">
            <ArrowDownUp size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <select aria-label="Ordenar por" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="min-h-[42px] rounded-lg border border-line bg-surface pl-8 pr-2 text-[14px]">
              {SORTS.map((s) => <option key={s.id} value={s.id}>Ordenar: {s.label}</option>)}
            </select>
          </label>
        </div>
        {!q.data ? <Spinner /> : rows.length === 0 ? <Empty title="No hay productos que coincidan" /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-[14px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-muted">
                  <th className="py-2 pr-3 font-medium">Producto</th>
                  <th className="py-2 pr-3 text-right font-medium">Venta neta</th>
                  <th className="py-2 pr-3 font-medium">Participación</th>
                  <th className="py-2 pr-3 text-right font-medium">Unidades</th>
                  <th className="py-2 pr-3 text-right font-medium">Pedidos</th>
                  <th className="py-2 pr-3 text-right font-medium">Precio prom.</th>
                  <th className="py-2 pr-3 font-medium">Vs. anterior</th>
                  <th className="py-2 text-right font-medium">Stock</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="cursor-pointer border-b border-line last:border-0 hover:bg-surface-2" onClick={() => nav(`/productos/${p.id}`)}>
                    <td className="py-2.5 pr-3">
                      <button className="flex items-center gap-3 text-left" onClick={() => nav(`/productos/${p.id}`)}>
                        <Thumb url={p.imageUrl} name={p.name} />
                        <span>
                          <span className="block font-medium leading-snug">{p.name}</span>
                          <span className="text-[12px] text-muted">{p.variants} variante(s){!p.published && ' · No publicado'}</span>
                        </span>
                      </button>
                    </td>
                    <td className="tnum py-2.5 pr-3 text-right font-medium">{money(p.revenue)}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-20 rounded-full bg-brand-soft"><div className="h-2 rounded-full bg-series" style={{ width: `${p.share * 100}%` }} /></div>
                        <span className="tnum text-[13px] text-muted">{pct(p.share)}</span>
                      </div>
                    </td>
                    <td className="tnum py-2.5 pr-3 text-right">{num(p.units)}</td>
                    <td className="tnum py-2.5 pr-3 text-right">{num(p.orders)}</td>
                    <td className="tnum py-2.5 pr-3 text-right">{p.units ? money(p.avgPrice) : '—'}</td>
                    <td className="py-2.5 pr-3"><Delta value={delta(p.revenue, p.previousRevenue)} label="" /></td>
                    <td className="tnum py-2.5 text-right">{p.stock === null ? '∞' : num(p.stock)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
