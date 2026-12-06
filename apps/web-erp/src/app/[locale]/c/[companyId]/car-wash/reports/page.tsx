import { unwrap } from '@erp/api-client';
import { createTranslator, formatDateTime, groupDigits, isLocale } from '@erp/localization';
import { notFound } from 'next/navigation';
import { amount, Figures } from '@/components/carwash/ReportParts';
import { washBranches } from '@/components/carwash/shared';
import { ProblemNotice } from '@/components/ProblemNotice';
import { ReportActions } from '@/components/reports/ReportActions';
import {
  Badge,
  buttonPrimary,
  Card,
  fieldLabel,
  filterBar,
  inputClass,
  Ltr,
  PageHeader,
} from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { fill } from '@/lib/notifications';
import { requestExportAction } from '../../export-actions';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** Car wash operations, money, customers and staff for a period. */
export default async function WashReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ from?: string; to?: string; branch?: string; service?: string; staff?: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const sp = await searchParams;
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, me, company, can } = ctx.data;
  const { list } = await washBranches(api, me, companyId, locale);
  const branchId = list.some((b) => b.id === sp.branch) ? sp.branch : undefined;
  const id = (v?: string) => (v && UUID.test(v) ? v : undefined);
  const day = (v?: string) => (v && DAY.test(v) ? v : undefined);
  const serviceId = id(sp.service);
  const staffId = id(sp.staff);
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/wash-report', {
        params: {
          path: { companyId },
          query: { from: day(sp.from), to: day(sp.to), branchId, serviceId, staffId },
        },
      }),
    ),
  );
  const r = res.ok ? res.data : null;
  const minutes = (v: number | null) => (v === null ? '—' : fill(t('wash.report.minutes'), { n: String(v) }));
  const name = (x: { name: string; nameAr: string | null }) =>
    locale === 'ar' && x.nameAr ? x.nameAr : x.name;
  const pairs = (list: [string, React.ReactNode][]) => (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-[1fr_auto_1fr_auto]">
      {list.map(([k, v]) => (
        <div key={k} className="contents" data-figure={k}>
          <dt className="text-[var(--color-text-muted)]">{k}</dt>
          <dd className="text-end font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <>
      <PageHeader
        title={t('nav.washReports')}
        actions={
          <ReportActions
            locale={locale}
            printLabel={t('rpt.print')}
            action={
              r?.money && can('reports.financial.read')
                ? requestExportAction.bind(null, locale, companyId)
                : undefined
            }
            initial={{ kind: 'car_wash', from: r?.from, to: r?.to ?? '', branchId, serviceId, staffId }}
          />
        }
      >
        {r ? (
          <span>
            <Ltr>{`${r.from} – ${r.to}`}</Ltr> · {r.currency} · {t('dash.freshness')}{' '}
            <time dateTime={r.asOf}>{formatDateTime(locale, r.asOf, company.timezone)}</time>
          </span>
        ) : null}
      </PageHeader>
      <div className={`${filterBar} print:hidden`}>
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label={t('wash.period')}>
          <label className={fieldLabel}>
            {t('wash.from')}
            <input
              type="date"
              name="from"
              defaultValue={r?.from ?? sp.from}
              className={`${inputClass} w-44`}
            />
          </label>
          <label className={fieldLabel}>
            {t('wash.to')}
            <input type="date" name="to" defaultValue={r?.to ?? sp.to} className={`${inputClass} w-44`} />
          </label>
          {list.length > 1 ? (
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
          ) : null}
          <label className={fieldLabel}>
            {t('wash.serviceName')}
            <select name="service" defaultValue={serviceId ?? ''} className={`${inputClass} w-52`}>
              <option value="">{t('wash.report.allServices')}</option>
              {r?.options.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {name(s)}
                </option>
              ))}
            </select>
          </label>
          <label className={fieldLabel}>
            {t('wash.staff')}
            <select name="staff" defaultValue={staffId ?? ''} className={`${inputClass} w-52`}>
              <option value="">{t('wash.report.allStaff')}</option>
              {r?.options.staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={buttonPrimary}>
            {t('ledger.apply')}
          </button>
        </form>
      </div>
      {!res.ok ? (
        <ProblemNotice result={res} locale={locale} />
      ) : (
        <div className="flex flex-col gap-4">
          <Card title={t('wash.report.operations')} id="operations">
            {pairs([
              [t('wash.report.taken'), res.data.operations.taken],
              [t('wash.report.completed'), res.data.operations.completed],
              [t('wash.report.cancelled'), res.data.operations.cancelled],
              [t('wash.report.servicesDone'), res.data.operations.servicesCompleted],
              [t('wash.report.averageWait'), minutes(res.data.operations.averageWaitMinutes)],
              [t('wash.report.averageService'), minutes(res.data.operations.averageServiceMinutes)],
            ])}
          </Card>
          {res.data.money ? (
            <Card title={t('wash.report.money')} id="money">
              {pairs([
                [t('rpt.salesExTax'), amount(res.data.money.sales)],
                [t('wash.report.orderValue'), amount(res.data.money.averageOrderValue)],
                [t('rpt.invoices'), res.data.money.invoices],
                [t('wash.report.refunds'), amount(res.data.money.refunds)],
                [t('rpt.discounts'), amount(res.data.money.discounts)],
                [t('rpt.tax'), amount(res.data.money.tax)],
                [t('wash.report.consumables'), amount(res.data.money.consumables)],
                [t('wash.report.margin'), amount(res.data.money.margin)],
              ])}
              {res.data.money.reconciled === null ? (
                <p className="mt-3 text-sm text-[var(--color-text-muted)]">{t('wash.report.filteredNote')}</p>
              ) : (
                <p
                  className="mt-3 flex flex-wrap items-center gap-2 text-sm"
                  data-reconciled={String(res.data.money.reconciled)}
                >
                  <Badge tone={res.data.money.reconciled ? 'success' : 'warning'}>
                    {res.data.money.reconciled ? `✓ ${t('wash.report.matches')}` : t('wash.report.differs')}
                  </Badge>
                  {res.data.money.ledgerRevenue !== null ? (
                    <span className="text-[var(--color-text-muted)]">
                      {fill(t('wash.report.ledger'), {
                        total: groupDigits(res.data.money.ledgerRevenue),
                        other: groupDigits(res.data.money.otherEntries!),
                      })}
                    </span>
                  ) : null}
                </p>
              )}
              <p className="mt-2 text-xs text-[var(--color-text-muted)]">{t('wash.report.moneyNote')}</p>
            </Card>
          ) : null}
          <Card title={t('wash.report.byService')} id="by-service" flush>
            <Figures
              caption={t('wash.report.byService')}
              empty={t('wash.report.nothing')}
              columns={[
                t('wash.serviceName'),
                t('wash.report.count'),
                ...(res.data.money ? [t('rpt.salesExTax')] : []),
              ]}
              rows={res.data.services.map((s) => ({
                key: s.name,
                cells: [
                  name(s),
                  s.quantity,
                  ...(res.data.money
                    ? [amount(res.data.money.byService.find((x) => x.name === s.name)?.amount ?? '0.00')]
                    : []),
                ],
              }))}
            />
          </Card>
          <Card title={t('wash.report.byStaff')} id="by-staff" flush>
            <Figures
              caption={t('wash.report.byStaff')}
              empty={t('wash.report.nothing')}
              columns={[
                t('wash.staff'),
                t('wash.report.washes'),
                t('wash.report.averageService'),
                ...(res.data.money ? [t('wash.report.share')] : []),
                t('wash.report.commission'),
              ]}
              rows={res.data.staff.map((s) => ({
                key: s.userId,
                cells: [
                  s.name,
                  s.washes,
                  minutes(s.averageMinutes),
                  ...(res.data.money ? [amount(s.revenue)] : []),
                  amount(s.commission),
                ],
              }))}
            />
          </Card>
          <Card title={t('wash.report.customers')} id="customers" flush>
            <div className="p-4">
              {pairs([
                [t('wash.report.served'), res.data.customers.served],
                [t('wash.report.newCustomers'), res.data.customers.new],
                [t('wash.report.returningCustomers'), res.data.customers.returning],
                [t('wash.report.averageVisits'), res.data.customers.averageVisits ?? '—'],
              ])}
            </div>
            <Figures
              caption={t('wash.report.topCustomers')}
              empty={t('wash.report.nothing')}
              columns={[
                t('wash.report.topCustomers'),
                t('wash.report.visits'),
                ...(res.data.money ? [t('wash.report.spent'), t('wash.report.lifetime')] : []),
              ]}
              rows={res.data.customers.top.map((c, i) => ({
                key: `${i}`,
                cells: [c.name, c.visits, ...(res.data.money ? [amount(c.spent), amount(c.lifetime)] : [])],
              }))}
            />
          </Card>
          <Card title={t('wash.report.stations')} id="stations" flush>
            <Figures
              caption={t('wash.report.stations')}
              empty={t('wash.report.nothing')}
              columns={[
                t('wash.report.station'),
                t('wash.report.washes'),
                t('wash.report.busy'),
                t('wash.report.utilisation'),
              ]}
              rows={res.data.operations.stations.map((s) => ({
                key: `${s.branchCode}-${s.code}`,
                cells: [
                  `${s.branchCode} · ${s.code} · ${s.name}`,
                  s.washes,
                  minutes(s.busyMinutes),
                  s.utilisationPct === null ? '—' : <Ltr key="u">{`${s.utilisationPct} %`}</Ltr>,
                ],
              }))}
            />
          </Card>
          <Card title={t('wash.report.byDay')} id="by-day" flush>
            <Figures
              caption={t('wash.report.byDay')}
              empty={t('wash.report.nothing')}
              columns={[
                t('wash.date'),
                t('wash.report.taken'),
                t('wash.report.completed'),
                t('wash.report.cancelled'),
                ...(res.data.money ? [t('rpt.salesExTax')] : []),
              ]}
              rows={res.data.operations.byDay
                .map((d, i) => ({ d, sales: res.data.money?.byDay[i]?.sales }))
                .filter(
                  ({ d, sales }) => d.taken || d.completed || d.cancelled || (sales && Number(sales) !== 0),
                )
                .reverse()
                .map(({ d, sales }) => ({
                  key: d.date,
                  cells: [
                    <Ltr key="d">{d.date}</Ltr>,
                    d.taken,
                    d.completed,
                    d.cancelled,
                    ...(res.data.money ? [amount(sales ?? null)] : []),
                  ],
                }))}
            />
          </Card>
        </div>
      )}
    </>
  );
}
