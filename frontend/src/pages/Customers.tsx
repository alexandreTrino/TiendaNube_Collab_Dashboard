import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDownUp, Download, Package, Search, X } from 'lucide-react';
import { csvUrl, IS_DEMO } from '../api/client';
import type { CustomersOverview, CustomersPage, ProductRow, SegmentId } from '../api/types';
import { BarList, CohortTable, CustomersChart, SegmentedBar } from '../components/charts';
import { ContactLinks, SEGMENT_ORDER, SEGMENTS, SegmentPill } from '../components/customers';
import { InsightList } from '../components/InsightList';
import { Button, Card, Delta, Empty, ErrorBox, Kpi, Spinner, inputCls } from '../components/ui';
import { delta, money, num, pct, shortDate } from '../lib/format';
import { PRESETS, useCustomerAccess, useDash, useFilters } from '../lib/session';

type Granularity = 'day' | 'week' | 'month';
const GRAN: { id: Granularity; label: string }[] = [{ id: 'day', label: 'Día' }, { id: 'week', label: 'Semana' }, { id: 'month', label: 'Mes' }];

/** Quiénes aparecen en la lista. Los del período siguen el filtro de fechas; los demás miran todo el historial. */
type View = 'period' | 'new' | 'returning' | 'all' | 'due' | SegmentId;
const VIEW_PARAMS: Record<'period' | 'new' | 'returning' | 'all' | 'due', Record<string, string>> = {
  period: { scope: 'period' }, new: { scope: 'period', kind: 'new' }, returning: { scope: 'period', kind: 'returning' },
  all: { scope: 'all' }, due: { scope: 'all', due: '1' },
};
const viewParams = (v: View) => (v in SEGMENTS ? { scope: 'all', segment: v } : VIEW_PARAMS[v as keyof typeof VIEW_PARAMS]);
type Sort = 'recent' | 'revenue' | 'orders' | 'first';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'recent', label: 'Compra más reciente' }, { id: 'revenue', label: 'Más valor' }, { id: 'orders', label: 'Más pedidos' }, { id: 'first', label: 'Llegaron hace poco' },
];
const sel = 'min-h-[42px] rounded-lg border border-line bg-surface text-[14px] text-ink';

