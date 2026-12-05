'use client';

import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { createTranslator, type Locale } from '@erp/localization';
import { Plus } from 'lucide-react';
import Link from 'next/link';

/** Header "new" menu: the same permitted shortcuts as the dashboard, from any company page. Hidden on phones, where the header is full. */
export function QuickCreate({ locale, items }: { locale: Locale; items: { href: string; label: string }[] }) {
  const t = createTranslator(locale);
  if (!items.length) return null;
  return (
    <Dropdown.Root dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <Dropdown.Trigger
        aria-label={t('shell.new')}
        title={t('shell.new')}
        className="hidden size-10 shrink-0 sm:flex items-center justify-center rounded-[var(--radius-control)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)]"
      >
        <Plus aria-hidden size={18} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          sideOffset={6}
          className="erp-pop z-50 min-w-52 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-1.5 text-[var(--color-text)] shadow-[var(--shadow-raised)]"
        >
          {items.map((i) => (
            <Dropdown.Item key={i.href} asChild>
              <Link
                href={i.href}
                className="flex min-h-10 cursor-pointer items-center rounded-md px-2 text-sm outline-none data-[highlighted]:bg-[var(--color-surface-muted)]"
              >
                {i.label}
              </Link>
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
