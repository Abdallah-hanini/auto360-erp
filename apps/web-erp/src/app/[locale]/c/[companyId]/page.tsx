import { unwrap, type FinancialSummary } from '@erp/api-client';
import {
  createTranslator,
  formatDateTime,
  groupDigits,
  isLocale,
  type Locale,
  type MessageKey,
} from '@erp/localization';
import { AlertTriangle, BookText, Landmark, Receipt, TrendingUp, Wallet } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { TrendChart } from '@/components/dashboard/charts';
import { MonthlyTrend } from '@/components/dashboard/MonthlyTrend';
import { FilterToggle } from '@/components/FilterToggle';
import { QuickActions } from '@/components/dashboard/QuickActions';
import { StreamedAlertsCard } from '@/components/dashboard/AlertsCard';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { Operations } from '@/components/dashboard/Operations';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  buttonSecondary,
  Card,
  filterBar,
  inputClass,
  Ltr,
  Notice,
  PageHeader,
  segmentGroup,
  segmentItem,
  Table,
  td,
  tdNum,
  th,
  thNum,
} from '@/components/ui';
import { Change } from '@/components/reports/Statements';
import { attempt } from '@/lib/api';
import { companyName, loadCompany, localName } from '@/lib/context';
import { changePct, minus } from '@/lib/trend';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function currentMonth(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' })
    .format(new Date())
    .slice(0, 7);
}
function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
/** Numbers only for chart geometry; every displayed figure is the exact decimal string. */
const num = (v: string) => Number(v);

export default async function ExecutiveDashboard({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ from?: string; to?: string; branch?: string }>;
}) {
  const { locale, companyId } = await params;
  const sp = await searchParams;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, can, company } = ctx.data;
  const base = `/${locale}/c/${companyId}`;
  if (!can('reports.financial.read'))
    return (
      <CompanyLinks
        locale={locale}
        base={base}
        can={can}
        title={companyName(company, locale)}
        alerts={<StreamedAlertsCard api={api} companyId={companyId} locale={locale} base={base} />}
        operations={<Operations api={api} companyId={companyId} locale={locale} base={base} can={can} />}
      />
    );

  const now = currentMonth(company.timezone);
  const to = sp.to && MONTH.test(sp.to) ? sp.to : now;
  const from = sp.from && MONTH.test(sp.from) ? sp.from : addMonths(to, -11);
  const branch = sp.branch && /^[0-9a-f-]{36}$/i.test(sp.branch) ? sp.branch : undefined;

  const [summary, branches] = await Promise.all([
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/reports/financial-summary', {
          params: { path: { companyId }, query: { from, to, ...(branch ? { branchId: branch } : {}) } },
        }),
      ),
    ),
    can('org.branch.read')
      ? attempt(async () =>
          unwrap(
            await api.GET('/api/v1/companies/{companyId}/branches', { params: { path: { companyId } } }),
          ),
        )
      : Promise.resolve({ ok: true as const, data: [] }),
  ]);

  const presets = [
    { label: t('dash.thisMonth'), from: now, to: now },
    { label: t('dash.last3'), from: addMonths(now, -2), to: now },
    { label: t('dash.thisYear'), from: `${now.slice(0, 4)}-01`, to: now },
    { label: t('dash.last12'), from: addMonths(now, -11), to: now },
  ];
  const href = (f: string, tt: string) => `${base}?from=${f}&to=${tt}${branch ? `&branch=${branch}` : ''}`;

  return (
    <>
      <PageHeader title={t('dash.title')}>
        {summary.ok ? (
          <span>
            {t('dash.freshness')}{' '}
            <time dateTime={summary.data.asOf}>
              {formatDateTime(locale, summary.data.asOf, company.timezone)}
            </time>
          </span>
        ) : null}
      </PageHeader>

      <QuickActions locale={locale} base={base} can={can} />

      <div data-filterbar className={filterBar}>
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label={t('dash.filters')}>
          <div data-more-filter className="flex flex-col gap-1.5">
            <label htmlFor="f-from" className="text-[13px] font-medium">
              {t('dash.from')}
            </label>
            <input
              id="f-from"
              name="from"
              type="month"
              defaultValue={from}
              className={`${inputClass} w-40`}
              dir="ltr"
            />
          </div>
          <div data-more-filter className="flex flex-col gap-1.5">
            <label htmlFor="f-to" className="text-[13px] font-medium">
              {t('dash.to')}
            </label>
            <input
              id="f-to"
              name="to"
              type="month"
              defaultValue={to}
              className={`${inputClass} w-40`}
              dir="ltr"
            />
          </div>
          {branches.ok && branches.data.length ? (
            <div data-more-filter className="flex flex-col gap-1.5">
              <label htmlFor="f-branch" className="text-[13px] font-medium">
                {t('common.branch')}
              </label>
              <select
                id="f-branch"
                name="branch"
                defaultValue={branch ?? ''}
                className={`${inputClass} w-52`}
              >
                <option value="">{t('dash.allBranches')}</option>
                {branches.data.map((b) => (
                  <option key={b.id} value={b.id}>{`${b.code} — ${localName(b, locale)}`}</option>
                ))}
              </select>
            </div>
          ) : null}
          <button data-more-filter type="submit" className={buttonSecondary}>
            {t('dash.apply')}
          </button>
          <FilterToggle locale={locale} />
          <div className={`${segmentGroup} sm:ms-auto`} role="group" aria-label={t('dash.period')}>
            {presets.map((p) => (
              <Link
                key={p.label}
                href={href(p.from, p.to)}
                aria-current={p.from === from && p.to === to ? 'true' : undefined}
                className={segmentItem}
              >
                {p.label}
              </Link>
            ))}
          </div>
        </form>
      </div>

      <StreamedAlertsCard api={api} companyId={companyId} locale={locale} base={base} />

      {!summary.ok ? (
        <ProblemNotice result={summary} locale={locale} />
      ) : (
        <DashboardBody partialMonth={now} locale={locale} base={base} data={summary.data} />
      )}

      <Operations api={api} companyId={companyId} locale={locale} base={base} can={can} />
    </>
  );
}

