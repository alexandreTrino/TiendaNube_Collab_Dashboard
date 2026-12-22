import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDownUp, ImageOff, Search } from 'lucide-react';
import type { ProductRow } from '../api/types';
import { Card, Delta, Empty, ErrorBox, PageTitle, Spinner, inputCls } from '../components/ui';
import { delta, money, num, pct, previousPeriod, shortDate, stockText } from '../lib/format';
import { useDash, useFilters } from '../lib/session';

type SortKey = 'revenue' | 'units' | 'growth' | 'stock';
const SORTS: { id: SortKey; label: string }[] = [
  { id: 'revenue', label: 'Venta neta' }, { id: 'units', label: 'Unidades' },
  { id: 'growth', label: 'Crecimiento' }, { id: 'stock', label: 'Menor stock' },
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

/** Encabezado con una segunda línea que explica el dato sin tener que abrir una ayuda. */
function Th({ hint, right, children }: { hint?: string; right?: boolean; children: ReactNode }) {
  return (
    <th scope="col" className={`py-2 pr-4 align-bottom font-medium last:pr-0 ${right ? 'text-right' : ''}`}>
      <span className="block text-[13px] text-ink">{children}</span>
      {hint && <span className="block font-normal xl:whitespace-nowrap">{hint}</span>}
    </th>
  );
}

/** Cambio de la venta neta. Sin ventas antes no hay porcentaje posible, y sin ventas en ninguno no hay nada que comparar. */
function Change({ p, label = '' }: { p: ProductRow; label?: string }) {
  if (p.previousRevenue) return <Delta value={delta(p.revenue, p.previousRevenue)} label={label} />;
  return <span className="text-[13px] text-muted">{p.revenue ? 'Sin ventas antes' : '—'}</span>;
}

/** Línea bajo el nombre: solo aparece cuando dice algo (varias variantes o producto sin publicar). */
const about = (p: ProductRow) => [p.variants > 1 && `${p.variants} variantes`, !p.published && 'No publicado'].filter(Boolean).join(' · ');

export default function Products() {
  const q = useDash<ProductRow[]>('/products');
  const { f } = useFilters();
  const nav = useNavigate();
  const prev = previousPeriod(f.from, f.to);
  const prevDate = (d: string) => shortDate(d, d.slice(0, 4) !== f.to.slice(0, 4));
  const prevLabel = `${prevDate(prev.from)} – ${prevDate(prev.to)}`;
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('revenue');
  const rows = useMemo(() => {
    const list = (q.data ?? []).filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));
    const g = (p: ProductRow) => delta(p.revenue, p.previousRevenue) ?? (p.revenue > 0 ? 9e9 : -9e9);
    const key: Record<SortKey, (p: ProductRow) => number> = {
      revenue: (p) => p.revenue, units: (p) => p.units, growth: g, stock: (p) => p.stock ?? 9e9,
    };
    return [...list].sort((a, b) => (sort === 'stock' ? key[sort](a) - key[sort](b) : key[sort](b) - key[sort](a)));
  }, [q.data, search, sort]);

  if (q.error) return <ErrorBox error={q.error} />;
  return (
    <div>
      <PageTitle title="Productos">Rendimiento de cada producto de tu marca en el período. Toca uno para ver sus pedidos, precio promedio, variantes y stock.</PageTitle>
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative flex-[1_1_220px]">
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
          <>
            {/* Celular y tableta: los mismos datos en una lista, cada uno con su nombre al lado y sin deslizar de lado. */}
            <ul className="divide-y divide-line border-t border-line lg:hidden">
              {rows.map((p) => (
                <li key={p.id}>
                  <button className="flex w-full items-start gap-3 py-3 text-left text-[14px]" onClick={() => nav(`/productos/${p.id}`)}>
                    <Thumb url={p.imageUrl} name={p.name} />
                    <span className="flex-1">
                      <span className="flex items-start justify-between gap-3 font-medium leading-snug">
                        <span>{p.name}</span><span className="tnum">{money(p.revenue)}</span>
                      </span>
                      {about(p) && <span className="block text-[12px] text-muted">{about(p)}</span>}
                      <span className="mt-1 block text-[13px] text-muted">{pct(p.share)} de tus ventas · {num(p.units)} {p.units === 1 ? 'unidad' : 'unidades'}</span>
                      <span className="block text-[13px] text-muted">Stock: {stockText(p.stock).toLowerCase()}</span>
                      {(p.revenue > 0 || p.previousRevenue > 0) && <span className="block"><Change p={p} label={`vs. ${prevLabel}`} /></span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="border-b border-line text-left text-[12px] text-muted">
                    <Th>Producto</Th>
                    <Th right hint="con descuentos, sin envío">Venta neta</Th>
                    <Th hint="en el período">% de tus ventas</Th>
                    <Th right hint="vendidas">Unidades</Th>
                    <Th hint={prevLabel}>Cambio vs. período anterior</Th>
                    <Th right hint="disponible hoy">Stock</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className="cursor-pointer border-b border-line last:border-0 hover:bg-surface-2" onClick={() => nav(`/productos/${p.id}`)}>
                      <td className="py-2.5 pr-4">
                        <button className="flex items-center gap-3 text-left" onClick={() => nav(`/productos/${p.id}`)}>
                          <Thumb url={p.imageUrl} name={p.name} />
                          <span>
                            <span className="block font-medium leading-snug">{p.name}</span>
                            <span className="text-[12px] text-muted">{about(p)}</span>
                          </span>
                        </button>
                      </td>
                      <td className="tnum py-2.5 pr-4 text-right font-medium">{money(p.revenue)}</td>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-20 rounded-full bg-brand-soft"><div className="h-2 rounded-full bg-series" style={{ width: `${p.share * 100}%` }} /></div>
                          <span className="tnum text-[13px] text-muted">{pct(p.share)}</span>
                        </div>
                      </td>
                      <td className="tnum py-2.5 pr-4 text-right">{num(p.units)}</td>
                      <td className="py-2.5 pr-4"><Change p={p} /></td>
                      <td className={`tnum py-2.5 text-right ${p.stock === null ? 'text-[13px] text-muted' : ''}`}>{stockText(p.stock)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
