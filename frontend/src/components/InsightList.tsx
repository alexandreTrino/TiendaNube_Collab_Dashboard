import { AlertTriangle, ArrowRight, Lightbulb, TrendingDown, TrendingUp } from 'lucide-react';
import type { Insight } from '../api/types';

const TONE = {
  positive: { Icon: TrendingUp, cls: 'bg-brand-soft text-up' },
  negative: { Icon: TrendingDown, cls: 'bg-[color-mix(in_srgb,var(--down)_12%,transparent)] text-down' },
  warning: { Icon: AlertTriangle, cls: 'bg-[color-mix(in_srgb,var(--warn)_22%,transparent)] text-[#8a5a00] dark:text-[#fbb315]' },
  neutral: { Icon: Lightbulb, cls: 'bg-surface-2 text-muted' },
};

/** Lecturas automáticas. Si `actionFor` devuelve algo, la lectura lleva un enlace para actuar sobre ella. */
export function InsightList<T extends Insight>({ items, actionFor }: { items: T[]; actionFor?: (i: T) => { label: string; run: () => void } | null }) {
  return (
    <ul className="grid gap-2.5 sm:grid-cols-2">
      {items.map((i, k) => {
        const { Icon, cls } = TONE[i.tone];
        const action = actionFor?.(i);
        return (
          <li key={k} className="flex gap-3 rounded-xl border border-line p-3">
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${cls}`}><Icon size={18} aria-hidden /></span>
            <div>
              <div className="text-[14px] font-medium leading-snug">{i.title}</div>
              <div className="mt-0.5 text-[13px] text-muted">{i.detail}</div>
              {action && (
                <button onClick={action.run} className="-ml-1 mt-1 inline-flex min-h-[28px] items-center gap-1 rounded px-1 text-[13px] font-medium text-series hover:underline">
                  {action.label} <ArrowRight size={14} aria-hidden />
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
