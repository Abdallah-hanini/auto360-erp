import { unwrap } from '@erp/api-client';
import { DataTable } from '@/components/DataTable';
import { createTranslator, formatDateTime, groupDigits, isLocale, type MessageKey } from '@erp/localization';
import { PackageX, ShoppingCart, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { PrintButton } from '@/components/PrintButton';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Amount } from '@/components/reports/LedgerParts';
import { BranchYearFilters, branchOptions } from '@/components/reports/Statements';
import { Badge, Card, EmptyState, Ltr, PageHeader } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany, localName } from '@/lib/context';

const UUID = /^[0-9a-f-]{36}$/i;

/** Low stock (RPT-INV-03, R3a): parts at or below their reorder point with a suggested order. */
export default async function LowStockPage({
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
  const { api, can, company } = ctx.data;
  const branch = sp.branch && UUID.test(sp.branch) ? sp.branch : undefined;
  const base = `/${locale}/c/${companyId}`;
  const [res, branches] = await Promise.all([
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/reports/low-stock', {
          params: { path: { companyId }, query: branch ? { branchId: branch } : {} },
        }),
      ),
    ),
    branchOptions(api, can, companyId, locale),
  ]);
  const cur = company.baseCurrency;
  return (
    <>
      <PageHeader
        title={t('plan.lowStock')}
        back={{ href: `${base}/reports`, label: t('rpt.center') }}
        actions={<PrintButton label={t('rpt.print')} />}
      >
        {res.ok ? (
          <span>
            {t('plan.computedAt')}{' '}
            <time dateTime={res.data.asOf}>{formatDateTime(locale, res.data.asOf, company.timezone)}</time>
          </span>
        ) : null}
      </PageHeader>
      <BranchYearFilters
        locale={locale}
        action={`${base}/reports/low-stock`}
        branch={branch}
        branches={branches}
        allLabel={t('dash.allBranches')}
      />
      {!res.ok ? (
        <ProblemNotice result={res} locale={locale} />
      ) : (
        <>
          <section aria-label={t('plan.lowStock')} className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <KpiCard
              label={t('plan.outOfStock')}
              value={String(res.data.outCount)}
              icon={PackageX}
              tone={res.data.outCount ? 'negative' : 'neutral'}
            />
            <KpiCard
              label={t('plan.belowPoint')}
              value={String(res.data.lowCount)}
              icon={TriangleAlert}
              sub={t('plan.levelsSet').replace('{n}', String(res.data.levelsSet))}
            />
            <KpiCard
              label={t('plan.suggestedValue')}
              value={groupDigits(res.data.suggestedValue)}
              currency={cur}
              icon={ShoppingCart}
              sub={t('plan.atAverageCost')}
            />
          </section>
          <Card title={t('plan.toReorder')} id="to-reorder" flush>
            {res.data.levelsSet === 0 ? (
              <EmptyState title={t('plan.noPointsTitle')}>{t('plan.noPoints')}</EmptyState>
            ) : res.data.lines.length === 0 ? (
              <EmptyState>{t('plan.allAbove')}</EmptyState>
            ) : (
              <DataTable
                locale={locale}
                tableId="low-stock"
                caption={t('plan.toReorder')}
                pageSize={Infinity}
                columns={[
                  { key: 'sku', label: t('inv.sku') },
                  { key: 'branch', label: t('common.branch') },
                  { key: 'onHand', label: t('inv.onHand'), numeric: true },
                  { key: 'reserved', label: t('jp.reserved'), numeric: true },
                  { key: 'available', label: t('plan.available'), numeric: true },
                  { key: 'point', label: t('plan.reorderPoint'), numeric: true },
                  { key: 'suggested', label: t('plan.suggested'), numeric: true },
                  { key: 'value', label: t('plan.suggestedValueCol'), numeric: true },
                  { key: 'status', label: t('plan.status') },
                ]}
                rows={res.data.lines.map((l) => {
                  const status = t(l.status === 'out' ? 'plan.out' : 'plan.low');
                  return {
                    id: `${l.partId}-${l.branchId}`,
                    attrs: { 'data-low-stock': l.sku, 'data-status': l.status },
                    values: [
                      `${l.sku} ${localName(l, locale)}`,
                      l.branchCode,
                      l.onHand,
                      l.reserved,
                      l.available,
                      l.minQuantity,
                      l.suggested,
                      l.suggestedValue ?? null,
                      status,
                    ],
                    cells: [
                      <span key="s">
                        <Link
                          href={`${base}/parts/${l.partId}`}
                          className="text-[var(--color-primary)] hover:underline"
                        >
                          <Ltr>{l.sku}</Ltr>
                        </Link>{' '}
                        {localName(l, locale)}
                      </span>,
                      l.branchCode,
                      <Ltr key="h">{l.onHand}</Ltr>,
                      <Ltr key="r">{l.reserved}</Ltr>,
                      <Ltr key="a">{l.available}</Ltr>,
                      <Ltr key="p">{l.minQuantity}</Ltr>,
                      <strong key="g">
                        <Ltr>{`${l.suggested} ${t(`inv.unit.${l.unit}` as MessageKey)}`}</Ltr>
                      </strong>,
                      l.suggestedValue ? <Amount key="v" value={l.suggestedValue} /> : '—',
                      <Badge key="b" tone={l.status === 'out' ? 'danger' : 'warning'}>
                        {status}
                      </Badge>,
                    ],
                  };
                })}
              />
            )}
          </Card>
          <p className="text-xs text-[var(--color-text-muted)]">{t('plan.lowStockNote')}</p>
        </>
      )}
    </>
  );
}
