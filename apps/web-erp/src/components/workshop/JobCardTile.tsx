import type { JobListItem } from '@erp/api-client';
import { createTranslator, formatDateTime, type Locale } from '@erp/localization';
import { CalendarClock, UserRound } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Badge, Ltr } from '../ui';
import { JobStatus } from './JobStatus';

export const categoryLabel = (
  locale: Locale,
  job: { categoryName?: string | null; categoryNameAr?: string | null },
) => (locale === 'ar' && job.categoryNameAr ? job.categoryNameAr : (job.categoryName ?? null));

/** How far the tasks are; the words beside the bar say the same, so the bar is decorative. */
export function TaskProgress({ done, total, locale }: { done: number; total: number; locale: Locale }) {
  const t = createTranslator(locale);
  return (
    <div className="flex flex-col gap-1">
      <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
        <span
          className="block h-full rounded-full bg-[var(--color-primary)]"
          style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }}
        />
      </span>
      <span className="text-xs text-[var(--color-text-muted)]">
        {t('job.tasksProgress').replace('{done}', String(done)).replace('{total}', String(total))}
      </span>
    </div>
  );
}

/** One job on the board: which car, whose, what kind of work, how far, who, and when promised. */
export function JobCardTile({
  job,
  locale,
  href,
  timeZone,
}: {
  job: JobListItem;
  locale: Locale;
  href: string;
  timeZone: string;
}) {
  const t = createTranslator(locale);
  const category = categoryLabel(locale, job);
  return (
    <Link
      href={href}
      data-job={job.number}
      className={cn(
        'flex flex-col gap-2.5 rounded-[var(--radius-control)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 text-sm shadow-[var(--shadow-card)] transition-[border-color,box-shadow] hover:border-[var(--color-primary)] hover:shadow-[var(--shadow-raised)] focus-visible:shadow-[var(--shadow-focus)] focus-visible:outline-none',
        job.overdue && 'border-s-4 border-s-[var(--color-danger-brand)]',
      )}
    >
      <span className="flex flex-wrap items-center justify-between gap-1.5">
        <Ltr className="text-[13px] font-semibold text-[var(--color-primary)]">{job.number}</Ltr>
        <span className="flex flex-wrap gap-1.5">
          {job.overdue ? <Badge tone="danger">{t('job.overdue')}</Badge> : null}
          <JobStatus status={job.status} locale={locale} />
        </span>
      </span>
      <span className="block">
        <Ltr className="inline-block rounded-[6px] border border-[var(--color-border-strong)] px-2 py-0.5 text-[15px] font-bold tracking-wide">
          {job.plate}
        </Ltr>
        <span className="mt-1.5 block font-semibold">{job.vehicleName}</span>
        <span className="block text-[13px] text-[var(--color-text-muted)]">{job.customerName}</span>
      </span>
      {category ? (
        <span className="self-start">
          <Badge tone="info">{category}</Badge>
        </span>
      ) : null}
      <TaskProgress done={job.tasksDone} total={job.tasksTotal} locale={locale} />
      <span className="flex flex-col gap-1 border-t border-[var(--color-border)] pt-2 text-xs">
        <span className="flex items-center gap-1.5">
          <UserRound aria-hidden size={13} className="shrink-0" />
          {job.technicianNames.length ? job.technicianNames.join(', ') : null}
          {job.unassigned ? (
            <span className="font-semibold text-[var(--color-danger)]">{t('job.noTechnician')}</span>
          ) : job.technicianNames.length ? null : (
            '—'
          )}
        </span>
        {job.promisedAt ? (
          <span
            className={cn(
              'flex items-center gap-1.5',
              job.overdue ? 'font-semibold text-[var(--color-danger)]' : 'text-[var(--color-text-muted)]',
            )}
          >
            <CalendarClock aria-hidden size={13} className="shrink-0" />
            {t('job.promised')}: {formatDateTime(locale, job.promisedAt, timeZone)}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
