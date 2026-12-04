import type { Appointment } from '@erp/api-client';
import { createTranslator, type Locale, type MessageKey } from '@erp/localization';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Badge, Ltr } from '../ui';

const TONE = { booked: 'info', checked_in: 'success', cancelled: 'neutral', no_show: 'warning' } as const;
const EDGE = {
  booked: 'border-s-[var(--color-info)]',
  checked_in: 'border-s-[var(--color-success-brand)]',
  cancelled: 'border-s-[var(--color-border-strong)]',
  no_show: 'border-s-[var(--color-warning-brand)]',
} as const;

export function AppointmentStatusBadge({ status, locale }: { status: string; locale: Locale }) {
  const t = createTranslator(locale);
  return (
    <Badge tone={TONE[status as keyof typeof TONE] ?? 'neutral'}>
      {t(`appt.status.${status}` as MessageKey)}
    </Badge>
  );
}

export const customerName = (locale: Locale, c: { name: string; nameAr?: string | null }) =>
  locale === 'ar' && c.nameAr ? c.nameAr : c.name;

/** One booking in the day: which car, what for, whose, and from when to when. */
export function AppointmentCard({
  appointment: a,
  locale,
  href,
  time,
}: {
  appointment: Appointment;
  locale: Locale;
  href: string;
  /** "09:00–09:30" in the company's time zone. */
  time: string;
}) {
  const t = createTranslator(locale);
  return (
    <Link
      href={href}
      data-appointment={a.vehicle.plate}
      className={cn(
        'flex min-w-0 flex-1 basis-full flex-col sm:basis-64 gap-1.5 rounded-[var(--radius-control)] border border-s-4 border-[var(--color-border)] bg-[var(--color-surface)] p-2.5 text-sm sm:p-3 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] hover:shadow-[var(--shadow-raised)] focus-visible:shadow-[var(--shadow-focus)] focus-visible:outline-none sm:max-w-sm',
        EDGE[a.status as keyof typeof EDGE],
      )}
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <Ltr className="rounded-[6px] border border-[var(--color-border-strong)] px-2 py-0.5 font-bold tracking-wide">
          {a.vehicle.plate}
        </Ltr>
        <AppointmentStatusBadge status={a.status} locale={locale} />
      </span>
      <span className="font-semibold break-words">{a.service}</span>
      <span className="text-[13px] text-[var(--color-text-muted)]">
        {customerName(locale, a.customer)} · {a.vehicle.make} {a.vehicle.model}
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-text-muted)]">
        <Ltr>{time}</Ltr>
        <span>{t('appt.minutes').replace('{n}', String(a.durationMinutes))}</span>
        {a.jobNumber ? <Ltr className="font-semibold">{a.jobNumber}</Ltr> : null}
      </span>
    </Link>
  );
}
