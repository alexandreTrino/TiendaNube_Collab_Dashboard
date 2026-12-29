import { useMemo, useState } from 'react';
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartColumn, ChartSpline } from 'lucide-react';
import type { CostsOverview, CostType, CustomersOverview, HeatCell, Point, Series } from '../api/types';
import { money, moneyCompact, monthLabel, num, pct, shortDate, storage } from '../lib/format';
import { Segmented } from './ui';

type Metric = 'revenue' | 'units' | 'orders';
const METRIC_LABEL: Record<Metric, string> = { revenue: 'Venta neta', units: 'Unidades', orders: 'Pedidos' };
const fmt = (m: Metric, v: number) => (m === 'revenue' ? money(v) : num(v));

function periodLabel(p: string, g: Series['granularity']) {
  if (g === 'month') return monthLabel(p);
  if (g === 'week') return `Sem. ${shortDate(p)}`;
  return shortDate(p);
}

type ChartKind = 'line' | 'bar';
const CHART_KINDS = [
  { id: 'line' as const, label: 'Ver como línea', icon: <ChartSpline size={16} aria-hidden /> },
  { id: 'bar' as const, label: 'Ver como barras', icon: <ChartColumn size={16} aria-hidden /> },
];

/** Serie temporal: período actual (línea o barras) contra el período anterior (línea gris punteada de referencia). */
export function TrendChart({ data, height = 280, showToggle = true }: { data: Series; height?: number; showToggle?: boolean }) {
  const [metric, setMetric] = useState<Metric>('revenue');
  const [kind, setKind] = useState<ChartKind>(() => (storage.get<string>('cd_chart', 'line') === 'bar' ? 'bar' : 'line'));
  const changeKind = (k: ChartKind) => { setKind(k); storage.set('cd_chart', k); };
  const rows = useMemo(
    () => data.current.map((c, i) => ({ label: periodLabel(c.period, data.granularity), period: c.period, cur: c[metric], prev: data.previous[i]?.[metric] ?? null, prevPeriod: data.previous[i]?.period })),
    [data, metric],
  );
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1.5"><i className={`inline-block bg-series ${kind === 'bar' ? 'h-2.5 w-2.5 rounded-[3px]' : 'h-[3px] w-4 rounded'}`} /> Período actual</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block w-4 border-t-2 border-dashed border-[var(--series-prev)]" /> Período anterior</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showToggle && (
            <Segmented label="Métrica" value={metric} onChange={setMetric}
              options={(Object.keys(METRIC_LABEL) as Metric[]).map((m) => ({ id: m, label: METRIC_LABEL[m] }))} />
          )}
          <Segmented label="Tipo de gráfico" iconOnly value={kind} onChange={changeKind} options={CHART_KINDS} />
        </div>
      </div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--line)' }} tick={{ fill: 'var(--muted)', fontSize: 12 }} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} width={metric === 'revenue' ? 64 : 40} tick={{ fill: 'var(--muted)', fontSize: 12 }}
              tickFormatter={(v) => (metric === 'revenue' ? moneyCompact(v) : num(v))} allowDecimals={false} />
            <Tooltip
              cursor={kind === 'bar' ? { fill: 'var(--muted)', fillOpacity: 0.1 } : { stroke: 'var(--muted)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r: any = payload[0].payload;
                return (
                  <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] shadow-lg">
                    <div className="font-medium">{r.label}</div>
                    <div className="mt-1 flex items-center gap-2"><i className="inline-block h-2 w-2 rounded-full bg-series" /> {fmt(metric, r.cur)}</div>
                    {r.prev !== null && (
                      <div className="flex items-center gap-2 text-muted"><i className="inline-block h-2 w-2 rounded-full bg-[var(--series-prev)]" /> {fmt(metric, r.prev)} <span>({r.prevPeriod ? periodLabel(r.prevPeriod, data.granularity) : ''})</span></div>
                    )}
                  </div>
                );
              }}
            />
            {kind === 'bar' && <Bar dataKey="cur" fill="var(--series-1)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />}
            <Line type="monotone" dataKey="prev" stroke="var(--series-prev)" strokeWidth={1.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            {kind === 'line' && (
              <Area type="monotone" dataKey="cur" stroke="var(--series-1)" strokeWidth={2} fill="var(--series-1)" fillOpacity={0.1}
                activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export const COST_META: { id: CostType; label: string; color: string }[] = [
  { id: 'discounts', label: 'Descuentos y promociones', color: 'var(--cost-discounts)' },
  { id: 'shipping', label: 'Envíos', color: 'var(--cost-shipping)' },
  { id: 'platform', label: 'Costo de Tienda Nube', color: 'var(--cost-platform)' },
  { id: 'payment', label: 'Comisión del medio de pago', color: 'var(--cost-payment)' },
];

/** Gastos por día, semana o mes, apilados por tipo. */
export function CostsChart({ data, height = 280 }: { data: CostsOverview; height?: number }) {
  const rows = data.series.map((p) => ({ ...p, label: periodLabel(p.period, data.granularity) }));
  const stack = [...COST_META].reverse();
  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        {COST_META.map((m) => (
          <li key={m.id} className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: m.color }} /> {m.label}</li>
        ))}
      </ul>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="25%" stackOffset="sign">
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--line)' }} tick={{ fill: 'var(--muted)', fontSize: 12 }} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} width={64} tick={{ fill: 'var(--muted)', fontSize: 12 }} tickFormatter={moneyCompact} />
            <Tooltip
              cursor={{ fill: 'var(--muted)', fillOpacity: 0.1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r: any = payload[0].payload;
                return (
                  <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] shadow-lg">
                    <div className="mb-1 flex justify-between gap-6 font-medium"><span>{r.label}</span><span className="tnum">{money(COST_META.reduce((s, m) => s + r[m.id], 0))}</span></div>
                    {COST_META.map((m) => (
                      <div key={m.id} className="flex items-center gap-2"><i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: m.color }} /> <span className="text-muted">{m.label}</span> <span className="tnum ml-auto pl-4">{money(r[m.id])}</span></div>
                    ))}
                  </div>
                );
              }}
            />
            {/* Descuentos arriba: el orden de la leyenda se lee de arriba hacia abajo. */}
            {stack.map((m) => <Bar key={m.id} dataKey={m.id} stackId="g" fill={m.color} stroke="var(--surface)" strokeWidth={1} maxBarSize={24} isAnimationActive={false} />)}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Clientes nuevos (abajo) y que regresaron (arriba) por día, semana o mes. */
