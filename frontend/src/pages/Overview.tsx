import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Lightbulb, TrendingDown, TrendingUp } from 'lucide-react';
import type { GeoRow, HeatCell, Insight, ProductRow, Series, Summary } from '../api/types';
import { BarList, Heatmap, SegmentedBar, Sparkline, TrendChart } from '../components/charts';
import { Card, Delta, Empty, ErrorBox, Spinner } from '../components/ui';
import { dateTime, delta, money, num, num1, pct, shortDate } from '../lib/format';
import { PRESETS, useDash, useFilters } from '../lib/session';

const TONE = {
  positive: { Icon: TrendingUp, cls: 'bg-brand-soft text-up' },
  negative: { Icon: TrendingDown, cls: 'bg-[color-mix(in_srgb,var(--down)_12%,transparent)] text-down' },
  warning: { Icon: AlertTriangle, cls: 'bg-[color-mix(in_srgb,var(--warn)_22%,transparent)] text-[#8a5a00] dark:text-[#fbb315]' },
  neutral: { Icon: Lightbulb, cls: 'bg-surface-2 text-muted' },
};

function Kpi({ label, value, d, goodWhenUp = true, spark }: { label: string; value: string; d: number | null; goodWhenUp?: boolean; spark?: React.ReactNode }) {
  return (
    <div className="card flex flex-col justify-between gap-2 p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="flex items-end justify-between gap-2">
        <div className="font-display text-[26px] font-semibold leading-none">{value}</div>
        {spark}
      </div>
      <Delta value={d} goodWhenUp={goodWhenUp} label="" />
    </div>
  );
}

