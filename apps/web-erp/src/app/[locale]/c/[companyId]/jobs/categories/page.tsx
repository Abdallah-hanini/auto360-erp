import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale } from '@erp/localization';
import { Tags } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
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
import { jobCategoryAction } from '../../workshop-actions';

const tile =
  'flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-card)]';

/** The kinds of work job cards are grouped by: add, rename, switch off; each links to its jobs. */
export default async function JobCategoriesPage({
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
      await ctx.data.api.GET('/api/v1/companies/{companyId}/job-categories', {
        params: { path: { companyId } },
      }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const { categories, uncategorised, canManage } = res.data;
  const base = `/${locale}/c/${companyId}/jobs`;
  // Those in use first, the most open work first; switched-off ones last.
  const ordered = [...categories].sort(
    (a, b) => Number(b.active) - Number(a.active) || b.openCount - a.openCount || b.totalCount - a.totalCount,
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
  const figures = (f: typeof uncategorised, id: string) => (
    <>
      <dl className="grid grid-cols-2 gap-3">
        {[
          { label: t('job.show.open'), value: f.openCount },
          { label: t('job.show.all'), value: f.totalCount },
        ].map((x) => (
          <div key={x.label}>
            <dt className="text-xs text-[var(--color-text-muted)]">{x.label}</dt>
            <dd className="mt-0.5 text-lg font-semibold">
              <Ltr>{x.value}</Ltr>
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
        <Link href={`${base}?category=${id}`} className="text-[var(--color-primary)] hover:underline">
          {`${t('job.viewOpen')} (${f.openCount})`}
        </Link>
        <Link
          href={`${base}?view=list&category=${id}`}
          className="text-[var(--color-primary)] hover:underline"
        >
          {`${t('job.viewAll')} (${f.totalCount})`}
        </Link>
      </div>
    </>
  );
  return (
    <>
      <PageHeader
        title={t('job.categories')}
        back={{ href: base, label: t('job.title') }}
        actions={canManage ? <JumpAction href="#add-category" label={t('inv.addCategory')} /> : undefined}
      >
        {t('job.categoriesHelp')}
      </PageHeader>
      {categories.length === 0 ? (
        <EmptyState icon={<Tags aria-hidden size={18} />}>{t('inv.noCategories')}</EmptyState>
      ) : (
        <ul
          className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
          aria-label={t('job.categories')}
        >
          {ordered.map((c) => {
            const name = locale === 'ar' && c.nameAr ? c.nameAr : c.name;
            const other = locale === 'ar' && c.nameAr ? c.name : c.nameAr;
            return (
              <li key={c.id} className={tile} data-job-category={c.name}>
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
                {figures(c, c.id)}
                {canManage ? (
                  <details className="border-t border-[var(--color-border)] pt-3">
                    <summary className="cursor-pointer text-sm text-[var(--color-text-muted)]">
                      {t('inv.editCategory')}
                    </summary>
                    <div className="mt-3">
                      <InlineForm
                        key={c.version}
                        action={jobCategoryAction.bind(null, locale, companyId, c.id)}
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
          {uncategorised.totalCount > 0 ? (
            <li className={`${tile} border-dashed`}>
              <h2 className="text-[15px] font-semibold">{t('inv.noCategory')}</h2>
              {figures(uncategorised, 'none')}
            </li>
          ) : null}
        </ul>
      )}
      {canManage ? (
        <Card title={t('inv.addCategory')} id="add-category">
          <InlineForm
            action={jobCategoryAction.bind(null, locale, companyId, null)}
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
