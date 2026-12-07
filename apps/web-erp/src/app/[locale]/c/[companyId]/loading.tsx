'use client';

import { createTranslator, resolveLocale } from '@erp/localization';
import { useParams } from 'next/navigation';
import { Skeleton } from '@/components/ui';

/**
 * Shown inside the shell while a page's data is fetched, so a click answers at once instead of
 * leaving the old page on screen.
 */
export default function CompanyLoading() {
  const params = useParams<{ locale: string }>();
  const t = createTranslator(resolveLocale(params?.locale));
  return (
    <div role="status" aria-busy="true" aria-label={t('common.loading')} className="flex flex-col gap-4">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 w-full" />
        ))}
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
