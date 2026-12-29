import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../api/client';
import type { AdminBrand, Me } from '../api/types';
import { addDays, storage, todayMx } from './format';

// ---------- Sesión ----------

interface SessionCtx {
  me: Me | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => void;
}
const Ctx = createContext<SessionCtx>(null!);

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['me'],
    queryFn: () => get<Me>('/auth/me').catch((e) => (e.status === 401 ? null : Promise.reject(e))),
    staleTime: 60_000,
    retry: false,
  });
  const value: SessionCtx = {
    me: q.data ?? null,
    loading: q.isLoading,
    login: async (email, password) => {
      await post('/auth/login', { email, password });
      qc.clear();
      await q.refetch();
    },
    logout: async () => {
      await post('/auth/logout');
      qc.clear();
      qc.setQueryData(['me'], null);
    },
    refresh: () => q.refetch(),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useSession = () => useContext(Ctx);

// ---------- Filtros globales ----------

export type Preset = '7d' | '30d' | '90d' | 'mtd' | 'lastMonth' | 'ytd' | '12m' | 'custom';
export type StatusFilter = 'confirmed' | 'pending' | 'cancelled' | 'all';
export interface FiltersState { preset: Preset; from: string; to: string; status: StatusFilter; province: string; brandId: number | null }

export const PRESETS: { id: Preset; label: string }[] = [
  { id: '7d', label: 'Últimos 7 días' }, { id: '30d', label: 'Últimos 30 días' }, { id: '90d', label: 'Últimos 90 días' },
  { id: 'mtd', label: 'Este mes' }, { id: 'lastMonth', label: 'Mes pasado' }, { id: 'ytd', label: 'Este año' },
  { id: '12m', label: 'Últimos 12 meses' }, { id: 'custom', label: 'Personalizado' },
];

export function presetRange(p: Preset, today = todayMx()): { from: string; to: string } {
  switch (p) {
    case '7d': return { from: addDays(today, -6), to: today };
    case '90d': return { from: addDays(today, -89), to: today };
    case 'mtd': return { from: `${today.slice(0, 8)}01`, to: today };
    case 'lastMonth': {
      const firstThis = `${today.slice(0, 8)}01`;
      const lastPrev = addDays(firstThis, -1);
      return { from: `${lastPrev.slice(0, 8)}01`, to: lastPrev };
    }
    case 'ytd': return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case '12m': return { from: addDays(today, -364), to: today };
    default: return { from: addDays(today, -29), to: today };
  }
}

interface FiltersCtx { f: FiltersState; set: (patch: Partial<FiltersState>) => void; params: Record<string, string | number | undefined> }
const FCtx = createContext<FiltersCtx>(null!);

export function FiltersProvider({ children }: { children: ReactNode }) {
  const [f, setF] = useState<FiltersState>(() => {
    const saved = storage.get<Partial<FiltersState>>('cd_filters', {});
    const preset = saved.preset ?? '30d';
    const range = preset === 'custom' && saved.from && saved.to ? { from: saved.from, to: saved.to } : presetRange(preset);
    return { preset, ...range, status: saved.status ?? 'confirmed', province: '', brandId: saved.brandId ?? null };
  });
  const set = (patch: Partial<FiltersState>) =>
    setF((old) => {
      const next = { ...old, ...patch };
      if (patch.preset && patch.preset !== 'custom') Object.assign(next, presetRange(patch.preset));
      storage.set('cd_filters', { preset: next.preset, from: next.from, to: next.to, status: next.status, brandId: next.brandId });
      return next;
    });
  const params = useMemo(
    () => ({ from: f.from, to: f.to, status: f.status, province: f.province || undefined, brandId: f.brandId ?? undefined }),
    [f],
  );
  return <FCtx.Provider value={{ f, set, params }}>{children}</FCtx.Provider>;
}
export const useFilters = () => useContext(FCtx);

/** Qué puede ver la marca actual (la del usuario, o la que un admin está viendo): sus clientes y sus gastos. */
export function useBrandAccess(): { panel: boolean; contact: boolean; costs: boolean; isAdmin: boolean } {
  const { me } = useSession();
  const { f } = useFilters();
  const isAdmin = me?.user.role === 'admin';
  const q = useQuery({ queryKey: ['admin-brands'], queryFn: () => get<AdminBrand[]>('/admin/brands'), enabled: isAdmin });
  const active = (q.data ?? []).filter((b) => b.active);
  const b = isAdmin ? active.find((x) => x.id === f.brandId) ?? active[0] : me?.brand;
  return { panel: b?.customersPanel ?? false, contact: b?.customersContact ?? false, costs: b?.showCosts ?? false, isAdmin };
}

/** Consulta al dashboard con los filtros globales aplicados. */
export function useDash<T>(path: string, extra: Record<string, string | number | undefined> = {}, enabled = true) {
  const { params } = useFilters();
  const all = { ...params, ...extra };
  return useQuery({ queryKey: ['dash', path, all], queryFn: () => get<T>(`/dashboard${path}`, all), enabled, placeholderData: (prev) => prev });
}
