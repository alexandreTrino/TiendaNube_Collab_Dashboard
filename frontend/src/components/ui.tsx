import type { ReactNode } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, CircleSlash, Infinity as InfinityIcon, Loader2, Minus } from 'lucide-react';
import { pct } from '../lib/format';

export function Card({ title, subtitle, action, children, className = '' }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="font-display text-[17px] font-semibold leading-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** Variación vs. período anterior: color = dirección × si subir es bueno. Nunca solo color: lleva flecha y signo. */
export function Delta({ value, goodWhenUp = true, label = 'vs. período anterior' }: { value: number | null; goodWhenUp?: boolean; label?: string }) {
  if (value === null) return <span className="text-[13px] text-muted">Sin datos previos</span>;
  const flat = Math.abs(value) < 0.005;
  const good = flat ? null : (value > 0) === goodWhenUp;
  const Icon = flat ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-1 text-[13px] ${good === null ? 'text-muted' : good ? 'text-up' : 'text-down'}`}>
      <Icon size={15} aria-hidden />
      <span className="font-medium">{value > 0 ? '+' : ''}{pct(value, Math.abs(value) < 0.1 ? 1 : 0)}</span>
      <span className="text-muted">{label}</span>
    </span>
  );
}

export function Spinner({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-muted" role="status">
      <Loader2 className="animate-spin" size={18} aria-hidden /> {label}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="mt-1 text-[13px] text-muted">{children}</p>}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <div className="rounded-xl border border-line bg-surface-2 p-4 text-[14px]" role="alert">
      No pudimos cargar estos datos. {error instanceof Error ? error.message : ''}
    </div>
  );
}

const LEVEL = {
  ok: { label: 'En stock', Icon: CheckCircle2, cls: 'text-up' },
  low: { label: 'Stock bajo', Icon: AlertTriangle, cls: 'text-[#9a6700] dark:text-[#fbb315]' },
  out: { label: 'Agotado', Icon: CircleSlash, cls: 'text-down' },
  unlimited: { label: 'Ilimitado', Icon: InfinityIcon, cls: 'text-muted' },
} as const;

export function StockBadge({ level }: { level: keyof typeof LEVEL }) {
  const { label, Icon, cls } = LEVEL[level];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium ${cls}`}>
      <Icon size={15} aria-hidden /> {label}
    </span>
  );
}

export function Button({ children, variant = 'primary', className = '', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'soft' }) {
  const base = 'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3.5 text-[14px] font-medium transition-colors disabled:opacity-50';
  const v = {
    primary: 'bg-brand text-brand-ink hover:brightness-110',
    soft: 'bg-brand-soft text-ink hover:brightness-95',
    ghost: 'border border-line bg-surface text-ink hover:bg-surface-2',
  }[variant];
  return <button className={`${base} ${v} ${className}`} {...rest}>{children}</button>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full min-h-[42px] rounded-lg border border-line bg-surface px-3 text-ink placeholder:text-muted focus:border-series';

export function PageTitle({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="font-display text-[28px] font-semibold leading-[1.1] tracking-tight sm:text-[34px]">{title}</h1>
      {children && <p className="mt-1.5 max-w-[70ch] text-muted">{children}</p>}
    </div>
  );
}