export default function Customers() {
  const { f, params } = useFilters();
  const access = useCustomerAccess();
  const [product, setProduct] = useState('');
  const [gran, setGran] = useState<Granularity | ''>('');
  const [view, setView] = useState<View>('period');
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => setProduct(''), [f.brandId]);
  useEffect(() => setGran(''), [f.from, f.to]);

  const products = useDash<ProductRow[]>('/products');
  const q = useDash<CustomersOverview>('/customers/overview', { products: product, granularity: gran });
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Spinner />;
  const d = q.data;
  const c = d.current, p = d.previous;
  const show = (v: View) => { setView(v); list.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const preset = PRESETS.find((x) => x.id === f.preset);
  const when = f.preset === 'custom' ? `del ${shortDate(d.period.from, true)} al ${shortDate(d.period.to, true)}` : `en ${preset?.label.toLowerCase().replace(/^últimos/, 'los últimos')}`;
  const unidentified = d.coverage.orders - d.coverage.identified;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-semibold leading-[1.1] tracking-tight sm:text-[34px]">
            {c.newCustomers === 1 ? 'Ganaste 1 cliente nuevo' : `Ganaste ${num(c.newCustomers)} clientes nuevos`} {when}
          </h1>
          <p className="mt-1.5 text-[14px] text-muted">
            {num(c.customers)} {c.customers === 1 ? 'persona compró' : 'personas compraron'} tus productos. Comparado con {shortDate(d.previousPeriod.from)} – {shortDate(d.previousPeriod.to, true)}. Solo cuentan pedidos pagados.
          </p>
        </div>
        <label className="relative">
          <Package size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <select aria-label="Producto" value={product} onChange={(e) => setProduct(e.target.value)} className={`${sel} max-w-[280px] pl-8 pr-2`}>
            <option value="">Todos los productos</option>
            {(products.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
      </div>

      {access.isAdmin && !access.panel && (
        <p className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-[14px]" role="note">
          Vista previa para administradores: esta marca todavía no ve la sección Clientes. Puedes activarla en Marcas.
        </p>
      )}
      {unidentified > 0 && (
        <p className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-[14px]" role="note">
          {num(unidentified)} de {num(d.coverage.orders)} pedidos pagados no dicen quién compró, así que no cuentan aquí.
          {access.isAdmin && ' Si acabas de actualizar el dashboard, espera unos minutos a que se recargue el histórico; el avance está en Sincronización.'}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-[13px] text-muted">Clientes nuevos (nunca habían comprado de tu marca)</div>
              <div className="font-display text-[48px] font-semibold leading-none tracking-tight sm:text-[52px]">{num(c.newCustomers)}</div>
              <div className="mt-1.5"><Delta value={delta(c.newCustomers, p.newCustomers)} /></div>
            </div>
            <div className="inline-flex rounded-lg border border-line p-0.5" role="group" aria-label="Agrupar por">
              {GRAN.map((g) => (
                <button key={g.id} aria-pressed={d.series.granularity === g.id} onClick={() => setGran(g.id)}
                  className={`min-h-[32px] rounded-md px-2.5 text-[13px] ${d.series.granularity === g.id ? 'bg-brand text-brand-ink' : 'text-muted hover:text-ink'}`}>
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          <CustomersChart data={d.series} />
        </Card>
        <div className="grid grid-cols-2 gap-4">
          <Kpi label="Regresaron" value={num(c.returning)} d={delta(c.returning, p.returning)} />
          <Kpi label="Nuevos en todo Paradise" value={num(c.newToStore)} d={delta(c.newToStore, p.newToStore)} />
          <Kpi label="Venta por cliente" value={money(c.revenuePerCustomer)} d={delta(c.revenuePerCustomer, p.revenuePerCustomer)} />
          <Kpi label="Total de clientes" value={num(d.base.customers)} note="En todo el historial" />
          <Kpi label="Tasa de recompra" value={pct(d.base.repeatRate)} note={`${num(d.base.repeatCustomers)} compraron 2 veces o más`} />
          <Kpi label="Días a la 2.ª compra" value={d.repurchase.medianDays === null ? '—' : num(d.repurchase.medianDays)} note={d.repurchase.sample ? 'Lo típico (mediana)' : 'Aún sin recompras'} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Lo que dicen tus clientes" subtitle="Lecturas automáticas del período y de todo tu historial">
          <InsightList items={d.insights} actionFor={(i) => {
            const target: View | undefined = i.filter?.due ? 'due' : i.filter?.segment;
            return target ? { label: 'Ver quiénes son', run: () => show(target) } : null;
          }} />
        </Card>
        <Card title="¿Cómo está tu base?" subtitle="Foto de hoy de todos tus clientes. Toca un grupo para ver la lista.">
          <ul className="space-y-1">
            {d.segments.map((s) => {
              const { label, hint, Icon } = SEGMENTS[s.id];
              const share = d.base.customers ? s.customers / d.base.customers : 0;
              return (
                <li key={s.id}>
                  <button onClick={() => show(s.id)} className="-mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-2 text-left hover:bg-surface-2">
                    <span className="flex items-baseline gap-2 text-[14px]">
                      <Icon size={15} className="shrink-0 self-center text-muted" aria-hidden />
                      <span className="font-medium">{label}</span>
                      <span className="tnum ml-auto font-medium">{num(s.customers)}</span>
                      <span className="tnum w-10 text-right text-[13px] text-muted">{pct(share)}</span>
                    </span>
                    <span className="mt-1 block h-2 rounded-full bg-brand-soft"><span className="block h-2 rounded-full bg-series" style={{ width: `${Math.max(share * 100, s.customers ? 1.5 : 0)}%` }} /></span>
                    <span className="mt-1 block text-[12px] text-muted">{hint} · {money(s.revenue)} en compras</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="¿De dónde llegan los nuevos?" subtitle="Clientes nuevos del período">
          {c.newCustomers ? (
            <SegmentedBar parts={[
              { label: 'Primera vez en Paradise', value: c.newToStore, color: 'var(--series-1)', display: num(c.newToStore) },
              { label: 'Ya compraban en Paradise', value: c.newCustomers - c.newToStore, color: 'var(--series-2)', display: num(c.newCustomers - c.newToStore) },
            ]} />
          ) : <Empty title="Sin clientes nuevos en el período" />}
        </Card>
        <Card title="¿Quién genera la venta?" subtitle="Venta neta del período">
          {c.revenue ? (
            <SegmentedBar parts={[
              { label: 'Clientes nuevos', value: c.revenueNew, color: 'var(--series-1)', display: money(c.revenueNew) },
              { label: 'Clientes que regresaron', value: c.revenueReturning, color: 'var(--series-2)', display: money(c.revenueReturning) },
            ]} />
          ) : <Empty title="Sin ventas en el período" />}
        </Card>
        <Card title="¿Con qué producto empiezan?" subtitle="Primera compra de cada cliente, en todo el historial">
          {d.entryProducts.length ? (
            <BarList format={num} rows={d.entryProducts.map((e) => ({ key: e.productId ?? e.name, label: e.name, value: e.customers, hint: `${pct(e.repeatRate)} volvió a comprar de tu marca` }))} />
          ) : <Empty title="Aún sin clientes" />}
        </Card>
        <Card title="¿Cuánto tardan en volver?" subtitle="Días entre la primera y la segunda compra, en todo el historial">
          {d.repurchase.sample ? (
            <BarList format={num} rows={d.repurchase.buckets.map((b) => ({ key: b.label, label: b.label, value: b.customers }))} />
          ) : <Empty title="Aún sin recompras">En cuanto un cliente vuelva, aquí verás a los cuántos días lo hizo.</Empty>}
        </Card>
      </div>

      <Card title="¿Vuelven los que llegan cada mes?" subtitle="De quienes compraron por primera vez en un mes, qué parte compró de nuevo en los meses siguientes">
        <CohortTable rows={d.cohorts} />
      </Card>

      <div ref={list} className="scroll-mt-20">
        <CustomerList view={view} setView={setView} product={product} hasDue={d.base.dueWindow !== null} params={params} />
      </div>
    </div>
  );
}

function CustomerList({ view, setView, product, hasDue, params }: { view: View; setView: (v: View) => void; product: string; hasDue: boolean; params: Record<string, string | number | undefined> }) {
  const nav = useNavigate();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [page, setPage] = useState(1);
  const [note, setNote] = useState('');
  // Espera a que se deje de escribir para no consultar en cada tecla.
  useEffect(() => { const t = setTimeout(() => setSearch(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const filters = { ...viewParams(view), products: product, q: search, sort };
  const key = JSON.stringify([filters, params]);
  useEffect(() => setPage(1), [key]);
  const q = useDash<CustomersPage>('/customers', { ...filters, page, pageSize: 25 });
  const d = q.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;

  const exportCsv = () => {
    if (IS_DEMO) return setNote('En el prototipo la descarga está desactivada; en el dashboard real baja un CSV con estos filtros.');
    window.location.href = csvUrl({ ...params, ...filters }, 'customers');
  };

  return (
    <Card title="Lista de clientes" subtitle={d?.contact === false ? 'Cada cliente aparece con un código, sin datos personales' : 'Toca un cliente para ver su historial'}
      action={<Button variant="ghost" onClick={exportCsv}><Download size={16} aria-hidden /> Exportar CSV</Button>}>
      {note && <p className="mb-3 text-[13px] text-muted" role="status">{note}</p>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input className={`${inputCls} px-9`} value={text} onChange={(e) => setText(e.target.value)} aria-label="Buscar cliente"
            placeholder={d?.contact ? 'Nombre, correo, teléfono o ciudad' : 'Código o ciudad'} />
          {text && <button className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center text-muted hover:text-ink" onClick={() => setText('')} aria-label="Borrar búsqueda"><X size={16} /></button>}
        </div>
        <select aria-label="Qué clientes ver" value={view} onChange={(e) => setView(e.target.value as View)} className={`${sel} px-2`}>
          <optgroup label="En el período">
            <option value="period">Todos los que compraron</option>
            <option value="new">Clientes nuevos</option>
            <option value="returning">Clientes que regresaron</option>
          </optgroup>
          <optgroup label="En todo el historial">
            <option value="all">Todos los clientes</option>
            {(hasDue || view === 'due') && <option value="due">En su momento de recompra</option>}
            {SEGMENT_ORDER.map((s) => <option key={s} value={s}>{SEGMENTS[s].label}</option>)}
          </optgroup>
        </select>
        <label className="relative">
          <ArrowDownUp size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <select aria-label="Ordenar por" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`${sel} pl-8 pr-2`}>
            {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
      </div>
      {q.error ? <ErrorBox error={q.error} /> : !d ? <Spinner /> : d.rows.length === 0 ? <Empty title="No hay clientes con estos filtros">Prueba otro grupo o un período más amplio.</Empty> : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[14px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-muted">
                  <th className="py-2 pr-3 font-medium">Cliente</th>
                  {d.contact && <th className="py-2 pr-3 font-medium">Contacto</th>}
                  <th className="py-2 pr-3 font-medium">Ubicación</th>
                  <th className="py-2 pr-3 font-medium">Grupo</th>
                  <th className="py-2 pr-3 text-right font-medium">Pedidos</th>
                  <th className="py-2 pr-3 text-right font-medium">Venta neta</th>
                  <th className="py-2 pr-3 font-medium">Última compra</th>
                  <th className="py-2 font-medium">Favorito</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.code} className="cursor-pointer border-b border-line last:border-0 hover:bg-surface-2" onClick={() => nav(`/clientes/${r.code}`)}>
                    <td className="py-2.5 pr-3">
                      <button className="text-left" onClick={(e) => { e.stopPropagation(); nav(`/clientes/${r.code}`); }}>
                        <span className={`block font-medium leading-snug ${r.contact?.name ? '' : 'tnum'}`}>{r.contact?.name ?? r.code}</span>
                        {r.isNew && <span className="text-[12px] text-up">Nuevo</span>}
                      </button>
                    </td>
                    {d.contact && (
                      <td className="py-2.5 pr-3">
                        {r.contact ? <ContactLinks contact={r.contact} compact /> : <span className="text-[13px] text-muted">Cargando datos…</span>}
                        {r.contact?.acceptsMarketing === false && <span className="block text-[12px] text-muted">No quiere promociones</span>}
                      </td>
                    )}
                    <td className="py-2.5 pr-3">{r.city && r.city !== r.province ? `${r.city}, ` : ''}{r.province ?? 'Sin dato'}</td>
                    <td className="py-2.5 pr-3"><SegmentPill id={r.segment} /></td>
                    <td className="tnum py-2.5 pr-3 text-right">{num(r.orders)}</td>
                    <td className="tnum py-2.5 pr-3 text-right font-medium">{money(r.revenue)}</td>
                    <td className="whitespace-nowrap py-2.5 pr-3">{shortDate(r.last, true)}<span className="block text-[12px] text-muted">{ago(r.daysSinceLast)}</span></td>
                    <td className="max-w-[220px] py-2.5"><span className="line-clamp-2 text-[13px]">{r.topProduct ?? '—'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[14px]">
            <span className="text-muted">{num(d.total)} {d.total === 1 ? 'cliente' : 'clientes'} · página {page} de {pages}</span>
            <div className="flex gap-2">
              <Button variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
              <Button variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

export const ago = (days: number) => (days <= 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${num(days)} días`);
