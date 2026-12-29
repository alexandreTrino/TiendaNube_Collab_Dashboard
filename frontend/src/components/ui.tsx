import { useId, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, CircleHelp, CircleSlash, Infinity as InfinityIcon, Loader2, Minus } from 'lucide-react';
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

/** Tarjeta de indicador. `note` reemplaza la comparación cuando el dato no depende del período. */
export function Kpi({ label, value, d = null, goodWhenUp = true, spark, note }: { label: string; value: string; d?: number | null; goodWhenUp?: boolean; spark?: ReactNode; note?: string }) {
  return (
    <div className="card flex flex-col justify-between gap-2 p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="flex items-end justify-between gap-2">
        <div className="font-display text-[26px] font-semibold leading-none">{value}</div>
        {spark}
      </div>
      {note ? <span className="text-[13px] text-muted">{note}</span> : <Delta value={d} goodWhenUp={goodWhenUp} label="" />}
    </div>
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
  unlimited: { label: 'Sin límite', Icon: InfinityIcon, cls: 'text-muted' },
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

/**
 * Ícono de ayuda con una explicación que aparece al pasar el mouse, al enfocarlo con el teclado
 * o al tocarlo en el celular. Se coloca dentro de un contenedor con `relative`.
 */
export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-label={`Más información: ${label}`}
        aria-describedby={open ? id : undefined}
        // Solo el mouse abre y cierra al pasar: en pantallas táctiles el navegador simula una salida justo después del toque.
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOpen(true); }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') setOpen(false); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
        className="-my-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:text-ink focus-visible:text-ink"
      >
        <CircleHelp size={15} aria-hidden="true" />
      </button>
      {open && (
        <span role="tooltip" id={id} className="absolute left-0 top-7 z-30 w-max max-w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-[13px] font-normal leading-snug text-ink shadow-lg sm:max-w-[360px]">
          {children}
        </span>
      )}
    </>
  );
}

export function Field({ label, children, hint, help, htmlFor }: { label: string; children: ReactNode; hint?: string; help?: ReactNode; htmlFor?: string }) {
  if (!help) {
    return (
      <label className="block">
        <span className="mb-1 block text-[13px] font-medium text-muted">{label}</span>
        {children}
        {hint && <span className="mt-1 block text-[12px] text-muted">{hint}</span>}
      </label>
    );
  }
  // Con ayuda, el botón queda fuera de la etiqueta para que la etiqueta siga apuntando al campo.
  return (
    <div className="relative">
      <div className="mb-1 flex items-center gap-1">
        <label htmlFor={htmlFor} className="text-[13px] font-medium text-muted">{label}</label>
        <HelpTip label={label}>{help}</HelpTip>
      </div>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-muted">{hint}</span>}
    </div>
  );
}

/** Casilla con texto y, opcionalmente, ayuda. */
export function CheckField({ label, help, checked, onChange, id }: { label: string; help?: ReactNode; checked: boolean; onChange: React.ChangeEventHandler<HTMLInputElement>; id: string }) {
  return (
    <div className="relative flex items-center gap-1">
      <label htmlFor={id} className="flex min-h-[32px] items-center gap-2 text-[14px]">
        <input id={id} type="checkbox" checked={checked} onChange={onChange} className="h-4 w-4" /> {label}
      </label>
      {help && <HelpTip label={label}>{help}</HelpTip>}
    </div>
  );
}

/** Selector de una opción entre pocas. Con `iconOnly`, el nombre va en la etiqueta accesible y en el globo del mouse. */
export function Segmented<T extends string>({ options, value, onChange, label, iconOnly = false }: {
  options: { id: T; label: string; icon?: ReactNode }[]; value: T; onChange: (id: T) => void; label: string; iconOnly?: boolean;
}) {
  return (
    <div className="inline-flex rounded-lg border border-line p-0.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          aria-label={iconOnly ? o.label : undefined} title={iconOnly ? o.label : undefined}
          className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md ${iconOnly ? 'px-2' : 'px-2.5'} text-[13px] ${value === o.id ? 'bg-brand text-brand-ink' : 'text-muted hover:text-ink'}`}>
          {o.icon}{!iconOnly && o.label}
        </button>
      ))}
    </div>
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
