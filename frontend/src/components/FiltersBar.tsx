import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Filter, MapPin } from 'lucide-react';
import { get } from '../api/client';
import { PRESETS, useFilters, type Preset, type StatusFilter } from '../lib/session';
import { shortDate } from '../lib/format';
import { useLocation } from 'react-router-dom';

const STATUS: { id: StatusFilter; label: string }[] = [
  { id: 'confirmed', label: 'Ventas pagadas' },
  { id: 'pending', label: 'Pendientes de pago' },
  { id: 'cancelled', label: 'Canceladas / reembolsadas' },
  { id: 'all', label: 'Todos los pedidos' },
];

const sel = 'min-h-[40px] rounded-lg border border-line bg-surface pl-8 pr-2 text-[14px] text-ink';

export function FiltersBar() {
  const { f, set, params } = useFilters();
  // En Clientes solo cuentan los pedidos pagados, así que el estado del pedido no aplica.
  const showStatus = !useLocation().pathname.startsWith('/clientes');
  const provinces = useQuery({
    queryKey: ['provinces', params.brandId],
    queryFn: () => get<string[]>('/dashboard/provinces', { brandId: params.brandId }),
    staleTime: 300_000,
  });
  return (
    // En celular: una sola fila que se desliza con el dedo y llega a los bordes de la pantalla.
    // En escritorio (lg): fila normal que se acomoda en varias líneas si hace falta.
    <div
      role="group"
      aria-label="Filtros"
      className="no-scrollbar -mx-4 flex w-[calc(100%+2rem)] snap-x snap-proximity items-center gap-2 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 [mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)] sm:-mx-6 sm:w-[calc(100%+3rem)] sm:scroll-px-6 sm:px-6 lg:mx-0 lg:w-auto lg:flex-1 lg:flex-wrap lg:overflow-visible lg:px-0 lg:[mask-image:none]"
    >
      <div className="relative shrink-0 snap-start">
        <CalendarDays size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
        <select aria-label="Período" value={f.preset} onChange={(e) => set({ preset: e.target.value as Preset })} className={sel}>
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </div>
      {f.preset === 'custom' ? (
        <div className="flex shrink-0 snap-start items-center gap-1.5">
          <input type="date" aria-label="Desde" value={f.from} max={f.to} onChange={(e) => e.target.value && set({ from: e.target.value })}
            className="min-h-[40px] rounded-lg border border-line bg-surface px-2 text-[14px]" />
          <span className="text-muted">–</span>
          <input type="date" aria-label="Hasta" value={f.to} min={f.from} onChange={(e) => e.target.value && set({ to: e.target.value })}
            className="min-h-[40px] rounded-lg border border-line bg-surface px-2 text-[14px]" />
        </div>
      ) : (
        <span className="hidden shrink-0 text-[13px] text-muted sm:inline">{shortDate(f.from, true)} – {shortDate(f.to, true)}</span>
      )}
      {showStatus && <div className="relative shrink-0 snap-start">
        <Filter size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
        <select aria-label="Estado de los pedidos" value={f.status} onChange={(e) => set({ status: e.target.value as StatusFilter })} className={sel}>
          {STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>}
      <div className="relative shrink-0 snap-start">
        <MapPin size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
        <select aria-label="Estado de envío" value={f.province} onChange={(e) => set({ province: e.target.value })} className={`${sel} max-w-[190px]`}>
          <option value="">Todo México</option>
          {(provinces.data ?? []).map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>
    </div>
  );
}
