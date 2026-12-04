import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale } from '@erp/localization';
import { Tags } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ShareBar } from '@/components/inventory/ShareBar';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonSecondary,
  Card,
  EmptyState,
  fieldLabel,
  inputClass,
  JumpAction,
  Ltr,
  PageHeader,
} from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { partCategoryAction } from '../../inventory-actions';

const tile =
  'flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-card)]';

/** Part categories with what each holds: add, rename, switch off; each links to its parts. */
export default async function PartCategoriesPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const res = await attempt(async () =>
    unwrap(
      await ctx.data.api.GET('/api/v1/companies/{companyId}/part-categories', {
        params: { path: { companyId } },
      }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const { categories, uncategorised, totalValue, currency, canManage } = res.data;
  const base = `/${locale}/c/${companyId}/parts`;
  // Those in use first, the most stock value first; switched-off ones last.
  const ordered = [...categories].sort(
    (a, b) => Number(b.active) - Number(a.active) || Number(b.stockValue) - Number(a.stockValue),
  );
  const fields = (c?: { name: string; nameAr?: string | null }) => (
    <>
      <label className={fieldLabel}>
        {t('bay.name')}
        <input name="name" defaultValue={c?.name} maxLength={100} className={`${inputClass} w-56`} />
      </label>
      <label className={fieldLabel}>
        {t('settings.nameAr')}
        <input
          name="nameAr"
          defaultValue={c?.nameAr ?? ''}
          maxLength={100}
          dir="rtl"
          className={`${inputClass} w-48`}
        />
      </label>
    </>
  );
  const figures = (f: typeof uncategorised, href: string) => (
    <>
      <dl className="grid grid-cols-3 gap-3">
        {[
          { label: t('inv.partCount'), value: String(f.partCount) },
          { label: t('inv.stockIn'), value: String(f.inStockCount) },
          { label: t('inv.value'), value: f.stockValue },
        ].map((x) => (
          <div key={x.label} className="min-w-0">
            <dt className="text-xs text-[var(--color-text-muted)]">{x.label}</dt>
            <dd className="mt-0.5 text-base font-semibold break-words">
              <Ltr>{x.value}</Ltr>
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-1.5">
        <ShareBar percent={f.sharePct} />
        <p className="text-xs text-[var(--color-text-muted)]">
          {t('inv.share')}: <Ltr>{`${f.sharePct}%`}</Ltr>
        </p>
      </div>
      <Link href={href} className="text-sm font-medium text-[var(--color-primary)] hover:underline">
        {`${t('inv.viewParts')} (${f.partCount})`}
      </Link>
    </>
  );
  return (
    <>
      <PageHeader
        title={t('inv.categories')}
        back={{ href: base, label: t('inv.parts') }}
        actions={canManage ? <JumpAction href="#add-category" label={t('inv.addCategory')} /> : undefined}
      >
        {t('inv.categoriesHelp')}
      </PageHeader>
      <p className="mb-4 text-sm" data-category-summary>
        {t('inv.categories')}: <strong>{categories.length}</strong> · {t('inv.totalValue')}:{' '}
        <strong>
          <Ltr>{`${totalValue} ${currency}`}</Ltr>
        </strong>
      </p>
      {categories.length === 0 ? (
        <EmptyState icon={<Tags aria-hidden size={18} />}>{t('inv.noCategories')}</EmptyState>
      ) : (
        <ul
          className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
          aria-label={t('inv.categories')}
        >
          {ordered.map((c) => {
            const name = locale === 'ar' && c.nameAr ? c.nameAr : c.name;
            const other = locale === 'ar' && c.nameAr ? c.name : c.nameAr;
            return (
              <li key={c.id} className={tile} data-category={c.name}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold break-words">{name}</h2>
                    {other ? (
                      <p dir="auto" className="text-[13px] text-[var(--color-text-muted)]">
                        {other}
                      </p>
                    ) : null}
                  </div>
                  {c.active ? null : <Badge>{t('bay.inactive')}</Badge>}
                </div>
                {figures(c, `${base}?category=${c.id}`)}
                {canManage ? (
                  <details className="border-t border-[var(--color-border)] pt-3">
                    <summary className="cursor-pointer text-sm text-[var(--color-text-muted)]">
                      {t('inv.editCategory')}
                    </summary>
                    <div className="mt-3">
                      <InlineForm
                        key={c.version}
                        action={partCategoryAction.bind(null, locale, companyId, c.id)}
                        locale={locale}
                        submitLabel={t('cust.save')}
                        submitClassName={buttonSecondary}
                        ariaLabel={`${t('inv.editCategory')} ${c.name}`}
                      >
                        <input type="hidden" name="version" value={c.version} />
                        {fields(c)}
                        <label className={fieldLabel}>
                          {t('common.status')}
                          <select
                            name="active"
                            defaultValue={String(c.active)}
                            className={`${inputClass} w-36`}
                          >
                            <option value="true">{t('bay.active')}</option>
                            <option value="false">{t('bay.inactive')}</option>
                          </select>
                        </label>
                      </InlineForm>
                    </div>
                  </details>
                ) : null}
              </li>
            );
          })}
          {uncategorised.partCount > 0 ? (
            <li className={`${tile} border-dashed`}>
              <h2 className="text-[15px] font-semibold">{t('inv.noCategory')}</h2>
              {figures(uncategorised, `${base}?category=none`)}
            </li>
          ) : null}
        </ul>
      )}
      {canManage ? (
        <Card title={t('inv.addCategory')} id="add-category">
          <InlineForm
            action={partCategoryAction.bind(null, locale, companyId, null)}
            locale={locale}
            submitLabel={t('inv.addCategory')}
            ariaLabel={t('inv.addCategory')}
          >
            {fields()}
          </InlineForm>
        </Card>
      ) : null}
    </>
  );
}
