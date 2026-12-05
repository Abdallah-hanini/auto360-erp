'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { buttonSecondary } from './ui';

/**
 * On phones, shows or hides the parts of the surrounding filter bar marked data-more-filter, so
 * results start on the first screen. Wider screens always show everything.
 */
export function FilterToggle({
  locale,
  active = false,
  className,
}: {
  locale: Locale;
  /** A hidden filter is in use, so start open: nothing narrows a list out of sight. */
  active?: boolean;
  className?: string;
}) {
  const t = createTranslator(locale);
  const [open, setOpen] = useState(active);
  return (
    <button
      type="button"
      data-filters={open ? 'open' : 'closed'}
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className={cn(buttonSecondary, 'md:hidden', className)}
    >
      <SlidersHorizontal aria-hidden size={16} />
      {t(open ? 'filters.less' : 'filters.more')}
    </button>
  );
}