export function CustomersChart({ data, height = 280 }: { data: CustomersOverview['series']; height?: number }) {
  const rows = data.points.map((p) => ({ ...p, label: periodLabel(p.period, data.granularity) }));
  return (
    <div>
      <div className="mb-2 flex items-center gap-4 text-[13px] text-muted">
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-series" /> Nuevos</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--series-2)]" /> Regresaron</span>
      </div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="25%">
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--line)' }} tick={{ fill: 'var(--muted)', fontSize: 12 }} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} width={32} tick={{ fill: 'var(--muted)', fontSize: 12 }} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: 'var(--muted)', fillOpacity: 0.1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r: any = payload[0].payload;
                return (
                  <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] shadow-lg">
                    <div className="font-medium">{r.label}</div>
                    <div className="mt-1 flex items-center gap-2"><i className="inline-block h-[3px] w-3 rounded bg-series" /> <b>{num(r.newCustomers)}</b> <span className="text-muted">nuevos</span></div>
                    <div className="flex items-center gap-2"><i className="inline-block h-[3px] w-3 rounded bg-[var(--series-2)]" /> <b>{num(r.returning)}</b> <span className="text-muted">regresaron</span></div>
                  </div>
                );
              }}
            />
            <Bar dataKey="newCustomers" stackId="c" fill="var(--series-1)" stroke="var(--surface)" strokeWidth={1} maxBarSize={24} isAnimationActive={false} />
            <Bar dataKey="returning" stackId="c" fill="var(--series-2)" stroke="var(--surface)" strokeWidth={1} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Retención por mes de la primera compra: cada celda dice qué parte volvió a comprar N meses después. */