type Summary = FinancialSummary;

function DashboardBody({
  locale,
  base,
  data,
  partialMonth,
}: {
  locale: Locale;
  base: string;
  data: Summary;
  /** The current month in the company's time zone: not over yet. */
  partialMonth: string;
}) {
  const t = createTranslator(locale);
  const k = data.totals;
  const neg = (v: string) => v.startsWith('-');
  const noCash = data.exceptions.some((e) => e.kind === 'no_cash_accounts');
  const rtl = locale === 'ar';
  // Trend lines and the change against the previous month (when the range has two months or more).
  const series = {
    revenue: data.months.map((m) => m.revenue),
    grossProfit: data.months.map((m) => minus(m.revenue, m.cogs)),
    operatingExpenses: data.months.map((m) => m.operatingExpenses),
    netProfit: data.months.map((m) => m.netProfit),
  };
  const many = data.months.length > 1;
  const trend = (v: string[]) => (many ? v.map(num) : undefined);
  const mom = (v: string[], better: 'up' | 'down' = 'up') =>
    many ? (
      <span className="inline-flex flex-wrap items-center gap-1">
        <Change pct={changePct(v[v.length - 1]!, v[v.length - 2]!)} better={better} />
        <span>{t('dash.vsPrevMonth')}</span>
      </span>
    ) : undefined;
  const exceptionHref = (e: Summary['exceptions'][number]) =>
    e.kind === 'period_open_after_end'
      ? `${base}/periods`
      : e.kind === 'reversal_in_range' && e.recordId
        ? `${base}/journals/${e.recordId}`
        : `${base}/accounts`;

  return (
    <>
      {data.scope === 'branches' ? <Notice>{t('dash.scopeBranches')}</Notice> : null}
      <section
        aria-label={t('dash.title')}
        className="mb-4 grid grid-cols-2 gap-2 md:mb-6 md:gap-4 xl:grid-cols-3 2xl:grid-cols-6"
      >
        <KpiCard
          label={t('dash.revenue')}
          value={groupDigits(k.revenue)}
          currency={data.currency}
          icon={TrendingUp}
          trend={trend(series.revenue)}
          change={mom(series.revenue)}
        />
        <KpiCard
          label={t('dash.grossProfit')}
          value={groupDigits(k.grossProfit)}
          currency={data.currency}
          icon={Receipt}
          tone={neg(k.grossProfit) ? 'negative' : 'neutral'}
          trend={trend(series.grossProfit)}
          change={mom(series.grossProfit)}
          sub={
            k.grossMarginPercent === null ? (
              t('dash.marginNA')
            ) : (
              <>
                {t('dash.grossMargin')}: <Ltr>{k.grossMarginPercent}%</Ltr>
              </>
            )
          }
        />
        <KpiCard
          label={t('dash.operatingExpenses')}
          value={groupDigits(k.operatingExpenses)}
          currency={data.currency}
          icon={Wallet}
          trend={trend(series.operatingExpenses)}
          change={mom(series.operatingExpenses, 'down')}
        />
        <KpiCard
          label={t('dash.netProfit')}
          value={groupDigits(k.netProfit)}
          currency={data.currency}
          icon={TrendingUp}
          tone={neg(k.netProfit) ? 'negative' : 'positive'}
          trend={trend(series.netProfit)}
          change={mom(series.netProfit)}
        />
        <KpiCard
          label={t('dash.cashAndBank')}
          value={noCash ? '—' : groupDigits(k.cashAndBank)}
          currency={noCash ? undefined : data.currency}
          icon={Landmark}
          sub={noCash ? t('dash.notSetUp') : t('dash.cashAsOf')}
        />
        <KpiCard label={t('dash.journals')} value={String(k.journalCount)} icon={BookText} />
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card title={t('dash.trend')} id="trend">
            <MonthlyTrend
              label={t('dash.trend')}
              legendLabel={t('dash.trendLegend')}
              partialNote={t('dash.trendPartial')}
              partialMonth={partialMonth}
              locale={locale}
              currency={data.currency}
              names={{
                revenue: t('dash.revenue'),
                expenses: t('dash.expenses'),
                netProfit: t('dash.netProfit'),
              }}
              months={data.months.map((m) => ({
                month: m.month,
                revenue: num(m.revenue),
                expenses: num(m.cogs) + num(m.operatingExpenses),
                netProfit: num(m.netProfit),
                details: [
                  { key: 'revenue', label: t('dash.revenue'), value: groupDigits(m.revenue) },
                  { key: 'expenses', label: t('dash.cogs'), value: groupDigits(m.cogs) },
                  {
                    key: 'expenses',
                    label: t('dash.operatingExpenses'),
                    value: groupDigits(m.operatingExpenses),
                  },
                  { key: 'netProfit', label: t('dash.netProfit'), value: groupDigits(m.netProfit) },
                ],
              }))}
            />
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium text-[var(--color-primary)]">
                {t('dash.showTable')}
              </summary>
              <Table caption={t('dash.trend')}>
                <thead>
                  <tr>
                    <th scope="col" className={th}>
                      {t('dash.month')}
                    </th>
                    <th scope="col" className={thNum}>
                      {t('dash.revenue')}
                    </th>
                    <th scope="col" className={thNum}>
                      {t('dash.cogs')}
                    </th>
                    <th scope="col" className={thNum}>
                      {t('dash.operatingExpenses')}
                    </th>
                    <th scope="col" className={thNum}>
                      {t('dash.netProfit')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.months.map((m) => (
                    <tr key={m.month}>
                      <th scope="row" className={`${td} text-start font-medium whitespace-nowrap`}>
                        <Ltr>{m.month}</Ltr>
                      </th>
                      <td className={tdNum}>
                        <Ltr>{groupDigits(m.revenue)}</Ltr>
                      </td>
                      <td className={tdNum}>
                        <Ltr>{groupDigits(m.cogs)}</Ltr>
                      </td>
                      <td className={tdNum}>
                        <Ltr>{groupDigits(m.operatingExpenses)}</Ltr>
                      </td>
                      <td className={tdNum}>
                        <Ltr>{groupDigits(m.netProfit)}</Ltr>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </details>
          </Card>
        </div>

        <Card title={t('dash.exceptions')} id="exceptions">
          {data.exceptions.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{t('dash.noExceptions')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.exceptions.map((e, i) => (
                <li key={`${e.kind}-${e.recordId ?? i}`}>
                  <Link
                    href={exceptionHref(e)}
                    className="flex gap-3 rounded-[var(--radius-control)] border border-[var(--color-border)] p-3 text-sm hover:bg-[var(--color-surface-muted)]"
                  >
                    <AlertTriangle
                      aria-hidden
                      size={16}
                      className="mt-0.5 shrink-0 text-[var(--color-warning-brand)]"
                    />
                    <span className="min-w-0">
                      <span className="block font-medium">{t(`dash.exception.${e.kind}` as MessageKey)}</span>
                      {e.label || e.date ? (
                        <span className="block text-xs text-[var(--color-text-muted)]">
                          <Ltr>{[e.label, e.date].filter(Boolean).join(' · ')}</Ltr>
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {data.branches.length > 1 ? (
        <Card title={t('dash.branches')} id="branches" flush>
          <div className="p-5 pb-0">
            <TrendChart
              label={t('dash.branches')}
              rtl={rtl}
              height={240}
              categories={data.branches.map((b) => b.code ?? t('common.companyLevel'))}
              series={[
                {
                  name: t('dash.revenue'),
                  type: 'bar',
                  color: 'primary',
                  values: data.branches.map((b) => num(b.revenue)),
                },
                {
                  name: t('dash.expenses'),
                  type: 'bar',
                  color: 'muted',
                  values: data.branches.map((b) => num(b.expenses)),
                },
              ]}
            />
          </div>
          <Table caption={t('dash.branches')}>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  {t('common.branch')}
                </th>
                <th scope="col" className={thNum}>
                  {t('dash.revenue')}
                </th>
                <th scope="col" className={thNum}>
                  {t('dash.expenses')}
                </th>
                <th scope="col" className={thNum}>
                  {t('dash.netProfit')}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.branches.map((b) => (
                <tr key={b.branchId ?? 'company'}>
                  <th scope="row" className={`${td} text-start font-medium`}>
                    {b.branchId ? (
                      <>
                        <Ltr>{b.code}</Ltr> {locale === 'ar' && b.nameAr ? b.nameAr : b.name}
                      </>
                    ) : (
                      t('common.companyLevel')
                    )}
                  </th>
                  <td className={tdNum}>
                    <Ltr>{groupDigits(b.revenue)}</Ltr>
                  </td>
                  <td className={tdNum}>
                    <Ltr>{groupDigits(b.expenses)}</Ltr>
                  </td>
                  <td className={tdNum}>
                    <Ltr className={neg(b.netProfit) ? 'text-[var(--color-danger)]' : ''}>
                      {groupDigits(b.netProfit)}
                    </Ltr>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}
    </>
  );
}

function CompanyLinks({
  locale,
  base,
  can,
  title,
  alerts,
  operations,
}: {
  locale: Locale;
  base: string;
  can: (p: string) => boolean;
  title: string;
  alerts: ReactNode;
  operations: ReactNode;
}) {
  const t = createTranslator(locale);
  const areas = [
    { href: `${base}/journals`, label: t('nav.journals'), p: 'accounting.journal.read' },
    { href: `${base}/accounts`, label: t('nav.accounts'), p: 'accounting.account.read' },
    { href: `${base}/periods`, label: t('nav.periods'), p: 'accounting.period.read' },
    { href: `${base}/branches`, label: t('nav.branches'), p: 'org.branch.read' },
    { href: `${base}/audit`, label: t('nav.audit'), p: 'audit.read' },
  ].filter((a) => can(a.p));
  return (
    <>
      <PageHeader title={title}>{t('overview.intro')}</PageHeader>
      <QuickActions locale={locale} base={base} can={can} />
      {alerts}
      {operations}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {areas.map((a) => (
          <li key={a.href}>
            <Link href={a.href} className={`${buttonSecondary} w-full justify-start`}>
              {a.label}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
