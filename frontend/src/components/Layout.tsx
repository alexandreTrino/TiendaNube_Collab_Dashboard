import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Boxes, Building2, HeartHandshake, LogOut, Menu, Package, Percent, ReceiptText, RefreshCw, UserRound, Users, X } from 'lucide-react';
import { get, IS_DEMO } from '../api/client';
import type { AdminBrand } from '../api/types';
import { useBrandAccess, useFilters, useSession } from '../lib/session';
import { FiltersBar } from './FiltersBar';

const NAV = [
  { to: '/', label: 'Resumen', icon: BarChart3, end: true },
  { to: '/productos', label: 'Productos', icon: Package },
  { to: '/ventas', label: 'Ventas', icon: ReceiptText },
  { to: '/clientes', label: 'Clientes', icon: HeartHandshake },
  { to: '/inventario', label: 'Inventario', icon: Boxes },
  { to: '/perfil', label: 'Perfil', icon: UserRound },
];
const ADMIN = [
  { to: '/admin/marcas', label: 'Marcas', icon: Building2 },
  { to: '/admin/usuarios', label: 'Usuarios', icon: Users },
  { to: '/admin/gastos', label: 'Gastos y comisiones', icon: Percent },
  { to: '/admin/sync', label: 'Sincronización', icon: RefreshCw },
];

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-display font-semibold tracking-tight ${className}`}>
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="9" fill="var(--leaf)" />
        <path d="M8 23c0-8 7-13 16-13-1 9-7 14-16 13z" fill="var(--brand)" />
        <path d="M9 23c4-4 7-6 11-8" stroke="var(--leaf)" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </svg>
      <span>Paradise <span className="font-normal opacity-80">Collab</span></span>
    </span>
  );
}

function NavItem({ to, label, icon: Icon, end, onClick }: { to: string; label: string; icon: any; end?: boolean; onClick?: () => void }) {
  return (
    <NavLink to={to} end={end} onClick={onClick}
      className={({ isActive }) => `flex min-h-[42px] items-center gap-3 rounded-lg px-3 text-[14px] transition-colors ${isActive ? 'bg-white/12 font-medium text-white' : 'text-white/75 hover:bg-white/8 hover:text-white'}`}>
      <Icon size={18} aria-hidden /> {label}
    </NavLink>
  );
}

function BrandSwitcher() {
  const { me } = useSession();
  const { f, set } = useFilters();
  const q = useQuery({ queryKey: ['admin-brands'], queryFn: () => get<AdminBrand[]>('/admin/brands'), enabled: me?.user.role === 'admin' });
  if (me?.user.role !== 'admin') return null;
  const active = (q.data ?? []).filter((b) => b.active);
  return (
    <label className="block px-3">
      <span className="mb-1 block text-[12px] text-white/60">Viendo como marca</span>
      <select value={f.brandId ?? active[0]?.id ?? ''} onChange={(e) => set({ brandId: Number(e.target.value) })}
        className="w-full min-h-[40px] rounded-lg border border-white/15 bg-white/10 px-2 text-[14px] text-white">
        {active.map((b) => <option key={b.id} value={b.id} className="text-black">{b.name}</option>)}
      </select>
    </label>
  );
}

export function Layout() {
  const { me, logout } = useSession();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const access = useBrandAccess();
  const isAdmin = access.isAdmin;
  const nav = NAV.filter((n) => n.to !== '/clientes' || access.panel || isAdmin);
  // La ficha de un cliente muestra todo su historial: no depende del período.
  const showFilters = !/^\/(admin|perfil|inventario|clientes\/)/.test(loc.pathname);
  const close = () => setOpen(false);
  const brandName = me?.brand?.name;

  const sidebar: ReactNode = (
    <div className="flex h-full flex-col gap-5 bg-brand px-3 py-5 text-white">
      <div className="flex items-center justify-between px-2">
        <Logo className="text-[17px] text-white" />
        <button className="rounded-md p-2 lg:hidden" onClick={close} aria-label="Cerrar menú"><X size={20} /></button>
      </div>
      {brandName && (
        <div className="mx-2 rounded-xl bg-white/8 px-3 py-3">
          <div className="text-[12px] text-white/60">Marca</div>
          <div className="font-display text-[18px] font-semibold">{brandName}</div>
        </div>
      )}
      <BrandSwitcher />
      <nav className="space-y-1" aria-label="Principal">
        {nav.map((n) => <NavItem key={n.to} {...n} onClick={close} />)}
      </nav>
      {isAdmin && (
        <nav className="space-y-1" aria-label="Administración">
          <div className="px-3 pb-1 text-[12px] text-white/50">Administración Paradise</div>
          {ADMIN.map((n) => <NavItem key={n.to} {...n} onClick={close} />)}
        </nav>
      )}
      <div className="mt-auto space-y-2 px-2">
        <div className="truncate text-[13px] text-white/70">{me?.user.name}<br /><span className="text-white/50">{me?.user.email}</span></div>
        <button onClick={logout} className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2 text-[14px] text-white/80 hover:bg-white/8 hover:text-white">
          <LogOut size={17} aria-hidden /> Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={close} />
          <aside className="absolute inset-y-0 left-0 w-[264px]">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {IS_DEMO && (
          <div className="bg-accent px-4 py-1.5 text-center text-[13px] font-medium text-white">
            Prototipo con datos de demostración: las cifras no son ventas reales.
          </div>
        )}
        <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
          <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
            <button className="rounded-lg border border-line p-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menú"><Menu size={20} /></button>
            <span className="lg:hidden"><Logo className="text-[16px]" /></span>
            {showFilters && <FiltersBar />}
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-6 sm:px-6">
          <Outlet />
        </main>
        <footer className="mx-auto w-full max-w-[1240px] px-4 pb-6 text-[12px] text-muted sm:px-6">
          Datos de la tienda Paradise MX en Tienda Nube.{' '}
          {access.contact
            ? 'Los datos personales de los clientes son confidenciales: úsalos solo para atenderlos y no los compartas.'
            : 'Por privacidad, aquí no se muestran datos personales de los clientes.'}
        </footer>
      </div>
    </div>
  );
}
