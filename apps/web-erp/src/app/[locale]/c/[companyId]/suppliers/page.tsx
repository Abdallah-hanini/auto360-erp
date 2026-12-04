import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale } from '@erp/localization';
import { Truck } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Badge, Card, EmptyState, Ltr, PageHeader, buttonSecondary, JumpAction } from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { SupplierFields } from '@/components/purchasing/SupplierFields';
import { createSupplierAction } from '../purchasing-actions';

/** Suppliers with what is owed to each (T-76). */
export default async function SuppliersPage({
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
    unwrap(await api.GET('/api/v1/companies/{companyId}/suppliers', { params: { path: { companyId } } })),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const base = `/${locale}/c/${companyId}`;
  return (
    <>
      <PageHeader
        title={t('pur.suppliers')}
        actions={res.data.canManage ? <JumpAction href="#add-supplier" label={t('pur.addSupplier')} /> : null}
      >
        {t('pur.suppliersHelp')}
      </PageHeader>
      {res.data.suppliers.length === 0 ? (
        <EmptyState
          icon={<Truck aria-hidden size={18} />}
          action={
            res.data.canManage ? (
              <a href="#add-supplier" className={buttonSecondary}>
                {t('pur.addSupplier')}
              </a>
            ) : undefined
          }
        >
          {t('pur.noSuppliers')}
        </EmptyState>
      ) : (
        <Card title={t('pur.suppliers')} flush>
          <DataTable
            locale={locale}
            tableId="suppliers"
            caption={t('pur.suppliers')}
            exportName="suppliers"
            columns={[
              { key: 'name', label: t('bay.name') },
              { key: 'terms', label: t('pur.terms') },
              { key: 'owed', label: t('pur.owed'), numeric: true },
              { key: 'overdue', label: t('pur.overdue'), numeric: true },
            ]}
            rows={res.data.suppliers.map((s) => {
              const name = locale === 'ar' && s.nameAr ? s.nameAr : s.name;
              const terms = t('pur.termsDays').replace('{n}', String(s.paymentTermsDays));
              return {
                id: s.id,
                attrs: { 'data-supplier': s.name },
                values: [name, terms, s.balance, s.overdue],
                cells: [
                  <span key="n">
                    <Link
                      href={`${base}/suppliers/${s.id}`}
                      className="font-medium text-[var(--color-primary)] hover:underline"
                    >
                      {name}
                    </Link>{' '}
                    {s.active ? null : <Badge>{t('bay.inactive')}</Badge>}
                  </span>,
                  terms,
                  <Ltr key="b">{`${s.balance} ${company.baseCurrency}`}</Ltr>,
                  <Ltr key="o">{s.overdue}</Ltr>,
                ],
              };
            })}
          />
        </Card>
      )}
      {res.data.canManage ? (
        <Card title={t('pur.addSupplier')} id="add-supplier">
          <InlineForm
            action={createSupplierAction.bind(null, locale, companyId)}
            locale={locale}
            submitLabel={t('pur.addSupplier')}
            ariaLabel={t('pur.addSupplier')}
          >
            <SupplierFields t={t} />
          </InlineForm>
        </Card>
      ) : null}
    </>
  );
}
