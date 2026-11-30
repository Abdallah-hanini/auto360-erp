import { createTranslator, isLocale } from '@erp/localization';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { SectionTabs } from '@/components/SectionTabs';
import { loadCompany } from '@/lib/context';

/** Settings pages share one sub-navigation, filtered like the sidebar (the API checks again). */
export default async function SettingsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; companyId: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return children;
  const { can } = ctx.data;
  const base = `/${locale}/c/${companyId}/settings`;
  const items = [
    ...(can('org.company.read')
      ? [
          { href: `${base}/company`, label: t('nav.companyProfile') },
          { href: `${base}/tax`, label: t('nav.tax') },
          { href: `${base}/posting`, label: t('nav.posting') },
        ]
      : []),
    ...(can('workshop.job.read') ? [{ href: `${base}/pricing`, label: t('nav.pricing') }] : []),
  ];
  return (
    <>
      <SectionTabs label={t('nav.settingsSection')} items={items} />
      {children}
    </>
  );
}
