'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { createTranslator, type Locale } from '@erp/localization';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

/** A panel from the bottom edge, for phone menus. Focus is trapped and Escape closes it. */
export function BottomSheet({
  locale,
  title,
  open,
  onClose,
  children,
}: {
  locale: Locale;
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = createTranslator(locale);
  return (
    <Dialog.Root open={open} onOpenChange={(o) => (o ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay className="erp-fade fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]" />
        <Dialog.Content
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          aria-describedby={undefined}
          // The keyboard must not open before the person asks for it.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.target as HTMLElement).focus();
          }}
          className="erp-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-[20px] border-t border-[var(--color-border)] bg-[var(--color-surface-raised)] text-[var(--color-text)] shadow-[var(--shadow-raised)] outline-none"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border)] py-2 ps-5 pe-2">
            <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
            <Dialog.Close
              aria-label={t('nav.closeMenu')}
              className="flex size-11 items-center justify-center rounded-full text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)]"
            >
              <X aria-hidden size={18} />
            </Dialog.Close>
          </div>
          <div className="scroll-quiet overflow-y-auto overscroll-contain px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
