import { unwrap } from '@erp/api-client';
import { DataTable } from '@/components/DataTable';
import { createTranslator, formatDateTime, isLocale, type MessageKey } from '@erp/localization';
import { notFound } from 'next/navigation';
import { ReportActions } from '@/components/reports/ReportActions';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Amount } from '@/components/reports/LedgerParts';
import { AgingTable, AsOfFilters, branchOptions, Reconciliation } from '@/components/reports/Statements';
import { Card, EmptyState, Ltr, PageHeader } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { asOfDate } from '@/lib/ledger';
import { requestExportAction } from '../../export-actions';

const UUID = /^[0-9a-f-]{36}$/i;

/** Customer receivables by age, reconciled to the control account (RPT-FIN). */
export default async function ReceivablesAgingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ asOf?: string; branch?: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const sp = await searchParams;
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, can, company } = ctx.data;
  const asOf = asOfDate(company.timezone, sp);
  const branch = sp.branch && UUID.test(sp.branch) ? sp.branch : undefined;
  const base = `/${locale}/c/${companyId}`;
  const [res, branches] = await Promise.all([
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/reports/receivables-aging', {
          params: { path: { companyId }, query: { asOf, ...(branch ? { branchId: branch } : {}) } },
        }),
      ),
    ),
    branchOptions(api, can, companyId, locale),
  ]);
  const partyHref = can('crm.customer.read') ? (id: string) => `${base}/customers/${id}` : undefined;
  return (
    <>
      <PageHeader
        title={t('rpt.ar')}
        back={{ href: `${base}/reports`, label: t('rpt.center') }}
        actions={
          <ReportActions
            locale={locale}
            printLabel={t('rpt.print')}
            action={res.ok ? requestExportAction.bind(null, locale, companyId) : undefined}
            initial={{ kind: 'receivables_aging', to: asOf, branchId: branch }}
          />
        }
      >
        {res.ok ? (
          <span>
            {t('rpt.asOf')} <Ltr>{res.data.asOfDate}</Ltr> · {company.baseCurrency} · {t('dash.freshness')}{' '}
            <time dateTime={res.data.asOf}>{formatDateTime(locale, res.data.asOf, company.timezone)}</time>
          </span>
        ) : null}
      </PageHeader>
      <AsOfFilters
        locale={locale}
        action={`${base}/reports/receivables`}
        timeZone={company.timezone}
        asOf={asOf}
        branch={branch}
        branches={branches}
      />
      {!res.ok ? (
        <ProblemNotice result={res} locale={locale} />
      ) : (
        <>
          <Reconciliation
            locale={locale}
            reconciled={res.data.reconciled}
            documents={res.data.total}
            ledger={res.data.ledgerBalance ?? null}
            currency={company.baseCurrency}
          />
          {res.data.parties.length === 0 ? (
            <Card>
              <EmptyState>{t('rpt.nothingOpen')}</EmptyState>
            </Card>
          ) : (
            <>
              <Card title={t('rpt.byParty')} id="by-party" flush>
                <AgingTable
                  locale={locale}
                  caption={t('rpt.ar')}
                  partyLabel={t('rpt.customer')}
                  buckets={res.data.buckets}
                  parties={res.data.parties}
                  totals={res.data.totals}
                  total={res.data.total}
                  partyHref={partyHref}
                />
              </Card>
              <Card title={t('rpt.openDocuments')} id="documents" flush>
                <DataTable
                  locale={locale}
                  tableId="receivables"
                  caption={t('rpt.openDocuments')}
                  pageSize={Infinity}
                  columns={[
                    { key: 'number', label: t('inv.number') },
                    { key: 'party', label: t('rpt.customer') },
                    { key: 'date', label: t('rpt.docDate') },
                    { key: 'days', label: t('rpt.daysOld'), numeric: true },
                    { key: 'bucket', label: t('rpt.bucketCol') },
                    { key: 'total', label: t('pur.total'), numeric: true },
                    { key: 'balance', label: t('pur.balance'), numeric: true },
                  ]}
                  rows={res.data.documents.map((d) => {
                    const bucket = t(`rpt.bucket.${d.bucket}` as MessageKey);
                    return {
                      id: d.id,
                      attrs: { 'data-doc': d.number },
                      values: [d.number, d.partyName, d.date, d.days, bucket, d.total, d.balance],
                      cells: [
                        <Ltr key="n">{d.number}</Ltr>,
                        d.partyName,
                        <Ltr key="d">{d.date}</Ltr>,
                        <Ltr key="a">{String(d.days)}</Ltr>,
                        bucket,
                        <Amount key="t" value={d.total} />,
                        <span key="b" className="font-semibold">
                          <Amount value={d.balance} />
                        </span>,
                      ],
                    };
                  })}
                />
              </Card>
            </>
          )}
        </>
      )}
    </>
  );
}
