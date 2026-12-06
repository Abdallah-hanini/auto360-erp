import { unwrap } from '@erp/api-client';
import { createTranslator, formatDateTime, groupDigits, isLocale, type MessageKey } from '@erp/localization';
import { Banknote, Car, CalendarRange, Droplets, ReceiptText, Timer } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { amount, Figures } from '@/components/carwash/ReportParts';
import { washBranches } from '@/components/carwash/shared';
import { TrendChart } from '@/components/dashboard/charts';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  buttonPrimary,
  Card,
  fieldLabel,
  filterBar,
  Grid,
  inputClass,
  Ltr,
  PageHeader,
} from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { ledgerPresets } from '@/lib/ledger';
import { fill } from '@/lib/notifications';

const LIVE = ['waiting', 'washing', 'quality_check', 'ready'] as const;

/** Today on the wash floor, and how the last thirty days went. */
export default async function WashDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ branch?: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const sp = await searchParams;
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, me, company } = ctx.data;
  const { list } = await washBranches(api, me, companyId, locale);
  const branchId = list.some((b) => b.id === sp.branch) ? sp.branch : undefined;
  const month = ledgerPresets(company.timezone).thisMonth;
  const today = month.to;
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10);
  const load = (from: string) =>
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/wash-report', {
          params: { path: { companyId }, query: { from, to: today, branchId } },
        }),
      ),
    );
  const [day, monthly, recent] = await Promise.all([load(today), load(month.from), load(since)]);
  if (!day.ok) return <ProblemNotice result={day} locale={locale} />;
  if (!monthly.ok) return <ProblemNotice result={monthly} locale={locale} />;
  if (!recent.ok) return <ProblemNotice result={recent} locale={locale} />;
  const d = day.data;
  const r = recent.data;
  const cur = d.currency;
  const base = `/${locale}/c/${companyId}/car-wash`;
  const minutes = (v: number | null) => (v === null ? '—' : fill(t('wash.report.minutes'), { n: String(v) }));
  const week = r.money?.byDay.slice(-7).reduce((n, x) => n + Math.round(Number(x.sales) * 100), 0);
  const open = d.now.waiting + d.now.washing + d.now.quality + d.now.ready;
  const count = (s: (typeof LIVE)[number]) => (s === 'quality_check' ? d.now.quality : d.now[s]);
  const peak = [...r.operations.byHour].sort((a, b) => b.orders - a.orders || a.hour - b.hour).slice(0, 3);
  return (
    <>
      <PageHeader title={t('nav.washDashboard')}>
        {t('dash.freshness')}{' '}
        <time dateTime={d.asOf}>{formatDateTime(locale, d.asOf, company.timezone)}</time>
      </PageHeader>
      {list.length > 1 ? (
        <div className={filterBar}>
          <form method="get" className="flex flex-wrap items-end gap-3" aria-label={t('job.branch')}>
            <label className={fieldLabel}>
              {t('job.branch')}
              <select name="branch" defaultValue={branchId ?? ''} className={`${inputClass} w-52`}>
                <option value="">{t('wash.allBranches')}</option>
                {list.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={buttonPrimary}>
              {t('ledger.apply')}
            </button>
          </form>
        </div>
      ) : null}
      <section
        aria-label={t('wash.report.today')}
        className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          label={t('wash.report.washesToday')}
          value={String(d.operations.taken)}
          icon={Car}
          sub={fill(t('wash.report.doneToday'), {
            n: String(d.operations.completed),
            services: String(d.operations.servicesCompleted),
          })}
        />
        <KpiCard
          label={t('wash.report.activeOrders')}
          value={String(open)}
          icon={Droplets}
          sub={fill(t('wash.report.waitingNow'), { n: String(d.now.waiting) })}
        />
        <KpiCard
          label={t('wash.report.averageService')}
          value={minutes(d.operations.averageServiceMinutes)}
          icon={Timer}
          sub={`${t('wash.report.averageWait')}: ${minutes(d.operations.averageWaitMinutes)}`}
        />
        {d.money && monthly.data.money && r.money ? (
          <>
            <KpiCard
              label={t('wash.report.revenueToday')}
              value={groupDigits(d.money.sales)}
              currency={cur}
              icon={Banknote}
              sub={`${t('wash.report.lastWeek')}: ${groupDigits((week! / 100).toFixed(2))}`}
            />
            <KpiCard
              label={t('wash.report.revenueMonth')}
              value={groupDigits(monthly.data.money.sales)}
              currency={cur}
              icon={CalendarRange}
            />
            <KpiCard
              label={t('wash.report.orderValue')}
              value={
                monthly.data.money.averageOrderValue ? groupDigits(monthly.data.money.averageOrderValue) : '—'
              }
              currency={monthly.data.money.averageOrderValue ? cur : undefined}
              icon={ReceiptText}
              sub={t('wash.report.thisMonth')}
            />
          </>
        ) : null}
      </section>
      <section
        aria-label={t('wash.report.live')}
        className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {LIVE.map((s) => (
          <div key={s} data-live={s}>
            <Card title={`${t(`wash.status.${s}` as MessageKey)} · ${count(s)}`} id={`live-${s}`}>
              <ul className="flex flex-col gap-1 text-sm">
                {d.now.vehicles
                  .filter((v) => v.status === s)
                  .map((v) => (
                    <li key={v.orderId}>
                      <Link href={`${base}/orders/${v.orderId}`} className="underline">
                        <Ltr>{`${v.plate} · ${v.orderNumber}`}</Ltr>
                      </Link>
                    </li>
                  ))}
                {count(s) === 0 ? <li className="text-[var(--color-text-muted)]">—</li> : null}
              </ul>
            </Card>
          </div>
        ))}
      </section>
      {r.money ? (
        <Card title={t('wash.report.revenue30')} id="revenue">
          <TrendChart
            label={t('wash.report.revenue30')}
            rtl={locale === 'ar'}
            height={220}
            categories={r.money.byDay.map((x) => x.date.slice(5))}
            series={[
              {
                name: t('rpt.salesExTax'),
                values: r.money.byDay.map((x) => Number(x.sales)),
                color: 'primary',
                type: 'bar',
              },
            ]}
          />
        </Card>
      ) : null}
      <Grid cols={2}>
        <Card title={t('wash.report.popular')} id="popular" flush>
          <Figures
            caption={t('wash.report.popular')}
            empty={t('wash.report.nothing')}
            columns={[t('wash.serviceName'), t('wash.report.count')]}
            rows={r.services.slice(0, 5).map((x) => ({
              key: x.name,
              cells: [locale === 'ar' ? x.nameAr : x.name, x.quantity],
            }))}
          />
        </Card>
        <Card title={t('wash.report.topStaff')} id="top-staff" flush>
          <Figures
            caption={t('wash.report.topStaff')}
            empty={t('wash.report.nothing')}
            columns={[t('wash.staff'), t('wash.report.washes')]}
            rows={r.staff.slice(0, 5).map((x) => ({ key: x.userId, cells: [x.name, x.washes] }))}
          />
        </Card>
        <Card title={t('wash.report.customers')} id="customers">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <dt>{t('wash.report.served')}</dt>
            <dd className="text-end font-semibold">{r.customers.served}</dd>
            <dt>{t('wash.report.repeat')}</dt>
            <dd className="text-end font-semibold">{r.customers.repeat}</dd>
            {r.money ? (
              <>
                <dt>{t('wash.report.averageSpend')}</dt>
                <dd className="text-end font-semibold">{amount(r.customers.averageSpend)}</dd>
              </>
            ) : null}
          </dl>
          <p className="mt-2 text-xs text-[var(--color-text-muted)]">{t('wash.report.last30')}</p>
        </Card>
        <Card title={t('wash.report.peakHours')} id="peak" flush>
          <Figures
            caption={t('wash.report.peakHours')}
            empty={t('wash.report.nothing')}
            columns={[t('wash.report.hour'), t('wash.report.count')]}
            rows={peak.map((x) => ({
              key: String(x.hour),
              cells: [<Ltr key="h">{`${String(x.hour).padStart(2, '0')}:00`}</Ltr>, x.orders],
            }))}
          />
        </Card>
      </Grid>
    </>
  );
}
