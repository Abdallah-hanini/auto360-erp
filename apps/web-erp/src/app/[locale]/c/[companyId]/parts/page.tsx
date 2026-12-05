import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale, type MessageKey } from '@erp/localization';
import { PART_UNITS } from '@erp/validation';
import { Package, X } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import { FilterChip } from '@/components/FilterChip';
import { PartSearch } from '@/components/inventory/PartSearch';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonSecondary,
  Card,
  EmptyState,
  fieldLabel,
  filterBar,
  inputClass,
  JumpAction,
  Ltr,
  PageHeader,
  segmentGroup,
  segmentItem,
} from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { parsePartFilters, partsHref, partsQuery, STOCK_FILTERS, type PartFilters } from '@/lib/part-filters';
import { createPartAction } from '../inventory-actions';

const STOCK_LABEL = { in: 'inv.stockIn', reorder: 'inv.stockReorder', none: 'inv.stockNone' } as const;

/** Parts catalogue with stock in the caller's branches, filtered on the server (T-74). */
export default async function PartsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const filters = parsePartFilters(await searchParams);
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const [res, categories] = await Promise.all([
    attempt(async () =>
      unwrap(
        await ctx.data.api.GET('/api/v1/companies/{companyId}/parts', {
          params: { path: { companyId }, query: partsQuery(filters) },
        }),
      ),
    ),
    attempt(async () =>
      unwrap(
        await ctx.data.api.GET('/api/v1/companies/{companyId}/part-categories', {
          params: { path: { companyId } },
        }),
      ),
    ),
  ]);
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  if (!categories.ok) return <ProblemNotice result={categories} locale={locale} />;
  const { parts, total, facets, branches, canCreate } = res.data;
  const all = categories.data.categories;
  const named = (name: string, nameAr?: string | null) => (locale === 'ar' && nameAr ? nameAr : name);
  const list = `/${locale}/c/${companyId}/parts`;
  const href = (change: Partial<PartFilters>) => partsHref(list, filters, change);

  const countOf = (id: string | null) => facets.categories.find((c) => c.categoryId === id)?.count ?? 0;
  const everyCategory = facets.categories.reduce((n, c) => n + c.count, 0);
  // Choices that would show nothing are left out, unless chosen.
  const chips = [
    ...all.map((c) => ({ id: c.id, label: named(c.name, c.nameAr), count: countOf(c.id) })),
    { id: 'none', label: t('inv.noCategory'), count: countOf(null) },
  ].filter((c) => c.count > 0 || c.id === filters.category);

  const branchLabel = (b: (typeof branches)[number]) => `${b.code} — ${named(b.name, b.nameAr)}`;
  const chosenBranch = branches.find((b) => b.id === filters.branch);
  const active: { key: string; label: string; change: Partial<PartFilters> }[] = [];
  if (filters.q) active.push({ key: 'q', label: `“${filters.q}”`, change: { q: '' } });
  if (filters.category)
    active.push({
      key: 'category',
      label: chips.find((c) => c.id === filters.category)?.label ?? t('inv.category'),
      change: { category: '' },
    });
  if (filters.stock)
    active.push({ key: 'stock', label: t(STOCK_LABEL[filters.stock]), change: { stock: '' } });
  if (filters.brand) active.push({ key: 'brand', label: filters.brand, change: { brand: '' } });
  if (filters.branch)
    active.push({
      key: 'branch',
      label: chosenBranch ? branchLabel(chosenBranch) : t('inv.stockAt'),
      change: { branch: '' },
    });
  if (filters.inactive)
    active.push({ key: 'inactive', label: t('inv.showInactive'), change: { inactive: false } });
  const showing = t('inv.showing').replace('{shown}', String(parts.length)).replace('{total}', String(total));

  return (
    <>
      <PageHeader
        title={t('inv.parts')}
        actions={
          <>
            <Link className={buttonSecondary} href={`${list}/categories`}>
              {t('inv.categories')}
            </Link>
            {canCreate ? <JumpAction href="#add-part" label={t('inv.addPart')} /> : null}
          </>
        }
      >
        {t('inv.partsHelp')}
      </PageHeader>

      <div data-filterbar className={`${filterBar} flex flex-col gap-4`}>
        <PartSearch
          locale={locale}
          action={list}
          filters={filters}
          brands={facets.brands}
          branches={branches.map((b) => ({ id: b.id, label: branchLabel(b) }))}
        />
        <nav aria-label={t('inv.stockFilter')}>
          <div className={segmentGroup}>
            {(['', ...STOCK_FILTERS] as const).map((s) => (
              <Link
                key={s || 'all'}
                href={href({ stock: s })}
                scroll={false}
                aria-current={filters.stock === s ? 'true' : undefined}
                data-stock-filter={s || 'all'}
                className={`${segmentItem} gap-2`}
              >
                {s ? t(STOCK_LABEL[s]) : t('inv.stockAll')}
                <span className="tabular text-xs">{facets.stock[s || 'all']}</span>
              </Link>
            ))}
          </div>
        </nav>
        {all.length > 0 ? (
          <nav data-more-filter aria-label={t('inv.category')}>
            <ul className="flex flex-wrap gap-2">
              <li>
                <FilterChip
                  href={href({ category: '' })}
                  label={t('inv.allCategories')}
                  count={everyCategory}
                  current={!filters.category}
                />
              </li>
              {chips.map((c) => (
                <li key={c.id}>
                  <FilterChip
                    href={href({ category: filters.category === c.id ? '' : c.id })}
                    label={c.label}
                    count={c.count}
                    current={filters.category === c.id}
                  />
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {active.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-3 text-[13px]">
            <span className="text-[var(--color-text-muted)]">{t('inv.activeFilters')}</span>
            {active.map((a) => (
              <Link
                key={a.key}
                href={href(a.change)}
                scroll={false}
                aria-label={`${t('inv.removeFilter')}: ${a.label}`}
                data-active-filter={a.key}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[var(--color-surface-muted)] ps-3 pe-2 font-medium hover:underline"
              >
                {a.label}
                <X aria-hidden size={14} />
              </Link>
            ))}
            <Link href={list} className="ms-1 font-medium text-[var(--color-primary)] hover:underline">
              {t('inv.clearFilters')}
            </Link>
          </div>
        ) : null}
      </div>

      {parts.length === 0 ? (
        <EmptyState
          icon={<Package aria-hidden size={18} />}
          action={
            active.length > 0 ? (
              <Link href={list} className={buttonSecondary}>
                {t('inv.clearFilters')}
              </Link>
            ) : canCreate ? (
              <a href="#add-part" className={buttonSecondary}>
                {t('inv.addPart')}
              </a>
            ) : undefined
          }
        >
          {active.length > 0 ? t('table.noMatch') : t('inv.noParts')}
        </EmptyState>
      ) : (
        <Card
          title={t('inv.parts')}
          flush
          id="parts-list"
          description={<span data-parts-shown>{showing}</span>}
        >
          <DataTable
            locale={locale}
            tableId="parts"
            caption={t('inv.parts')}
            exportName="parts"
            limit={500}
            columns={[
              { key: 'sku', label: t('inv.sku') },
              { key: 'name', label: t('bay.name') },
              { key: 'category', label: t('inv.category') },
              { key: 'onHand', label: t('inv.onHand'), numeric: true },
              { key: 'status', label: t('common.status') },
              { key: 'cost', label: t('inv.avgCost'), numeric: true },
              { key: 'value', label: t('inv.value'), numeric: true },
            ]}
            rows={parts.map((p) => {
              const name = named(p.name, p.nameAr);
              const unit = t(`inv.unit.${p.unit}` as MessageKey);
              const group = p.categoryName ? named(p.categoryName, p.categoryNameAr) : null;
              const state = !p.active
                ? { text: t('bay.inactive'), tone: 'neutral' as const }
                : Number(p.onHand) <= 0
                  ? { text: t('inv.stockNone'), tone: 'danger' as const }
                  : p.needsReorder
                    ? { text: t('inv.stockReorder'), tone: 'warning' as const }
                    : { text: t('inv.stockIn'), tone: 'success' as const };
              return {
                id: p.id,
                attrs: { 'data-part': p.sku },
                values: [
                  p.sku,
                  p.brand ? `${name} · ${p.brand}` : name,
                  group,
                  `${p.onHand} ${unit}`,
                  state.text,
                  p.averageCost ?? null,
                  p.value,
                ],
                cells: [
                  <Link
                    key="s"
                    href={`${list}/${p.id}`}
                    className="font-medium whitespace-nowrap text-[var(--color-primary)] hover:underline"
                  >
                    <Ltr>{p.sku}</Ltr>
                  </Link>,
                  <span key="n" className="block min-w-44">
                    {name}
                    {p.brand ? (
                      <span className="block text-xs text-[var(--color-text-muted)]">{p.brand}</span>
                    ) : null}
                  </span>,
                  group ? (
                    <Link key="g" href={href({ category: p.categoryId ?? '' })} className="hover:underline">
                      <Badge tone="info">{group}</Badge>
                    </Link>
                  ) : (
                    '—'
                  ),
                  <span key="h" className="whitespace-nowrap">
                    <Ltr>{p.onHand}</Ltr> {unit}
                  </span>,
                  <Badge key="st" tone={state.tone}>
                    {state.text}
                  </Badge>,
                  <Ltr key="c">{p.averageCost ?? '—'}</Ltr>,
                  <Ltr key="v">{p.value}</Ltr>,
                ],
              };
            })}
          />
        </Card>
      )}
      {canCreate ? (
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
              {t('inv.category')}
              {/* Adding while a category is chosen starts in that category. */}
              <select
                key={filters.category}
                name="categoryId"
                defaultValue={all.some((c) => c.active && c.id === filters.category) ? filters.category : ''}
                className={`${inputClass} w-44`}
              >
                <option value="">{t('inv.noCategory')}</option>
                {all
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {named(c.name, c.nameAr)}
                    </option>
                  ))}
              </select>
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
