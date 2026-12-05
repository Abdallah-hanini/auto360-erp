'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition, type FormEvent } from 'react';
import { jobsHref, parseJobFilters, type JobFilters } from '@/lib/job-filters';
import { FilterToggle } from '../FilterToggle';
import { buttonPrimary, fieldLabel, inputClass } from '../ui';

/**
 * Search, technician and branch. Lists apply as soon as they change; without scripts the form
 * still submits with the button. The other filters are chosen with the links around it.
 */
export function JobSearch({
  locale,
  action,
  filters,
  technicians,
  branches,
  mine,
}: {
  locale: Locale;
  action: string;
  filters: JobFilters;
  technicians: { id: string; label: string }[];
  branches: { id: string; label: string }[];
  /** The caller works on jobs, so "My jobs" is offered. */
  mine: boolean;
}) {
  const t = createTranslator(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const apply = (form: HTMLFormElement) => {
    const data = Object.fromEntries(
      [...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v : '']),
    );
    start(() => router.push(jobsHref(action, parseJobFilters(data)), { scroll: false }));
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    apply(e.currentTarget);
  };
  return (
    <form
      method="get"
      action={action}
      onSubmit={submit}
      onChange={(e) => {
        if ((e.target as HTMLElement).tagName === 'SELECT') apply(e.currentTarget);
      }}
      aria-label={t('job.search')}
      aria-busy={pending}
      className="flex flex-wrap items-end gap-3"
    >
      {filters.layout === 'list' ? <input type="hidden" name="view" value="list" /> : null}
      <input type="hidden" name="show" value={filters.show} />
      <input type="hidden" name="status" value={filters.status} />
      <input type="hidden" name="flag" value={filters.flag} />
      <input type="hidden" name="category" value={filters.category} />
      <label className={`${fieldLabel} flex-1 basis-64`}>
        {t('job.search')}
        <input key={filters.q} type="search" name="q" defaultValue={filters.q} className={inputClass} />
      </label>
      <label data-more-filter className={fieldLabel}>
        {t('job.technician')}
        <select
          key={filters.technician}
          name="technician"
          defaultValue={filters.technician}
          className={`${inputClass} w-52`}
        >
          <option value="">{t('job.anyTechnician')}</option>
          {mine ? <option value="me">{t('job.myJobs')}</option> : null}
          {technicians.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      {branches.length > 1 ? (
        <label data-more-filter className={fieldLabel}>
          {t('job.branch')}
          <select
            key={filters.branch}
            name="branch"
            defaultValue={filters.branch}
            className={`${inputClass} w-52`}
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
      <button type="submit" className={buttonPrimary}>
        <Search aria-hidden size={15} />
        {t('inv.searchButton')}
      </button>
      <FilterToggle locale={locale} active={!!(filters.technician || filters.branch || filters.category)} />
    </form>
  );
}
