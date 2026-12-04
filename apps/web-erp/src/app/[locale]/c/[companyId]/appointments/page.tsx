import { unwrap, type Appointment } from '@erp/api-client';
import { createTranslator, isLocale, type MessageKey } from '@erp/localization';
import { APPOINTMENT_STATUSES } from '@erp/validation';
import { CalendarX2, ChevronLeft, ChevronRight, X } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import { FilterChip } from '@/components/FilterChip';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonGhost,
  buttonSecondary,
  Card,
  EmptyState,
  filterBar,
  Ltr,
  Notice,
  PageHeader,
  Table,
  Tabs,
  td,
  th,
} from '@/components/ui';
import { AppointmentCard, AppointmentStatusBadge, customerName } from '@/components/workshop/AppointmentCard';
import { AppointmentSearch } from '@/components/workshop/AppointmentSearch';
import { attempt } from '@/lib/api';
import { appointmentsHref, bayLoad, matching, parseAppointmentView } from '@/lib/appointment-view';
import { cn } from '@/lib/cn';
import { loadCompany, localName } from '@/lib/context';
import { addDays, DATE } from '@/lib/dates';
import { todayIn } from '@/lib/ledger';

const UUID = /^[0-9a-f-]{36}$/i;
/** Up to this many bays are also drawn as marks beside the words. */
const MAX_MARKS = 12;

