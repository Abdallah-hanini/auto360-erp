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
    <div className="flex min-w-0 flex-col gap-1.5 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-card)] md:gap-2.5 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] leading-5 font-medium text-[var(--color-text-muted)]">{label}</p>
        <span className="flex size-9 shrink-0 items-center max-md:hidden justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)] ring-4 ring-[var(--color-primary-soft)]/40">
          <Icon aria-hidden size={16} strokeWidth={2} />
        </span>
      </div>
      <p
        dir="ltr"
        className={cn(
          'tabular text-[17px] leading-6 font-semibold tracking-[-0.02em] break-words md:text-[28px] md:leading-9 rtl:text-end',
          tone === 'negative' && 'text-[var(--color-danger)]',
        )}
      >
        {value}
        {currency ? (
          <span className="ms-1 text-xs font-medium text-[var(--color-text-muted)] md:text-sm">
            {currency}
          </span>
        ) : null}
      </p>
      {change || (trend && trend.length > 1) ? (
        <div className="flex items-end justify-between gap-3">
          <div className="text-xs text-[var(--color-text-muted)]">{change}</div>
          {trend ? (
            <span className="max-md:hidden">
              <Sparkline values={trend} tone={tone === 'negative' ? 'danger' : 'primary'} />
            </span>
          ) : null}
        </div>
      ) : null}
      {sub ? <div className="text-xs text-[var(--color-text-muted)]">{sub}</div> : null}
    </div>
  );
}
