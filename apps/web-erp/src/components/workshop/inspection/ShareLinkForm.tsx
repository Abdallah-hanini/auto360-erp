'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { Check, Copy, Link2 } from 'lucide-react';
import { useActionState, useState } from 'react';
import type { FormState } from '@/lib/form-state';
import { FormError, SubmitButton } from '../../forms';
import { fieldLabel, inputClass } from '../../ui';

/** Creates a share link and shows it once, with a copy button (the server keeps only its hash). */
export function ShareLinkForm({
  locale,
  action,
}: {
  locale: Locale;
  action: (s: FormState, f: FormData) => Promise<FormState>;
}) {
  const t = createTranslator(locale);
  const [state, formAction] = useActionState(action, {} as FormState);
  const [copied, setCopied] = useState(false);
  const link = state.result?.link;
  return (
    <div className="flex flex-col gap-3">
      {link ? (
        <div
          role="status"
          className="rounded-[var(--radius-card)] border border-[var(--color-success-brand)] bg-[var(--color-success-bg)] p-4"
        >
          <p className="flex items-center gap-2 text-sm font-semibold text-[var(--color-success)]">
            <Link2 aria-hidden size={16} />
            {t('vir.linkCreated')}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code
              dir="ltr"
              data-testid="share-link"
              className="max-w-full rounded-md bg-[var(--color-surface)] px-3 py-1.5 font-mono text-xs break-all select-all"
            >
              {link}
            </code>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true))}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm font-semibold"
            >
              {copied ? <Check aria-hidden size={14} /> : <Copy aria-hidden size={14} />}
              {copied ? t('users.copied') : t('users.copy')}
            </button>
          </div>
        </div>
      ) : null}
      <form action={formAction} className="flex flex-wrap items-end gap-3" aria-label={t('vir.share')}>
        <FormError message={state.error ?? state.fieldErrors?.expiresInDays} />
        <label className={fieldLabel}>
          {t('vir.shareDays')}
          <input
            name="expiresInDays"
            type="number"
            min={1}
            max={180}
            defaultValue={state.values?.expiresInDays ?? 30}
            dir="ltr"
            className={`${inputClass} w-28`}
          />
        </label>
        <SubmitButton label={t('vir.createLink')} locale={locale} />
      </form>
    </div>
  );
}
