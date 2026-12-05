'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition, type FormEvent } from 'react';
import { parsePartFilters, partsHref, type PartFilters } from '@/lib/part-filters';
import { FilterToggle } from '../FilterToggle';
import { buttonPrimary, fieldLabel, inputClass } from '../ui';

/**
 * Search, brand, branch and inactive parts. Lists apply as soon as they change; without scripts the
 * form still submits with the button. Category and stock are chosen with the links beside it.
 */
export function PartSearch({
  locale,
  action,
  filters,
  brands,
  branches,
}: {
  locale: Locale;
  action: string;
  filters: PartFilters;
  brands: { brand: string; count: number }[];
  branches: { id: string; label: string }[];
}) {
  const t = createTranslator(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const apply = (form: HTMLFormElement) => {
    const data = Object.fromEntries(
      [...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v : '']),
    );
    start(() => router.push(partsHref(action, parsePartFilters(data)), { scroll: false }));
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    apply(e.currentTarget);
  };
  // A chosen brand stays listed even when the other filters leave it nothing.
  const listed =
    filters.brand && !brands.some((b) => b.brand === filters.brand)
      ? [{ brand: filters.brand, count: 0 }, ...brands]
      : brands;
  return (
    <form
      method="get"
      action={action}
      onSubmit={submit}
      onChange={(e) => {
        const el = e.target as HTMLElement;
        if (el.tagName === 'SELECT' || el.getAttribute('type') === 'checkbox') apply(e.currentTarget);
      }}
      aria-label={t('inv.search')}
      aria-busy={pending}
      className="flex flex-wrap items-end gap-3"
    >
      <input type="hidden" name="category" value={filters.category} />
      <input type="hidden" name="stock" value={filters.stock} />
      <label className={`${fieldLabel} flex-1 basis-64`}>
        {t('inv.search')}
        <input key={filters.q} type="search" name="q" defaultValue={filters.q} className={inputClass} />
      </label>
      {listed.length > 0 ? (
        <label data-more-filter className={fieldLabel}>
          {t('inv.brand')}
          <select
            key={filters.brand}
            name="brand"
            defaultValue={filters.brand}
            className={`${inputClass} w-44`}
          >
            <option value="">{t('inv.allBrands')}</option>
            {listed.map((b) => (
              <option key={b.brand} value={b.brand}>
                {`${b.brand} (${b.count})`}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {branches.length > 1 ? (
        <label data-more-filter className={fieldLabel}>
          {t('inv.stockAt')}
          <select
            key={filters.branch}
            name="branch"
            defaultValue={filters.branch}
            className={`${inputClass} w-56`}
          >
            <option value="">{t('inv.allBranches')}</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label data-more-filter className="flex min-h-10 items-center gap-2 text-[13px] font-medium">
        <input
          key={String(filters.inactive)}
          type="checkbox"
          name="inactive"
          value="1"
          defaultChecked={filters.inactive}
          className="size-4 accent-[var(--color-primary)]"
        />
        {t('inv.showInactive')}
      </label>
      <button type="submit" className={buttonPrimary}>
        <Search aria-hidden size={15} />
        {t('inv.searchButton')}
      </button>
      <FilterToggle
        locale={locale}
        active={!!(filters.brand || filters.branch || filters.inactive || filters.category)}
      />
    </form>
  );
}
