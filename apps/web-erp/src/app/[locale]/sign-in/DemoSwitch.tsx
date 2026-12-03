'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { useActionState, useId, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { FormError } from '@/components/forms';
import { buttonSecondary, inputClass } from '@/components/ui';
import type { DemoUser } from '@/lib/demo';
import type { DemoState } from './demo-actions';

function Submit({ locale, disabled }: { locale: Locale; disabled: boolean }) {
  const t = createTranslator(locale);
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={disabled || pending} aria-busy={pending} className={buttonSecondary}>
      {pending ? t('demo.signingIn') : t('demo.login')}
    </button>
  );
}

/** Compact user switcher inside the sign-in box: the same demo accounts and action as the cards. */
export function DemoSwitch({
  locale,
  users,
  action,
}: {
  locale: Locale;
  users: DemoUser[];
  action: (state: DemoState, form: FormData) => Promise<DemoState>;
}) {
  const t = createTranslator(locale);
  const [state, formAction] = useActionState(action, {} as DemoState);
  const [selected, setSelected] = useState('');
  const id = useId();
  const label = (u: DemoUser) => {
    const roles = [...new Set(u.roles.map((r) => (locale === 'ar' && r.nameAr ? r.nameAr : r.name)))];
    if (u.isPlatformAdmin) roles.unshift(t('demo.platformAdmin'));
    return `${u.displayName} — ${roles.join(' · ') || t('demo.noRole')}`;
  };

  return (
    <form
      action={formAction}
      data-demo-switch
      className="mt-6 flex flex-col gap-3 border-t border-[var(--color-border)] pt-5"
    >
      <FormError message={state.error ? t(state.error) : undefined} />
      <label htmlFor={id} className="text-sm font-semibold">
        {t('auth.switchUser')}
      </label>
      <select
        id={id}
        name="userId"
        required
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        className={inputClass}
      >
        <option value="" disabled>
          {t('demo.choose')}
        </option>
        {users.map((u) => (
          <option key={u.id} value={u.id}>
            {label(u)}
          </option>
        ))}
      </select>
      <Submit locale={locale} disabled={!selected} />
      <p className="text-xs text-[var(--color-text-muted)]">{t('demo.readOnly')}</p>
    </form>
  );
}
