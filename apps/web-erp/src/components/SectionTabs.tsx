'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

/**
 * Sub-navigation between the pages of one area (e.g. settings): link tabs, the current page
 * marked with aria-current from the URL.
 */
export function SectionTabs({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const path = usePathname() ?? '';
  if (items.length < 2) return null;
  return (
    <nav aria-label={label} className="mb-6 border-b border-[var(--color-border)] print:hidden">
      <ul className="scroll-quiet -mb-px flex gap-1 overflow-x-auto">
        {items.map((i) => {
          const current = path === i.href || path.startsWith(`${i.href}/`);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors',
                  current
                    ? 'border-[var(--color-primary)] text-[var(--color-text)]'
                    : 'border-transparent text-[var(--color-text-muted)] hover:border-[var(--color-border-strong)] hover:text-[var(--color-text)]',
                )}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