/** WEB-010 appointment calendar: a week at a glance and one day of a branch, slot by slot. */
export default async function AppointmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, companyId } = await params;
  const sp = await searchParams;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, can, company, me } = ctx.data;
  const branches = await attempt(async () =>
    unwrap(await api.GET('/api/v1/companies/{companyId}/branches', { params: { path: { companyId } } })),
  );
  // Branches in the caller's scope (the API checks again).
  const mine = me.companies.find((c) => c.companyId === companyId)?.assignments ?? [];
  const wide = mine.some((a) => a.branchId === null);
  const list = branches.ok
    ? branches.data.filter((b) => b.status === 'active' && (wide || mine.some((a) => a.branchId === b.id)))
    : [];
  const wanted = typeof sp.branch === 'string' && UUID.test(sp.branch) ? sp.branch : '';
  const branchId = list.find((b) => b.id === wanted)?.id ?? list[0]?.id;
  const today = todayIn(company.timezone);
  const date = typeof sp.date === 'string' && DATE.test(sp.date) ? sp.date : today;
  const base = `/${locale}/c/${companyId}/appointments`;
  if (!branchId) return <ProblemNotice result={{ status: 403 }} locale={locale} />;
  const day = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/appointments', {
        params: { path: { companyId }, query: { branchId, date } },
      }),
    ),
  );

  const view = parseAppointmentView(sp);
  const at = { branch: branchId, date };
  const href = (change: Parameters<typeof appointmentsHref>[3]) => appointmentsHref(base, at, view, change);
  const manage = can('workshop.job.manage');
  const language = locale === 'ar' ? 'ar' : 'en-GB';
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, numberingSystem: 'latn' });
  const clock = format({ timeZone: company.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const timeOf = (iso: string) => clock.format(new Date(iso));
  const span = (a: { startsAt: string; endsAt: string }) => `${timeOf(a.startsAt)}–${timeOf(a.endsAt)}`;
  const calendar = (d: string, options: Intl.DateTimeFormatOptions) =>
    format({ ...options, timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

  const header = (
    <PageHeader
      title={t('appt.title')}
      actions={
        manage ? (
          <Link className={buttonSecondary} href={`${base}/settings?branch=${branchId}`}>
            {t('appt.hours')}
          </Link>
        ) : null
      }
    >
      {calendar(date, { dateStyle: 'full' })}
    </PageHeader>
  );
  const arrow = 'rtl:rotate-180';
  const search = (
    <div className={`${filterBar} flex flex-col gap-4`}>
      <AppointmentSearch
        locale={locale}
        action={base}
        branch={branchId}
        date={date}
        view={view}
        branches={list.map((b) => ({ id: b.id, label: `${b.code} — ${localName(b, locale)}` }))}
      />
      <nav className="flex flex-wrap items-center gap-2" aria-label={t('appt.move')}>
        <Link className={buttonGhost} href={href({ date: addDays(date, -7) })}>
          {t('appt.prevWeek')}
        </Link>
        <Link className={buttonGhost} href={href({ date: addDays(date, -1) })}>
          <ChevronLeft aria-hidden size={15} className={arrow} />
          {t('appt.prevDay')}
        </Link>
        <Link
          className={buttonSecondary}
          href={href({ date: today })}
          aria-current={date === today ? 'date' : undefined}
        >
          {t('appt.today')}
        </Link>
        <Link className={buttonGhost} href={href({ date: addDays(date, 1) })}>
          {t('appt.nextDay')}
          <ChevronRight aria-hidden size={15} className={arrow} />
        </Link>
        <Link className={buttonGhost} href={href({ date: addDays(date, 7) })}>
          {t('appt.nextWeek')}
        </Link>
      </nav>
    </div>
  );
  if (!day.ok)
    return (
      <>
        {header}
        {search}
        <ProblemNotice result={day} locale={locale} />
      </>
    );

  const { slots, appointments, schedule, week } = day.data;
  const shown = matching(appointments, view);
  const filtered = !!(view.status || view.q);
  const count = (s: string) =>
    matching(appointments, { ...view, status: '' }).filter((a) => a.status === s).length;
  const everyStatus = matching(appointments, { ...view, status: '' }).length;
  const now = new Date().toISOString();
  const bookableSlot = (s: (typeof slots)[number]) => s.free > 0 && s.start > now;
  const rows = slots.filter((s) => {
    if (view.free && !bookableSlot(s)) return false;
    if (!filtered) return true;
    return shown.some((a) => a.startsAt >= s.start && a.startsAt < s.end);
  });
  const thisDay = week.find((w) => w.date === date);
  const waiting = thisDay?.booked ?? 0;
  const arrived = thisDay?.checkedIn ?? 0;
  const nextOpen = week.find((w) => w.open && w.date > date)?.date;
  const cleared = href({ status: '', q: '', free: false });
  const link = (a: Appointment) => `${base}/${a.id}`;

  const tiles = [
    { key: 'booked', label: t('appt.toArrive'), value: String(waiting) },
    { key: 'checked_in', label: t('appt.status.checked_in'), value: String(arrived) },
    { key: 'free', label: t('appt.freeTimes'), value: String(slots.filter(bookableSlot).length) },
    { key: 'load', label: t('appt.load'), value: `${bayLoad(slots, schedule.bays)}%` },
  ];

  return (
    <>
      {header}
      {search}

      {schedule.configured ? (
        <nav aria-label={t('appt.week')} className="mb-4">
          <ol className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {week.map((w) => {
              const total = w.booked + w.checkedIn;
              const current = w.date === date;
              return (
                <li key={w.date}>
                  <Link
                    href={href({ date: w.date })}
                    scroll={false}
                    aria-current={current ? 'date' : undefined}
                    data-week-day={w.date}
                    className={cn(
                      'flex h-full flex-col items-center gap-0.5 rounded-[var(--radius-card)] border px-2 py-2.5 text-center transition-colors focus-visible:shadow-[var(--shadow-focus)] focus-visible:outline-none',
                      current
                        ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]'
                        : w.open
                          ? 'border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-primary)]'
                          : 'border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] hover:border-[var(--color-primary)]',
                    )}
                  >
                    <span className="text-xs font-medium">
                      {calendar(w.date, { weekday: 'short' })}
                      {w.date === today ? ` · ${t('appt.today')}` : ''}
                    </span>
                    <span className="text-sm font-semibold sm:text-lg">
                      {calendar(w.date, { day: 'numeric', month: 'short' })}
                    </span>
                    <span className="text-xs">
                      {total > 0
                        ? t('appt.count').replace('{n}', String(total))
                        : w.open
                          ? t('appt.noneBooked')
                          : t('appt.closedShort')}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}

      {!schedule.configured ? (
        <Notice>
          {t('appt.notConfigured')}{' '}
          {manage ? (
            <Link href={`${base}/settings?branch=${branchId}`} className="font-semibold underline">
              {t('appt.setHours')}
            </Link>
          ) : null}
        </Notice>
      ) : slots.length === 0 && appointments.length === 0 ? (
        <EmptyState
          icon={<CalendarX2 aria-hidden size={18} />}
          action={
            <Link className={buttonSecondary} href={href({ date: nextOpen ?? addDays(date, 1) })}>
              {nextOpen
                ? `${t('appt.goNextOpen')}: ${calendar(nextOpen, { weekday: 'long', day: 'numeric', month: 'short' })}`
                : t('appt.nextDay')}
            </Link>
          }
        >
          {t('appt.closed')}
        </EmptyState>
      ) : (
        <>
          <dl className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map((x) => (
              <div
                key={x.key}
                data-appt-figure={x.key}
                className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 shadow-[var(--shadow-card)]"
              >
                <dt className="text-xs text-[var(--color-text-muted)]">{x.label}</dt>
                <dd className="mt-0.5 text-2xl font-semibold">
                  <Ltr>{x.value}</Ltr>
                </dd>
              </div>
            ))}
          </dl>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <nav aria-label={t('common.status')}>
              <ul className="flex flex-wrap gap-2">
                <li>
                  <FilterChip
                    href={href({ status: '' })}
                    label={t('job.allStatuses')}
                    count={everyStatus}
                    current={!view.status}
                  />
                </li>
                {APPOINTMENT_STATUSES.filter((s) => count(s) > 0 || view.status === s).map((s) => (
                  <li key={s} data-appt-status={s}>
                    <FilterChip
                      href={href({ status: view.status === s ? '' : s })}
                      label={t(`appt.status.${s}` as MessageKey)}
                      count={count(s)}
                      current={view.status === s}
                    />
                  </li>
                ))}
              </ul>
            </nav>
            {view.layout === 'day' && slots.length > 0 ? (
              <span className="sm:ms-auto" data-appt-free>
                <FilterChip
                  href={href({ free: !view.free })}
                  label={t('appt.onlyFree')}
                  current={view.free}
                />
              </span>
            ) : null}
          </div>
          {filtered || view.free ? (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
              <span className="text-[var(--color-text-muted)]">{t('inv.activeFilters')}</span>
              {[
                view.q ? { key: 'q', label: `“${view.q}”`, change: { q: '' } } : null,
                view.status
                  ? {
                      key: 'status',
                      label: t(`appt.status.${view.status}` as MessageKey),
                      change: { status: '' as const },
                    }
                  : null,
                view.free ? { key: 'free', label: t('appt.onlyFree'), change: { free: false } } : null,
              ].map((f) =>
                f ? (
                  <Link
                    key={f.key}
                    href={href(f.change)}
                    scroll={false}
                    aria-label={`${t('inv.removeFilter')}: ${f.label}`}
                    data-active-filter={f.key}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[var(--color-surface-muted)] ps-3 pe-2 font-medium hover:underline"
                  >
                    {f.label}
                    <X aria-hidden size={14} />
                  </Link>
                ) : null,
              )}
              <Link href={cleared} className="ms-1 font-medium text-[var(--color-primary)] hover:underline">
                {t('inv.clearFilters')}
              </Link>
            </div>
          ) : null}

          <Tabs
            label={t('appt.layout')}
            items={[
              { href: href({ layout: 'day' }), label: t('appt.dayView'), current: view.layout === 'day' },
              {
                href: href({ layout: 'list', free: false }),
                label: t('job.list'),
                current: view.layout === 'list',
              },
            ]}
          />

          {(view.layout === 'list' ? shown.length : rows.length) === 0 ? (
            <EmptyState
              icon={<CalendarX2 aria-hidden size={18} />}
              action={
                filtered || view.free ? (
                  <Link href={cleared} className={buttonSecondary}>
                    {t('inv.clearFilters')}
                  </Link>
                ) : undefined
              }
            >
              {filtered || view.free ? t('table.noMatch') : t('appt.empty')}
            </EmptyState>
          ) : view.layout === 'list' ? (
            <Card title={t('appt.title')} flush>
              <DataTable
                locale={locale}
                tableId="appointments"
                caption={`${t('appt.title')} ${date}`}
                exportName={`appointments-${date}`}
                columns={[
                  { key: 'time', label: t('appt.time'), primary: true },
                  { key: 'vehicle', label: t('appt.vehicle') },
                  { key: 'customer', label: t('job.customer') },
                  { key: 'service', label: t('appt.service') },
                  { key: 'status', label: t('common.status') },
                  { key: 'job', label: t('appt.job') },
                ]}
                rows={shown.map((a) => ({
                  id: a.id,
                  attrs: { 'data-appointment-row': a.vehicle.plate },
                  values: [
                    span(a),
                    `${a.vehicle.plate} · ${a.vehicle.make} ${a.vehicle.model}`,
                    `${customerName(locale, a.customer)} ${a.customer.phone}`,
                    a.service,
                    t(`appt.status.${a.status}` as MessageKey),
                    a.jobNumber ?? null,
                  ],
                  cells: [
                    <Link
                      key="t"
                      href={link(a)}
                      className="font-semibold whitespace-nowrap text-[var(--color-primary)] hover:underline"
                    >
                      <Ltr>{span(a)}</Ltr>
                    </Link>,
                    <span key="v" className="block min-w-36">
                      <Ltr className="font-semibold">{a.vehicle.plate}</Ltr>
                      <span className="block text-xs text-[var(--color-text-muted)]">
                        {a.vehicle.make} {a.vehicle.model}
                      </span>
                    </span>,
                    <span key="c" className="block min-w-36">
                      {customerName(locale, a.customer)}
                      <Ltr className="block text-xs text-[var(--color-text-muted)]">{a.customer.phone}</Ltr>
                    </span>,
                    <span key="s" className="block min-w-44">
                      {a.service}
                    </span>,
                    <AppointmentStatusBadge key="st" status={a.status} locale={locale} />,
                    a.jobId ? (
                      <Link
                        key="j"
                        href={`/${locale}/c/${companyId}/jobs/${a.jobId}`}
                        className="whitespace-nowrap text-[var(--color-primary)] hover:underline"
                      >
                        <Ltr>{a.jobNumber}</Ltr>
                      </Link>
                    ) : (
                      '—'
                    ),
                  ],
                }))}
              />
            </Card>
          ) : (
            <Card flush>
              <Table caption={`${t('appt.title')} ${date}`}>
                <thead>
                  <tr>
                    <th scope="col" className={th}>
                      {t('appt.time')}
                    </th>
                    <th scope="col" className={th}>
                      {t('appt.bays')}
                    </th>
                    <th scope="col" className={th}>
                      {t('appt.title')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const starting = shown.filter((a) => a.startsAt >= s.start && a.startsAt < s.end);
                    // Cars still on a bay from an earlier time, so a taken bay is never unexplained.
                    const continuing = filtered
                      ? []
                      : appointments.filter(
                          (a) =>
                            a.startsAt < s.start &&
                            a.endsAt > s.start &&
                            (a.status === 'booked' || a.status === 'checked_in'),
                        );
                    const current = s.start <= now && now < s.end;
                    const past = s.end <= now;
                    return (
                      <tr
                        key={s.start}
                        data-slot={timeOf(s.start)}
                        className={past ? 'bg-[var(--color-surface-muted)]' : undefined}
                      >
                        <th
                          scope="row"
                          className={`${td} w-24 text-start align-top text-base font-semibold max-sm:w-14 max-sm:px-2`}
                        >
                          <Ltr>{timeOf(s.start)}</Ltr>
                          {current ? (
                            <span className="mt-1 block">
                              <Badge tone="info">{t('appt.now')}</Badge>
                            </span>
                          ) : null}
                        </th>
                        <td className={`${td} w-52 align-top max-sm:w-16 max-sm:px-1 max-sm:text-center`}>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 max-sm:justify-center">
                            {schedule.bays <= MAX_MARKS ? (
                              <span aria-hidden className="flex gap-1 max-sm:hidden">
                                {Array.from({ length: schedule.bays }, (_, i) => (
                                  <span
                                    key={i}
                                    className={cn(
                                      'h-2.5 w-3.5 rounded-full border',
                                      i < s.booked
                                        ? 'border-[var(--color-primary)] bg-[var(--color-primary)]'
                                        : 'border-[var(--color-border-strong)] bg-[var(--color-surface)]',
                                    )}
                                  />
                                ))}
                              </span>
                            ) : null}
                            {s.free === 0 ? (
                              <Badge tone="danger">{t('appt.full')}</Badge>
                            ) : (
                              <span className="text-[13px] sm:whitespace-nowrap">
                                {t('appt.free')
                                  .replace('{free}', String(s.free))
                                  .replace('{bays}', String(schedule.bays))}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={`${td} align-top max-sm:px-2`}>
                          <div className="flex flex-wrap items-stretch gap-2.5 sm:min-w-56">
                            {starting.map((a) => (
                              <AppointmentCard
                                key={a.id}
                                appointment={a}
                                locale={locale}
                                href={link(a)}
                                time={span(a)}
                              />
                            ))}
                            {continuing.map((a) => (
                              <Link
                                key={a.id}
                                href={link(a)}
                                data-continuing={a.vehicle.plate}
                                className="inline-flex min-h-8 flex-wrap items-center gap-x-1.5 self-start rounded-[var(--radius-control)] py-1 border border-dashed border-[var(--color-border-strong)] px-3 text-xs hover:border-[var(--color-primary)]"
                              >
                                <Ltr className="font-semibold">{a.vehicle.plate}</Ltr>
                                {t('appt.until').replace('{time}', timeOf(a.endsAt))}
                              </Link>
                            ))}
                            {manage && bookableSlot(s) ? (
                              <Link
                                className={`${buttonGhost} min-h-9 self-start px-3 text-[13px]`}
                                href={`${base}/new?branch=${branchId}&start=${encodeURIComponent(s.start)}`}
                              >
                                + {t('appt.book')}
                              </Link>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </Card>
          )}
        </>
      )}
      <p className="mt-4 text-xs text-[var(--color-text-muted)]">{t('appt.reminderNote')}</p>
    </>
  );
}
