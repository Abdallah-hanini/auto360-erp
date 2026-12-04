import { unwrap } from '@erp/api-client';
import { createTranslator, formatDateTime, isLocale, type MessageKey } from '@erp/localization';
import { Boxes } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import { FilterChip } from '@/components/inventory/FilterChip';
import { ShareBar } from '@/components/inventory/ShareBar';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Badge, Card, EmptyState, Ltr, PageHeader, td } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';

/** Stock value by part, reconciled to the inventory account (T-74). */
export default async function StockPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ category?: string }>;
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
  const wanted = (await searchParams).category;
  // Values per category come from the API; choosing one only narrows the table below.
  const chosen = v.categories.find((c) => (c.categoryId ?? 'none') === wanted);
  const named = (name?: string | null, nameAr?: string | null) =>
    (locale === 'ar' && nameAr ? nameAr : name) ?? t('inv.noCategory');
  const rows = chosen ? v.rows.filter((r) => r.categoryId === chosen.categoryId) : v.rows;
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
        <>
          <Card title={t('inv.valueByCategory')} id="by-category">
            <ul className="grid grid-cols-1 gap-x-8 gap-y-1 md:grid-cols-2">
              {v.categories.map((c) => {
                const key = c.categoryId ?? 'none';
                const current = chosen !== undefined && chosen.categoryId === c.categoryId;
                return (
                  <li key={key} data-category-value={c.name ?? ''}>
                    <Link
                      href={current ? `${base}/stock` : `${base}/stock?category=${key}`}
                      scroll={false}
                      aria-current={current ? 'true' : undefined}
                      className="flex flex-col gap-1.5 rounded-[var(--radius-control)] px-3 py-2 hover:bg-[var(--color-surface-muted)] aria-[current=true]:bg-[var(--color-surface-muted)] aria-[current=true]:ring-1 aria-[current=true]:ring-[var(--color-primary)]"
                    >
                      <span className="flex flex-wrap justify-between gap-x-3 text-sm">
                        <span className="font-medium">{named(c.name, c.nameAr)}</span>
                        <Ltr className="font-semibold">{`${c.value} ${v.currency}`}</Ltr>
                      </span>
                      <ShareBar percent={c.sharePct} />
                      <span className="text-xs">
                        {t('inv.partCount')}: {c.parts} · <Ltr>{`${c.sharePct}%`}</Ltr>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
          {chosen ? (
            <div className="mb-4 flex flex-wrap items-center gap-2" data-stock-category>
              <FilterChip href={`${base}/stock`} label={t('inv.allCategories')} current={false} />
              <FilterChip
                href={`${base}/stock?category=${chosen.categoryId ?? 'none'}`}
                label={named(chosen.name, chosen.nameAr)}
                count={chosen.parts}
                current
              />
            </div>
          ) : null}
          <Card title={t('inv.stockValue')} flush>
            <DataTable
              locale={locale}
              tableId="stock"
              caption={t('inv.stockValue')}
              exportName="stock-value"
              columns={[
                { key: 'sku', label: t('inv.sku') },
                { key: 'name', label: t('bay.name') },
                { key: 'category', label: t('inv.category') },
                { key: 'onHand', label: t('inv.onHand'), numeric: true },
                { key: 'cost', label: t('inv.avgCost'), numeric: true },
                { key: 'value', label: t('inv.value'), numeric: true },
              ]}
              rows={rows.map((r) => {
                const onHand = `${r.onHand} ${t(`inv.unit.${r.unit}` as MessageKey)}`;
                return {
                  id: r.partId,
                  values: [
                    r.sku,
                    named(r.name, r.nameAr),
                    named(r.categoryName, r.categoryNameAr),
                    r.onHand,
                    r.averageCost ?? null,
                    r.value,
                  ],
                  cells: [
                    <Link
                      key="s"
                      href={`${base}/parts/${r.partId}`}
                      className="text-[var(--color-primary)] hover:underline whitespace-nowrap"
                    >
                      <Ltr>{r.sku}</Ltr>
                    </Link>,
                    named(r.name, r.nameAr),
                    named(r.categoryName, r.categoryNameAr),
                    <Ltr key="h">{onHand}</Ltr>,
                    <Ltr key="c">{r.averageCost ?? '—'}</Ltr>,
                    <Ltr key="v">{r.value}</Ltr>,
                  ],
                };
              })}
              footer={
                <tr>
                  <th scope="row" colSpan={99} className={`${td} text-end font-semibold`}>
                    {t('labour.total')}: <Ltr>{`${chosen?.value ?? v.totalValue} ${v.currency}`}</Ltr>
                  </th>
                </tr>
              }
            />
          </Card>
        </>
      )}
    </>
  );
}
