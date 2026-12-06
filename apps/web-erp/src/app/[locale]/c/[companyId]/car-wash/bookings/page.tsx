import { unwrap, type WashCalendar } from '@erp/api-client';
import { createTranslator, isLocale, type Locale, type MessageKey } from '@erp/localization';
import { WASH_VEHICLE_CLASSES } from '@erp/validation';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { washBranches } from '@/components/carwash/shared';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonDanger,
  buttonPrimary,
  buttonSecondary,
  Card,
  fieldLabel,
  filterBar,
  inputClass,
  Ltr,
  PageHeader,
} from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany, localName } from '@/lib/context';
import { fill } from '@/lib/notifications';
import { createWashBookingAction, saveWashHoursAction, washBookingAction } from '../../wash-actions';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TONE = { booked: 'info', arrived: 'success', cancelled: 'neutral', no_show: 'danger' } as const;
const row = 'flex min-h-11 items-center gap-2 text-sm';
const box = 'size-5 shrink-0 accent-[var(--color-primary)]';

/** Washes booked ahead: the week, the day, and the branch's wash hours. */
export default async function WashBookingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ branch?: string; date?: string }>;
}) {
  const { locale, companyId } = await params;
  const sp = await searchParams;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, me } = ctx.data;
  const { list, branchId } = await washBranches(api, me, companyId, locale, sp.branch);
  if (!branchId) return <ProblemNotice result={{ status: 403 }} locale={locale} />;
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/branches/{branchId}/wash-bookings', {
        params: {
          path: { companyId, branchId },
          query: sp.date && DAY.test(sp.date) ? { date: sp.date } : {},
        },
      }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const c = res.data;
  const base = `/${locale}/c/${companyId}/car-wash/bookings`;
  const dayLabel = (d: string) =>
    new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${d}T12:00:00Z`));
  const [vehicles, services] = c.canBook
    ? await Promise.all([
        attempt(async () =>
          unwrap(
            await api.GET('/api/v1/companies/{companyId}/vehicles', { params: { path: { companyId } } }),
          ),
        ),
        attempt(async () =>
          unwrap(
            await api.GET('/api/v1/companies/{companyId}/wash-services', { params: { path: { companyId } } }),
          ),
        ),
      ])
    : [null, null];
  return (
    <>
      <PageHeader title={t('nav.washBookings')}>{t('wash.bookingsHelp')}</PageHeader>
      <div className={filterBar}>
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label={t('wash.chooseDay')}>
          {list.length > 1 ? (
            <label className={fieldLabel}>
              {t('job.branch')}
              <select name="branch" defaultValue={branchId} className={`${inputClass} w-52`}>
                {list.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <input type="hidden" name="branch" value={branchId} />
          )}
          <label className={fieldLabel}>
            {t('wash.date')}
            <input type="date" name="date" defaultValue={c.date} className={`${inputClass} w-44`} />
          </label>
          <button type="submit" className={buttonPrimary}>
            {t('ledger.apply')}
          </button>
        </form>
      </div>
      <nav aria-label={t('wash.week')} className="mb-4">
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {c.week.map((d) => (
            <li key={d.date}>
              <Link
                href={`${base}?branch=${branchId}&date=${d.date}`}
                aria-current={d.date === c.date ? 'date' : undefined}
                data-day={d.date}
                className={`flex min-h-14 flex-col items-center justify-center rounded-[var(--radius-control)] border px-1 text-center text-xs ${
                  d.date === c.date
                    ? 'border-[var(--color-primary)] font-semibold'
                    : 'border-[var(--color-border)]'
                }`}
              >
                <span>{dayLabel(d.date)}</span>
                <span className="text-[var(--color-text-muted)]">
                  {d.open ? fill(t('wash.bookedCount'), { n: String(d.booked) }) : t('wash.closedDay')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex flex-col gap-4">
        <Card title={dayLabel(c.date)} id="day">
          {c.bookings.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{t('wash.noBookings')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-[var(--color-border)]">
              {c.bookings.map((b) => (
                <Booking key={b.id} b={b} c={c} locale={locale} companyId={companyId} branchId={branchId} />
              ))}
            </ul>
          )}
        </Card>
        {c.canBook && vehicles?.ok && services?.ok ? (
          <Card title={t('wash.book')} id="book">
            {!c.hours ? (
              <p className="text-sm">{t('wash.noHours')}</p>
            ) : (
              <InlineForm
                key={`${branchId}-${c.date}-${c.week.reduce((n, d) => n + d.booked, 0)}`}
                action={createWashBookingAction.bind(null, locale, companyId, branchId)}
                locale={locale}
                submitLabel={t('wash.book')}
                ariaLabel={t('wash.book')}
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                <label className={`${fieldLabel} sm:col-span-2`}>
                  {t('wash.vehicle')}
                  <select name="vehicleId" defaultValue="" className={inputClass}>
                    <option value="">{t('wash.chooseVehicle')}</option>
                    {vehicles.data.map((v) => (
                      <option
                        key={v.id}
                        value={v.id}
                      >{`${v.plate} — ${v.make} ${v.model} (${v.customerName})`}</option>
                    ))}
                  </select>
                </label>
                <label className={fieldLabel}>
                  {t('wash.class')}
                  <select name="vehicleClass" defaultValue="saloon" className={inputClass}>
                    {WASH_VEHICLE_CLASSES.map((k) => (
                      <option key={k} value={k}>
                        {t(`wash.class.${k}` as MessageKey)}
                      </option>
                    ))}
                  </select>
                </label>
                <StationSelect c={c} locale={locale} />
                <fieldset className="flex flex-wrap gap-x-4 gap-y-1 sm:col-span-2">
                  <legend className="mb-1 text-[13px] font-medium">{t('wash.chooseServices')}</legend>
                  {services.data.services
                    .filter((s) => s.active)
                    .map((s) => (
                      <label key={s.id} className={row}>
                        <input type="checkbox" name={`service:${s.id}`} className={box} />
                        {localName(s, locale)} · {s.durationMinutes} {t('wash.minutesShort')}
                      </label>
                    ))}
                </fieldset>
                <label className={fieldLabel}>
                  {t('wash.date')}
                  <input
                    type="date"
                    name="date"
                    defaultValue={c.date < c.today ? c.today : c.date}
                    min={c.today}
                    className={inputClass}
                  />
                </label>
                <label className={fieldLabel}>
                  {t('wash.time')}
                  <input type="time" name="time" step={900} className={inputClass} />
                </label>
                <label className={`${fieldLabel} sm:col-span-2`}>
                  {t('wash.notes')}
                  <input name="notes" maxLength={500} className={inputClass} />
                </label>
              </InlineForm>
            )}
          </Card>
        ) : null}
        {c.canSetup ? (
          <Card title={t('wash.hours')} id="hours">
            <InlineForm
              key={`${branchId}-${c.settingVersion}`}
              action={saveWashHoursAction.bind(null, locale, companyId, branchId)}
              locale={locale}
              submitLabel={t('wash.saveHours')}
              submitClassName={buttonSecondary}
              ariaLabel={t('wash.saveHours')}
              className="flex flex-wrap items-end gap-3"
            >
              <input type="hidden" name="version" value={c.settingVersion} />
              <label className={fieldLabel}>
                {t('wash.opens')}
                <input
                  type="time"
                  name="opens"
                  defaultValue={c.hours?.opens ?? '08:00'}
                  className={inputClass}
                />
              </label>
              <label className={fieldLabel}>
                {t('wash.closes')}
                <input
                  type="time"
                  name="closes"
                  defaultValue={c.hours?.closes ?? '22:00'}
                  className={inputClass}
                />
              </label>
              <fieldset className="flex w-full flex-wrap gap-x-4 gap-y-1">
                <legend className="mb-1 text-[13px] font-medium">{t('wash.closedDays')}</legend>
                {c.week.map((d, weekday) => (
                  <label key={weekday} className={row}>
                    <input
                      type="checkbox"
                      name={`closed:${weekday}`}
                      defaultChecked={c.hours?.closedDays.includes(weekday)}
                      className={box}
                    />
                    {new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
                      new Date(`${d.date}T12:00:00Z`),
                    )}
                  </label>
                ))}
              </fieldset>
            </InlineForm>
          </Card>
        ) : null}
      </div>
    </>
  );
}

function StationSelect({ c, locale, value }: { c: WashCalendar; locale: Locale; value?: string }) {
  const t = createTranslator(locale);
  return (
    <label className={fieldLabel}>
      {t('wash.station')}
      <select name="stationId" defaultValue={value ?? 'auto'} className={inputClass}>
        <option value="auto">{t('wash.stationChoice.auto')}</option>
        {c.stations.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Booking({
  b,
  c,
  locale,
  companyId,
  branchId,
}: {
  b: WashCalendar['bookings'][number];
  c: WashCalendar;
  locale: Locale;
  companyId: string;
  branchId: string;
}) {
  const t = createTranslator(locale);
  const act = washBookingAction.bind(null, locale, companyId, branchId, b.id, c.date);
  const can = (a: string) => b.actions.includes(a);
  const hidden = (a: string) => (
    <>
      <input type="hidden" name="action" value={a} />
      <input type="hidden" name="version" value={b.version} />
    </>
  );
  const label = (a: string) => t(`wash.bookingAction.${a}` as MessageKey);
  const form = (a: string, className: string) => (
    <InlineForm
      action={act}
      locale={locale}
      submitLabel={label(a)}
      submitClassName={`${className} min-h-11`}
      ariaLabel={`${label(a)} ${b.plate}`}
    >
      {hidden(a)}
    </InlineForm>
  );
  return (
    <li data-booking={b.plate} data-status={b.status} className="flex flex-col gap-2 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          <Ltr>{b.time}</Ltr> · <Ltr>{b.plate}</Ltr> · {b.vehicleName}
        </p>
        <Badge tone={TONE[b.status as keyof typeof TONE]}>
          {t(`wash.booking.${b.status}` as MessageKey)}
        </Badge>
      </div>
      <p className="text-[var(--color-text-muted)]">
        {b.customerName} · <Ltr>{b.customerPhone}</Ltr> · {b.stationLabel} · {b.minutes}{' '}
        {t('wash.minutesShort')}
      </p>
      <p>{(locale === 'ar' ? b.serviceNamesAr : b.serviceNames).join('، ')}</p>
      {b.notes ? <p>{b.notes}</p> : null}
      {b.cancelledReason ? <p>{b.cancelledReason}</p> : null}
      {b.washOrderId ? (
        <Link
          href={`/${locale}/c/${companyId}/car-wash/orders/${b.washOrderId}`}
          className="text-[var(--color-primary)] underline"
        >
          <Ltr>{b.washOrderNumber}</Ltr>
        </Link>
      ) : null}
      {b.actions.length ? (
        <div className="flex flex-wrap items-start gap-2">
          {can('arrive') ? form('arrive', buttonPrimary) : null}
          {can('no_show') ? form('no_show', buttonSecondary) : null}
          <details className="w-full">
            <summary className="cursor-pointer py-2 font-medium text-[var(--color-primary)]">
              {t('wash.changeBooking')}
            </summary>
            <div className="flex flex-col gap-3">
              {can('reschedule') ? (
                <InlineForm
                  key={b.version}
                  action={act}
                  locale={locale}
                  submitLabel={label('reschedule')}
                  submitClassName={buttonSecondary}
                  ariaLabel={`${label('reschedule')} ${b.plate}`}
                >
                  {hidden('reschedule')}
                  <label className={fieldLabel}>
                    {t('wash.date')}
                    <input
                      type="date"
                      name="date"
                      defaultValue={c.date}
                      min={c.today}
                      className={inputClass}
                    />
                  </label>
                  <label className={fieldLabel}>
                    {t('wash.time')}
                    <input type="time" name="time" step={900} defaultValue={b.time} className={inputClass} />
                  </label>
                  <StationSelect c={c} locale={locale} value={b.stationId} />
                </InlineForm>
              ) : null}
              {can('cancel') ? (
                <InlineForm
                  action={act}
                  locale={locale}
                  submitLabel={label('cancel')}
                  submitClassName={buttonDanger}
                  ariaLabel={`${label('cancel')} ${b.plate}`}
                >
                  {hidden('cancel')}
                  <label className={`${fieldLabel} min-w-56 flex-1`}>
                    {t('wash.reason')}
                    <input name="reason" maxLength={500} className={inputClass} />
                  </label>
                </InlineForm>
              ) : null}
            </div>
          </details>
        </div>
      ) : null}
    </li>
  );
}