export default function Overview() {
  const { f } = useFilters();
  const nav = useNavigate();
  const summary = useDash<Summary>('/summary');
  const series = useDash<Series>('/timeseries');
  const products = useDash<ProductRow[]>('/products');
  const geo = useDash<GeoRow[]>('/geo');
  const heat = useDash<HeatCell[]>('/heatmap');
  const insights = useDash<Insight[]>('/insights');

  if (summary.error) return <ErrorBox error={summary.error} />;
  if (!summary.data || !series.data) return <Spinner />;
  const s = summary.data;
  const c = s.current, p = s.previous;
  const preset = PRESETS.find((x) => x.id === f.preset);
  const periodText = f.preset === 'custom' ? `del ${shortDate(s.period.from, true)} al ${shortDate(s.period.to, true)}` : preset?.label.toLowerCase();
  const verb = f.status === 'confirmed' ? 'Vendiste' : f.status === 'pending' ? 'Tienes pendiente' : f.status === 'cancelled' ? 'Se cancelaron' : 'Pedidos por';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[26px] font-semibold leading-[1.1] tracking-tight sm:text-[34px]">
          {verb} {money(c.revenue)} {periodText ? `en ${periodText.replace(/^últimos/, 'los últimos')}` : ''}
        </h1>
        <p className="mt-1.5 text-[14px] text-muted">
          {shortDate(s.period.from, true)} – {shortDate(s.period.to, true)} · comparado con {shortDate(s.previousPeriod.from)} – {shortDate(s.previousPeriod.to, true)}
          {s.lastSync && <> · actualizado {dateTime(s.lastSync)}</>}
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-[13px] text-muted">Venta neta (después de descuentos, sin envío)</div>
              <div className="font-display text-[48px] font-semibold leading-none tracking-tight sm:text-[52px]">{money(c.revenue)}</div>
              <div className="mt-1.5"><Delta value={delta(c.revenue, p.revenue)} /></div>
            </div>
          </div>
          <TrendChart data={series.data} />
        </Card>
        <div className="grid grid-cols-2 gap-4">
          <Kpi label="Pedidos" value={num(c.orders)} d={delta(c.orders, p.orders)} spark={<Sparkline points={series.data.current} metric="orders" />} />
          <Kpi label="Unidades" value={num(c.units)} d={delta(c.units, p.units)} spark={<Sparkline points={series.data.current} metric="units" />} />
          <Kpi label="Ticket promedio" value={money(c.avgTicket)} d={delta(c.avgTicket, p.avgTicket)} />
          <Kpi label="Unidades por pedido" value={num1(c.unitsPerOrder)} d={delta(c.unitsPerOrder, p.unitsPerOrder)} />
          <Kpi label="Descuentos aplicados" value={money(c.discount)} d={delta(c.discount, p.discount)} goodWhenUp={false} />
          <Kpi label="Productos vendidos" value={num(c.productsSold)} d={delta(c.productsSold, p.productsSold)} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Lo que dicen tus números" subtitle="Lecturas automáticas del período seleccionado">
          {insights.data ? (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {insights.data.map((i, k) => {
                const { Icon, cls } = TONE[i.tone];
                return (
                  <li key={k} className="flex gap-3 rounded-xl border border-line p-3">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${cls}`}><Icon size={18} aria-hidden /></span>
                    <div>
                      <div className="text-[14px] font-medium leading-snug">{i.title}</div>
                      <div className="mt-0.5 text-[13px] text-muted">{i.detail}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <Spinner />}
        </Card>
        <div className="grid gap-4">
          {s.goal && (
            <Card title="Meta del mes" subtitle={`Faltan ${s.goal.daysLeft} día(s) para cerrar el mes`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-[28px] font-semibold">{money(s.goal.monthToDate)}</span>
                <span className="text-[14px] text-muted">de {money(s.goal.goal)}</span>
              </div>
              <div className="mt-2 h-3 rounded-full bg-brand-soft" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.goal.progress * 100)} aria-label="Avance de la meta">
                <div className="h-3 rounded-full bg-series" style={{ width: `${Math.min(s.goal.progress, 1) * 100}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap justify-between gap-2 text-[13px]">
                <span className="font-medium">{pct(s.goal.progress)} logrado</span>
                <span className={s.goal.projected >= s.goal.goal ? 'text-up' : 'text-muted'}>
                  Proyección al cierre: {money(s.goal.projected)} {s.goal.projected >= s.goal.goal ? '(meta alcanzable)' : ''}
                </span>
              </div>
            </Card>
          )}
          {s.payout && (
            <Card title="Liquidación estimada" subtitle="Venta neta del período menos la comisión acordada con Paradise">
              <dl className="space-y-1.5 text-[14px]">
                <div className="flex justify-between"><dt className="text-muted">Venta neta</dt><dd className="tnum">{money(c.revenue)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Comisión Paradise ({pct(s.payout.commissionRate)})</dt><dd className="tnum">−{money(s.payout.commission)}</dd></div>
                <div className="flex justify-between border-t border-line pt-1.5 text-[16px] font-semibold"><dt>Para tu marca</dt><dd className="tnum">{money(s.payout.payout)}</dd></div>
              </dl>
              <p className="mt-2 text-[12px] text-muted">Estimación informativa; el corte oficial lo envía Paradise.</p>
            </Card>
          )}
          <Card title="Estado de los pedidos" subtitle="Pedidos con tus productos en el período">
            <SegmentedBar parts={[
              { label: 'Pagados', value: s.byStatus.confirmed.orders, color: 'var(--series-1)', display: num(s.byStatus.confirmed.orders) },
              { label: 'Pendientes', value: s.byStatus.pending.orders, color: '#fbb315', display: num(s.byStatus.pending.orders) },
              { label: 'Cancelados', value: s.byStatus.cancelled.orders, color: '#dc3c3d', display: num(s.byStatus.cancelled.orders) },
            ]} />
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Productos más vendidos" subtitle="Por venta neta" action={<button className="text-[13px] font-medium text-series hover:underline" onClick={() => nav('/productos')}>Ver todos</button>}>
          {products.data ? (
            products.data.some((x) => x.revenue > 0) ? (
              <BarList rows={products.data.filter((x) => x.revenue > 0).slice(0, 6).map((x) => ({ key: x.id, label: x.name, value: x.revenue, hint: `${num(x.units)} u. · ${pct(x.share)} del total` }))}
                onSelect={(id) => nav(`/productos/${id}`)} />
            ) : <Empty title="Sin ventas en el período" />
          ) : <Spinner />}
        </Card>
        <Card title="¿Dónde se vende?" subtitle="Estados de México por venta neta">
          {geo.data ? (
            geo.data.length ? (
              <BarList rows={geo.data.slice(0, 8).map((g) => ({ key: g.province, label: g.province, value: g.revenue, hint: `${num(g.orders)} pedidos · ${c.revenue ? pct(g.revenue / c.revenue) : '0%'}` }))} />
            ) : <Empty title="Sin ventas en el período" />
          ) : <Spinner />}
        </Card>
      </div>

      <Card title="¿Cuándo compran?" subtitle="Pedidos por día de la semana y hora (hora del centro de México)">
        {heat.data ? <Heatmap cells={heat.data} /> : <Spinner />}
      </Card>
    </div>
  );
}