export function CohortTable({ rows }: { rows: CustomersOverview['cohorts'] }) {
  const max = Math.max(...rows.flatMap((r) => r.retention.map((v) => v ?? 0)), 0.01);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] border-separate border-spacing-[3px] text-[13px]">
        <thead>
          <tr className="text-left text-[12px] text-muted">
            <th className="font-medium">Primera compra</th><th className="pr-2 text-right font-medium">Clientes</th>
            {rows[0]?.retention.map((_, i) => <th key={i} className="text-center font-medium">{i + 1} {i ? 'meses' : 'mes'} después</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.month}>
              <th scope="row" className="py-1 text-left font-medium">{monthLabel(r.month)}</th>
              <td className="tnum pr-2 text-right">{num(r.customers)}</td>
              {r.retention.map((v, i) => (
                <td key={i} className="tnum h-8 rounded-[4px] text-center" title={v === null ? undefined : `${Math.round(v * r.customers)} de ${r.customers} clientes`}
                  style={v === null ? undefined : { background: `color-mix(in srgb, var(--series-1) ${Math.round((v / max) * 45)}%, var(--surface-2))` }}>
                  {v === null ? '' : pct(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Mini serie para las tarjetas de KPI (sin ejes). */
export function Sparkline({ points, metric }: { points: Point[]; metric: Metric }) {
  const w = 88, h = 30;
  const vals = points.map((p) => p[metric]);
  const max = Math.max(...vals, 1);
  if (vals.length < 2) return null;
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${((i / (vals.length - 1)) * w).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden className="overflow-visible">
      <path d={d} fill="none" stroke="var(--series-1)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
    </svg>
  );
}

/** Ranking en barras horizontales (HTML): etiqueta, barra proporcional y valor al final. */
export function BarList({ rows, format = money, onSelect }: { rows: { key: string | number; label: string; value: number; hint?: string }[]; format?: (n: number) => string; onSelect?: (key: string | number) => void }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const inner = (
          <>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-[14px]">
              <span className="truncate">{r.label}</span>
              <span className="tnum shrink-0 font-medium">{format(r.value)}</span>
            </div>
            <div className="h-2 rounded-full bg-brand-soft" title={r.hint}>
              <div className="h-2 rounded-full bg-series" style={{ width: `${Math.max((r.value / max) * 100, r.value > 0 ? 1.5 : 0)}%` }} />
            </div>
            {r.hint && <div className="mt-0.5 text-[12px] text-muted">{r.hint}</div>}
          </>
        );
        return (
          <li key={r.key}>
            {onSelect ? <button className="block w-full rounded-md text-left hover:bg-surface-2" onClick={() => onSelect(r.key)}>{inner}</button> : inner}
          </li>
        );
      })}
    </ul>
  );
}

const DOWS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
/** Mapa de calor día × hora (escala secuencial de un solo tono). */
export function Heatmap({ cells }: { cells: HeatCell[] }) {
  const grid = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c]));
  const max = Math.max(...cells.map((c) => c.orders), 1);
  const ramp = ['var(--surface-2)', '#cdeedb', '#9fdcb9', '#6cc596', '#3fa874', '#1d7a57', '#0f5a3f'];
  const color = (n: number) => (n === 0 ? ramp[0] : ramp[Math.min(ramp.length - 1, 1 + Math.floor((n / max) * (ramp.length - 1.01)))]);
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[560px] gap-[3px]" style={{ gridTemplateColumns: '36px repeat(24, minmax(0,1fr))' }}>
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className="text-center text-[11px] text-muted">{h % 3 === 0 ? `${h}h` : ''}</span>
        ))}
        {DOWS.map((d, i) => (
          <div key={d} className="contents">
            <span className="text-[12px] leading-[22px] text-muted">{d}</span>
            {Array.from({ length: 24 }, (_, h) => {
              const c = grid.get(`${i + 1}-${h}`);
              const n = c?.orders ?? 0;
              return (
                <span key={h} className="h-[22px] rounded-[4px]" style={{ background: color(n) }}
                  title={`${d} ${h}:00–${h}:59 · ${n} pedido(s)${c ? ` · ${money(c.revenue)}` : ''}`} />
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[12px] text-muted">
        Menos {ramp.slice(1).map((c) => <i key={c} className="inline-block h-3 w-4 rounded-[3px]" style={{ background: c }} />)} Más pedidos
      </div>
    </div>
  );
}

/** Barra segmentada (un todo dividido en partes) con leyenda. */
export function SegmentedBar({ parts }: { parts: { label: string; value: number; color: string; display: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div>
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label}: ${p.display}`).join(', ')}>
        {parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${p.display}`} />
        ))}
      </div>
      <ul className={`mt-3 grid gap-x-6 gap-y-2 text-[13px] ${parts.length > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
            <span className="text-muted">{p.label}</span>
            <span className="tnum ml-auto font-medium sm:ml-0">{p.display}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
