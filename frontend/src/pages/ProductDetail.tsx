import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { ProductDetail as PD } from '../api/types';
import { BarList, TrendChart } from '../components/charts';
import { Card, Delta, Empty, ErrorBox, Spinner, StockBadge } from '../components/ui';
import { dateOnly, delta, money, num, num1 } from '../lib/format';
import { useDash } from '../lib/session';
import { Thumb } from './Products';

export default function ProductDetail() {
  const { id } = useParams();
  const q = useDash<PD>(`/products/${id}`);
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Spinner />;
  const d = q.data;
  const c = d.current, p = d.previous;
  const level = d.stock.total === null ? 'unlimited' : d.stock.total <= 0 ? 'out' : d.stock.daysOfStock !== null && d.stock.daysOfStock < 14 ? 'low' : 'ok';
  return (
    <div className="space-y-5">
      <Link to="/productos" className="inline-flex items-center gap-1 text-[14px] text-muted hover:text-ink"><ArrowLeft size={16} /> Productos</Link>
      <div className="flex flex-wrap items-center gap-4">
        <Thumb url={d.product.imageUrl} name={d.product.name} size={64} />
        <div>
          <h1 className="font-display text-[26px] font-semibold leading-tight sm:text-[32px]">{d.product.name}</h1>
          <p className="text-[14px] text-muted">{d.product.published ? 'Publicado' : 'No publicado'}{d.product.createdAt && ` · en la tienda desde ${dateOnly(d.product.createdAt)}`}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { l: 'Venta neta', v: money(c.revenue), d: delta(c.revenue, p.revenue) },
          { l: 'Unidades', v: num(c.units), d: delta(c.units, p.units) },
          { l: 'Pedidos', v: num(c.orders), d: delta(c.orders, p.orders) },
          { l: 'Precio promedio pagado', v: c.units ? money(c.revenue / c.units) : '—', d: c.units && p.units ? delta(c.revenue / c.units, p.revenue / p.units) : null },
        ].map((k) => (
          <div key={k.l} className="card p-4">
            <div className="text-[13px] text-muted">{k.l}</div>
            <div className="mt-1 font-display text-[26px] font-semibold leading-none">{k.v}</div>
            <div className="mt-2"><Delta value={k.d} label="" /></div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Evolución de ventas"><TrendChart data={d.series} height={260} /></Card>
        <Card title="Inventario" subtitle="Ritmo de los últimos 30 días">
          <div className="space-y-3">
            <StockBadge level={level} />
            <dl className="grid grid-cols-2 gap-3 text-[14px]">
              <div><dt className="text-muted">Stock actual</dt><dd className="font-display text-[24px] font-semibold">{d.stock.total === null ? '∞' : num(d.stock.total)}</dd></div>
              <div><dt className="text-muted">Cobertura</dt><dd className="font-display text-[24px] font-semibold">{d.stock.daysOfStock === null ? '—' : `${Math.round(d.stock.daysOfStock)} días`}</dd></div>
              <div><dt className="text-muted">Vendidas en 30 días</dt><dd className="font-medium">{num(d.stock.unitsLast30)}</dd></div>
              <div><dt className="text-muted">Ritmo diario</dt><dd className="font-medium">{num1(d.stock.velocityPerDay)} u./día</dd></div>
            </dl>
            {level === 'low' && <p className="text-[13px] text-muted">Al ritmo actual el stock alcanza para menos de dos semanas: conviene coordinar reposición con Paradise.</p>}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Variantes" className="lg:col-span-1">
          {d.variants.length ? (
            <ul className="divide-y divide-line">
              {d.variants.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                  <span>
                    <span className="block">{v.label ?? 'Única'}</span>
                    <span className="text-[12px] text-muted">{v.sku ?? 'Sin SKU'} · {money(v.price)} · stock {v.stock === null ? '∞' : num(v.stock)}</span>
                  </span>
                  <span className="tnum text-right"><span className="block font-medium">{num(v.units)} u.</span><span className="text-[12px] text-muted">{money(v.revenue)}</span></span>
                </li>
              ))}
            </ul>
          ) : <Empty title="Sin variantes" />}
        </Card>
        <Card title="Estados donde más se vende">
          {d.provinces.length ? <BarList rows={d.provinces.map((g) => ({ key: g.province, label: g.province, value: g.revenue, hint: `${num(g.units)} u.` }))} /> : <Empty title="Sin ventas en el período" />}
        </Card>
        <Card title="Se compra junto con" subtitle="Otros productos de tu marca en los mismos pedidos">
          {d.coPurchase.length ? (
            <BarList rows={d.coPurchase.map((x) => ({ key: x.id, label: x.name, value: x.orders }))} format={(n) => `${num(n)} pedidos`} />
          ) : <Empty title="Aún no hay compras combinadas">Una idea: armar un kit con tus productos más vendidos.</Empty>}
        </Card>
      </div>
    </div>
  );
}
