'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { createTranslator, getDirection, type Locale } from '@erp/localization';
import { useActionState, useEffect, useState } from 'react';
import type { FormState } from '@/lib/form-state';
import { FormError, SubmitButton } from '../forms';
import { buttonDanger, buttonSecondary } from '../ui';
import { SecretOnce } from './SecretOnce';

/**
 * A single-button server action with inline error and optional one-time secret result. With
 * `confirm`, the button first asks in a dialog; use it for anything that cannot simply be undone.
 */
export function ActionButton({
  locale,
  action,
  label,
  className,
  secretTitle,
  confirm,
}: {
  locale: Locale;
  action: () => Promise<FormState>;
  label: string;
  className?: string;
  secretTitle?: string;
  confirm?: { title: string; body: string };
}) {
  const [state, formAction] = useActionState(async () => action(), {} as FormState);
  const [asking, setAsking] = useState(false);
  // The answer has arrived: close, so the error or the new password is in view.
  useEffect(() => setAsking(false), [state]);
  const t = createTranslator(locale);
  return (
    <div className="flex flex-col gap-3">
      {state.result?.temporaryPassword && secretTitle ? (
        <SecretOnce locale={locale} title={secretTitle} secret={state.result.temporaryPassword} />
      ) : null}
      <FormError message={state.error} />
      {confirm ? (
        <Dialog.Root open={asking} onOpenChange={setAsking}>
          <Dialog.Trigger type="button" className={className ?? buttonSecondary}>
            {label}
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45" />
            <Dialog.Content
              dir={getDirection(locale)}
              className="erp-pop fixed inset-x-4 top-[20vh] z-50 mx-auto max-w-md rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-5 text-[var(--color-text)] shadow-[var(--shadow-raised)]"
            >
              <Dialog.Title className="text-base font-semibold">{confirm.title}</Dialog.Title>
              <Dialog.Description className="mt-2 text-sm text-[var(--color-text-muted)]">
                {confirm.body}
              </Dialog.Description>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <Dialog.Close type="button" className={buttonSecondary}>
                  {t('common.cancel')}
                </Dialog.Close>
                <form action={formAction}>
                  <SubmitButton label={label} locale={locale} className={buttonDanger} />
                </form>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : (
        <form action={formAction}>
          <SubmitButton label={label} locale={locale} className={className} />
        </form>
      )}
    </div>
  );
}
