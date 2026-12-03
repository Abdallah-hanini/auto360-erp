'use client';

import { createTranslator, isLocale } from '@erp/localization';
import { useParams } from 'next/navigation';

const block = 'animate-pulse rounded-[var(--radius-card)] bg-[var(--color-surface-muted)]';

/** Shown at once on navigation inside a company, while the page fetches its data. */
export default function Loading() {
  const { locale } = useParams<{ locale: string }>();
  const t = createTranslator(isLocale(locale) ? locale : 'en');
  return (
    <div role="status" data-loading>
      <span className="sr-only">{t('common.loading')}</span>
      <div aria-hidden className="flex flex-col gap-5">
        <div className={`${block} h-9 w-64`} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className={`${block} h-28`} />
          <div className={`${block} h-28`} />
          <div className={`${block} h-28`} />
        </div>
        <div className={`${block} h-80`} />
      </div>
    </div>
  );
}
