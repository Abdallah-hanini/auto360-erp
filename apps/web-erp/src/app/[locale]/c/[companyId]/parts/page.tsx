import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale, type MessageKey } from '@erp/localization';
import { PART_UNITS } from '@erp/validation';
import { Package } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  buttonPrimary,
  buttonSecondary,
  Card,
  EmptyState,
  fieldLabel,
  filterBar,
  inputClass,
  JumpAction,
  Ltr,
  PageHeader,
} from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { createPartAction } from '../inventory-actions';

/** Parts catalogue with stock in the caller's branches (T-74). */
export default async function PartsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { locale, companyId } = await params;
  const q = ((await searchParams).q ?? '').slice(0, 80);
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const res = await attempt(async () =>
    unwrap(
      await ctx.data.api.GET('/api/v1/companies/{companyId}/parts', {
        params: { path: { companyId }, query: q ? { q } : {} },
      }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const base = `/${locale}/c/${companyId}`;
  return (
    <>
      <PageHeader
        title={t('inv.parts')}
        actions={res.data.canCreate ? <JumpAction href="#add-part" label={t('inv.addPart')} /> : null}
      >
        {t('inv.partsHelp')}
      </PageHeader>
      <div className={filterBar}>
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label={t('inv.search')}>
          <label className={fieldLabel}>
            {t('inv.search')}
            <input name="q" defaultValue={q} className={`${inputClass} w-64`} />
          </label>
          <button type="submit" className={buttonPrimary}>
            {t('ledger.apply')}
          </button>
        </form>
      </div>
      {res.data.parts.length === 0 ? (
        <EmptyState
          icon={<Package aria-hidden size={18} />}
          action={
            res.data.canCreate ? (
              <a href="#add-part" className={buttonSecondary}>
                {t('inv.addPart')}
              </a>
            ) : undefined
          }
        >
          {t('inv.noParts')}
        </EmptyState>
      ) : (
        <Card title={t('inv.parts')} flush>
          <DataTable
            locale={locale}
            tableId="parts"
            caption={t('inv.parts')}
            exportName="parts"
            limit={500}
            columns={[
              { key: 'sku', label: t('inv.sku') },
              { key: 'name', label: t('bay.name') },
              { key: 'unit', label: t('inv.unit') },
              { key: 'onHand', label: t('inv.onHand'), numeric: true },
              { key: 'cost', label: t('inv.avgCost'), numeric: true },
              { key: 'value', label: t('inv.value'), numeric: true },
            ]}
            rows={res.data.parts.map((p) => {
              const name = locale === 'ar' && p.nameAr ? p.nameAr : p.name;
              const unit = t(`inv.unit.${p.unit}` as MessageKey);
              return {
                id: p.id,
                attrs: { 'data-part': p.sku },
                values: [
                  p.sku,
                  p.brand ? `${name} · ${p.brand}` : name,
                  unit,
                  p.onHand,
                  p.averageCost ?? null,
                  p.value,
                ],
                cells: [
                  <Link
                    key="s"
                    href={`${base}/parts/${p.id}`}
                    className="font-medium text-[var(--color-primary)] hover:underline"
                  >
                    <Ltr>{p.sku}</Ltr>
                  </Link>,
                  <span key="n">
                    {name}
                    {p.brand ? <span className="text-[var(--color-text-muted)]"> · {p.brand}</span> : null}
                  </span>,
                  unit,
                  <Ltr key="h">{p.onHand}</Ltr>,
                  <Ltr key="c">{p.averageCost ?? '—'}</Ltr>,
                  <Ltr key="v">{p.value}</Ltr>,
                ],
              };
            })}
          />
        </Card>
      )}
      {res.data.canCreate ? (
        <Card title={t('inv.addPart')} id="add-part">
          <InlineForm
            action={createPartAction.bind(null, locale, companyId)}
            locale={locale}
            submitLabel={t('inv.addPart')}
            ariaLabel={t('inv.addPart')}
          >
            <label className={fieldLabel}>
              {t('inv.sku')}
              <input name="sku" maxLength={40} dir="ltr" className={`${inputClass} w-40`} />
            </label>
            <label className={fieldLabel}>
              {t('bay.name')}
              <input name="name" maxLength={200} className={`${inputClass} w-56`} />
            </label>
            <label className={fieldLabel}>
              {t('settings.nameAr')}
              <input name="nameAr" maxLength={200} dir="rtl" className={`${inputClass} w-48`} />
            </label>
            <label className={fieldLabel}>
              {t('inv.brand')}
              <input name="brand" maxLength={80} className={`${inputClass} w-36`} />
            </label>
            <label className={fieldLabel}>
              {t('inv.unit')}
              <select name="unit" defaultValue="each" className={`${inputClass} w-32`}>
                {PART_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {t(`inv.unit.${u}` as MessageKey)}
                  </option>
                ))}
              </select>
            </label>
          </InlineForm>
        </Card>
      ) : null}
    </>
  );
}
