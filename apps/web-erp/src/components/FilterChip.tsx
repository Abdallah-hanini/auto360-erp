import Link from 'next/link';
import { cn } from '@/lib/cn';

/** A choice shown as a pill with how many rows it gives; the current one carries aria-current. */
export function FilterChip({
  href,
  label,
  count,
  current,
}: {
  href: string;
  label: string;
  count?: number;
  current: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'true' : undefined}
      scroll={false}
      className={cn(
        'erp-tap inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--shadow-focus)] focus-visible:outline-none',
        current
          ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]'
          : 'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]',
      )}
    >
      {label}
      {count === undefined ? null : (
        <span
          className={cn(
            'tabular rounded-full px-1.5 text-xs',
            current
              ? 'bg-[var(--color-surface)] text-[var(--color-text)]'
              : 'bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]',
          )}
        >
          {count}
        </span>
      )}
    </Link>
  );
}
