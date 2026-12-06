import { unwrap } from '@erp/api-client';
import { createTranslator, formatDateTime, isLocale, type MessageKey } from '@erp/localization';
import { WASH_STATUSES, type WashStatus } from '@erp/validation';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Money, washBranches, WashStatusBadge } from '@/components/carwash/shared';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  buttonPrimary,
  buttonSecondary,
  fieldLabel,
  filterBar,
  inputClass,
  Ltr,
  PageHeader,
  Table,
  td,
  tdNum,
  th,
  thNum,
} from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';

/** Every wash order of a branch, newest first. */
export default async function WashHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ branch?: string; q?: string; status?: string; page?: string }>;
}) {
  const { locale, companyId } = await params;
  const sp = await searchParams;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, me, company } = ctx.data;
  const { list, branchId } = await washBranches(api, me, companyId, locale, sp.branch);
  if (!branchId) return <ProblemNotice result={{ status: 403 }} locale={locale} />;
  const status = WASH_STATUSES.includes(sp.status as WashStatus) ? (sp.status as WashStatus) : undefined;
  const q = sp.q?.trim().slice(0, 50) || undefined;
  const page = Math.min(Math.max(Number.parseInt(sp.page ?? '1', 10) || 1, 1), 10_000);
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/branches/{branchId}/wash-orders', {
        params: { path: { companyId, branchId }, query: { status, q, page } },
      }),
    ),
  );
  const base = `/${locale}/c/${companyId}/car-wash`;
  const pageHref = (n: number) =>
    `${base}/history?${new URLSearchParams({ branch: branchId, ...(status ? { status } : {}), ...(q ? { q } : {}), page: String(n) })}`;
  return (
    <>
      <PageHeader title={t('wash.history')} />
      <div className={filterBar}>
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label={t('wash.history')}>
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
          ) : null}
          <label className={fieldLabel}>
            {t('wash.search')}
            <input name="q" defaultValue={q} maxLength={50} className={`${inputClass} w-56`} />
          </label>
          <label className={fieldLabel}>
            {t('common.status')}
            <select name="status" defaultValue={status ?? ''} className={`${inputClass} w-48`}>
              <option value="">{t('wash.allStatuses')}</option>
              {WASH_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`wash.status.${s}` as MessageKey)}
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
      ) : res.data.orders.length === 0 ? (
        <p className="text-sm text-[var(--color-text-muted)]">{t('wash.noOrders')}</p>
      ) : (
        <>
          <Table caption={t('wash.history')}>
            <thead>
              <tr>
                {(
                  ['wash.number', 'wash.vehicle', 'job.customer', 'common.status', 'wash.created'] as const
                ).map((k) => (
                  <th key={k} scope="col" className={th}>
                    {t(k)}
                  </th>
                ))}
                <th scope="col" className={thNum}>
                  {t('wash.total')}
                </th>
              </tr>
            </thead>
            <tbody>
              {res.data.orders.map((o) => (
                <tr key={o.id}>
                  <th scope="row" className={`${td} text-start font-medium`}>
                    <Link
                      href={`${base}/orders/${o.id}`}
                      className="text-[var(--color-primary)] hover:underline"
                    >
                      <Ltr>{o.number}</Ltr>
                    </Link>
                  </th>
                  <td className={td}>
                    <Ltr>{o.plate}</Ltr> · {o.vehicleName}
                  </td>
                  <td className={td}>{o.customerName}</td>
                  <td className={td}>
                    <WashStatusBadge status={o.status} paused={o.paused} locale={locale} />
                  </td>
                  <td className={td}>{formatDateTime(locale, o.createdAt, company.timezone)}</td>
                  <td className={tdNum}>
                    <Money value={o.total} currency={o.currency} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <nav className="mt-3 flex gap-2" aria-label={t('wash.history')}>
            {res.data.page > 1 ? (
              <Link href={pageHref(res.data.page - 1)} className={buttonSecondary}>
                {t('wash.previous')}
              </Link>
            ) : null}
            {res.data.page * res.data.pageSize < res.data.total ? (
              <Link href={pageHref(res.data.page + 1)} className={buttonSecondary}>
                {t('wash.next')}
              </Link>
            ) : null}
          </nav>
        </>
      )}
    </>
  );
}
