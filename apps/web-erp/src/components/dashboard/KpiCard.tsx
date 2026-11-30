import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Sparkline } from './Sparkline';

export function KpiCard({
  label,
  value,
  currency,
  sub,
  icon: Icon,
  tone = 'neutral',
  trend,
  change,
}: {
  label: string;
  value: string;
  currency?: string;
  sub?: ReactNode;
  icon: LucideIcon;
  tone?: 'neutral' | 'positive' | 'negative';
  /** Monthly values for a small decorative trend line (oldest first). */
  trend?: number[];
  /** Change against the previous month, shown under the figure. */
  change?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] leading-5 font-medium text-[var(--color-text-muted)]">{label}</p>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)] ring-4 ring-[var(--color-primary-soft)]/40">
          <Icon aria-hidden size={16} strokeWidth={2} />
        </span>
      </div>
      <p
        dir="ltr"
        className={cn(
          'tabular text-[28px] leading-9 font-semibold tracking-[-0.02em] rtl:text-end',
          tone === 'negative' && 'text-[var(--color-danger)]',
        )}
      >
        {value}
        {currency ? (
          <span className="ms-1 text-sm font-medium text-[var(--color-text-muted)]">{currency}</span>
        ) : null}
      </p>
      {change || (trend && trend.length > 1) ? (
        <div className="flex items-end justify-between gap-3">
          <div className="text-xs text-[var(--color-text-muted)]">{change}</div>
          {trend ? <Sparkline values={trend} tone={tone === 'negative' ? 'danger' : 'primary'} /> : null}
        </div>
      ) : null}
      {sub ? <div className="text-xs text-[var(--color-text-muted)]">{sub}</div> : null}
    </div>
  );
}
