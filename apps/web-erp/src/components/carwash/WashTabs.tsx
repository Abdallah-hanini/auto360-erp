import { createTranslator, type Locale, type MessageKey } from '@erp/localization';
import Link from 'next/link';

const TABS = [
  { key: 'stations', path: 'setup', label: 'wash.tab.stations' },
  { key: 'services', path: 'services', label: 'wash.tab.services' },
  { key: 'offers', path: 'offers', label: 'wash.tab.offers' },
  { key: 'commissions', path: 'commissions', label: 'wash.tab.commissions' },
] as const;

/** The car wash settings live under one menu entry; these tabs move between them. */
export function WashTabs({
  locale,
  companyId,
  active,
  manage,
}: {
  locale: Locale;
  companyId: string;
  active: (typeof TABS)[number]['key'];
  /** Without the setup permission only the commissions of the washer are shown. */
  manage: boolean;
}) {
  const t = createTranslator(locale);
  if (!manage) return null;
  return (
    <nav aria-label={t('nav.washSetup')} className="mb-4 flex flex-wrap gap-2">
      {TABS.map((x) => (
        <Link
          key={x.key}
          href={`/${locale}/c/${companyId}/car-wash/${x.path}`}
          aria-current={x.key === active ? 'page' : undefined}
          className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm ${
            x.key === active
              ? 'border-[var(--color-primary)] bg-[var(--color-primary)] font-semibold text-[var(--color-on-primary)]'
              : 'border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)]'
          }`}
        >
          {t(x.label as MessageKey)}
        </Link>
      ))}
    </nav>
  );
}
