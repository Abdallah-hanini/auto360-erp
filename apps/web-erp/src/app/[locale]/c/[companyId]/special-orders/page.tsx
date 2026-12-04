import { unwrap } from '@erp/api-client';
import { createTranslator, formatDateTime, isLocale, type MessageKey } from '@erp/localization';
import { PackageSearch } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Badge, Card, EmptyState, Ltr, PageHeader, Tabs } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';

/** Parts ordered for jobs, oldest first: what is still awaited from suppliers (T-77). */
export default async function SpecialOrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const status = (await searchParams).status === 'all' ? 'all' : 'open';
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, company } = ctx.data;
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/special-orders', {
        params: { path: { companyId }, query: { status } },
      }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const base = `/${locale}/c/${companyId}`;
  return (
    <>
      <PageHeader title={t('so.title')}>{t('so.listHelp')}</PageHeader>
      <Tabs
        label={t('so.title')}
        items={[
          { href: `${base}/special-orders`, label: t('so.waiting'), current: status === 'open' },
          { href: `${base}/special-orders?status=all`, label: t('so.all'), current: status === 'all' },
        ]}
      />
      {res.data.orders.length === 0 ? (
        <EmptyState icon={<PackageSearch aria-hidden size={18} />}>{t('so.none')}</EmptyState>
      ) : (
        <Card title={t('so.title')} flush>
          <DataTable
            locale={locale}
            tableId="special-orders"
            caption={t('so.title')}
            exportName="special-orders"
            columns={[
              { key: 'sku', label: t('inv.sku') },
              { key: 'qty', label: t('inv.quantity'), numeric: true },
              { key: 'job', label: t('so.job') },
              { key: 'supplier', label: t('pur.supplier') },
              { key: 'ordered', label: t('so.ordered') },
              { key: 'days', label: t('so.days'), numeric: true },
              { key: 'status', label: t('common.status') },
            ]}
            rows={res.data.orders.map((o) => ({
              id: o.id,
              attrs: { 'data-special-order': o.sku, 'data-status': o.status },
              values: [
                `${o.sku} ${o.partName}`,
                o.quantity,
                `${o.jobNumber} ${o.plate} ${o.customerName}`,
                o.supplierName ?? null,
                o.orderedAt,
                o.daysWaiting,
                t(`jp.status.${o.status}` as MessageKey),
              ],
              cells: [
                <span key="p">
                  <Ltr>{o.sku}</Ltr> {o.partName}
                </span>,
                <Ltr key="q">{`${o.quantity} ${t(`inv.unit.${o.unit}` as MessageKey)}`}</Ltr>,
                <span key="j">
                  <Link
                    href={`${base}/jobs/${o.jobId}`}
                    className="font-medium text-[var(--color-primary)] hover:underline"
                  >
                    <Ltr>{o.jobNumber}</Ltr>
                  </Link>
                  <span className="block text-xs text-[var(--color-text-muted)]">
                    <Ltr>{o.plate}</Ltr> · {o.customerName} · {o.branchCode}
                  </span>
                </span>,
                <span key="s">
                  {o.supplierName ?? '—'}
                  {o.orderRef ? (
                    <span className="block text-xs text-[var(--color-text-muted)]">
                      <Ltr>{o.orderRef}</Ltr>
                    </span>
                  ) : null}
                </span>,
                formatDateTime(locale, o.orderedAt, company.timezone),
                <Ltr key="d">{String(o.daysWaiting)}</Ltr>,
                <Badge
                  key="st"
                  tone={o.status === 'ordered' ? 'warning' : o.status === 'cancelled' ? 'neutral' : 'success'}
                >
                  {t(`jp.status.${o.status}` as MessageKey)}
                </Badge>,
              ],
            }))}
          />
        </Card>
      )}
    </>
  );
}
