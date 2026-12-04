import { createTranslator, type Locale, type MessageKey } from '@erp/localization';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

const STEPS = ['draft', 'approved', 'assigned', 'in_progress', 'qc', 'ready', 'delivered'] as const;

/** Where the job is on its way to delivery. Rework is back at work; cancelled jobs have no way. */
export function JobProgress({ status, locale }: { status: string; locale: Locale }) {
  const t = createTranslator(locale);
  if (status === 'cancelled') return null;
  const at = STEPS.findIndex((s) => s === (status === 'rework' ? 'in_progress' : status));
  return (
    <nav aria-label={t('job.progress')} className="mb-5 print:hidden">
      <ol className="flex flex-wrap gap-2">
        {STEPS.map((s, i) => {
          const done = i < at || status === 'delivered';
          const current = i === at;
          return (
            <li
              key={s}
              aria-current={current ? 'step' : undefined}
              className={cn(
                'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium',
                current
                  ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]'
                  : done
                    ? 'border-[var(--color-primary)] bg-[var(--color-surface)]'
                    : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-muted)]',
              )}
            >
              {done && !current ? <Check aria-hidden size={13} /> : <span aria-hidden>{i + 1}.</span>}
              {t(`job.status.${current && status === 'rework' ? 'rework' : s}` as MessageKey)}
              {done && !current ? <span className="sr-only">({t('job.stepDone')})</span> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
