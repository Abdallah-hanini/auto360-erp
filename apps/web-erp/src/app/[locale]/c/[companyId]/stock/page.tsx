import { unwrap } from '@erp/api-client';
import { createTranslator, formatDateTime, isLocale, type MessageKey } from '@erp/localization';
import { Boxes } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Badge, Card, EmptyState, Ltr, PageHeader, td } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';

/** Stock value by part, reconciled to the inventory account (T-74). */
export default async function StockPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, company } = ctx.data;
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/inventory/valuation', { params: { path: { companyId } } }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const v = res.data;
  const base = `/${locale}/c/${companyId}`;
  return (
    <>
      <PageHeader title={t('inv.stockValue')}>
        {t('labour.asOf')} <time dateTime={v.asOf}>{formatDateTime(locale, v.asOf, company.timezone)}</time>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm" data-reconciliation>
        <span>
          {t('inv.totalValue')}:{' '}
          <strong>
            <Ltr>{`${v.totalValue} ${v.currency}`}</Ltr>
          </strong>
        </span>
        <span>
          {t('inv.ledgerBalance')}: <Ltr>{v.ledgerBalance ? `${v.ledgerBalance} ${v.currency}` : '—'}</Ltr>
        </span>
        {v.ledgerBalance === null ? (
          <Badge>{t('inv.noInventoryAccount')}</Badge>
        ) : v.reconciled ? (
          <Badge tone="success">{t('inv.reconciled')}</Badge>
        ) : (
          <Badge tone="danger">{t('inv.notReconciled')}</Badge>
        )}
      </div>
      {v.rows.length === 0 ? (
        <EmptyState icon={<Boxes aria-hidden size={18} />}>{t('inv.noStock')}</EmptyState>
      ) : (
        <Card title={t('inv.stockValue')} flush>
          <DataTable
            locale={locale}
            tableId="stock"
            caption={t('inv.stockValue')}
            exportName="stock-value"
            columns={[
              { key: 'sku', label: t('inv.sku') },
              { key: 'name', label: t('bay.name') },
              { key: 'onHand', label: t('inv.onHand'), numeric: true },
              { key: 'cost', label: t('inv.avgCost'), numeric: true },
              { key: 'value', label: t('inv.value'), numeric: true },
            ]}
            rows={v.rows.map((r) => {
              const onHand = `${r.onHand} ${t(`inv.unit.${r.unit}` as MessageKey)}`;
              return {
                id: r.partId,
                values: [r.sku, r.name, r.onHand, r.averageCost ?? null, r.value],
                cells: [
                  <Link
                    key="s"
                    href={`${base}/parts/${r.partId}`}
                    className="text-[var(--color-primary)] hover:underline"
                  >
                    <Ltr>{r.sku}</Ltr>
                  </Link>,
                  r.name,
                  <Ltr key="h">{onHand}</Ltr>,
                  <Ltr key="c">{r.averageCost ?? '—'}</Ltr>,
                  <Ltr key="v">{r.value}</Ltr>,
                ],
              };
            })}
            footer={
              <tr>
                <th scope="row" colSpan={99} className={`${td} text-end font-semibold`}>
                  {t('labour.total')}: <Ltr>{`${v.totalValue} ${v.currency}`}</Ltr>
                </th>
              </tr>
            }
          />
        </Card>
      )}
    </>
  );
}
