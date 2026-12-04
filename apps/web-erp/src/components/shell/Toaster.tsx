'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { CheckCircle2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FLASH_COOKIE } from '@/lib/flash';

const SECONDS = 5;

/**
 * Confirms a change the server accepted. `flash` is the one-time marker a successful server action
 * leaves in a cookie; it is cleared here so the message appears once.
 */
export function Toaster({ locale, flash }: { locale: Locale; flash?: string }) {
  const t = createTranslator(locale);
  const [shown, setShown] = useState<string | null>(null);

  useEffect(() => {
    if (!flash) return;
    document.cookie = `${FLASH_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
    setShown(flash);
    const timer = window.setTimeout(() => setShown(null), SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [flash]);

  return (
    // The live region stays in the page so screen readers hear the message when it arrives.
    <div role="status" className="pointer-events-none fixed end-4 bottom-4 z-50 print:hidden">
      {shown ? (
        <p
          data-toast
          className="pointer-events-auto flex items-center gap-3 rounded-[var(--radius-card)] border border-[var(--color-success-brand)]/40 bg-[var(--color-surface-raised)] py-2 ps-4 pe-2 text-sm font-medium shadow-[var(--shadow-raised)]"
        >
          <CheckCircle2 aria-hidden size={18} className="shrink-0 text-[var(--color-success-brand)]" />
          {t('toast.saved')}
          <button
            type="button"
            onClick={() => setShown(null)}
            aria-label={t('toast.dismiss')}
            className="flex size-9 items-center justify-center rounded-md text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)]"
          >
            <X aria-hidden size={16} />
          </button>
        </p>
      ) : null}
    </div>
  );
}
