'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { useActionState } from 'react';
import { FormError, SubmitButton } from '@/components/forms';
import { buttonGhost, inputClass, fieldLabel } from '@/components/ui';
import type { SignInState } from './actions';

const title = {
  password: 'signin.title',
  change_password: 'signin.newPasswordTitle',
  enrol_totp: 'signin.enrolTitle',
  totp: 'signin.codeTitle',
} as const;

export function SignInForm({
  locale,
  action,
}: {
  locale: Locale;
  action: (state: SignInState, form: FormData) => Promise<SignInState>;
}) {
  const t = createTranslator(locale);
  const [state, formAction] = useActionState(action, { step: 'password' } as SignInState);
  const codeField = (
    <label className={fieldLabel}>
      {t('signin.code')}
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        autoFocus
        dir="ltr"
        className={`${inputClass} text-center text-lg tracking-[0.4em] tabular`}
      />
    </label>
  );
  return (
    <form action={formAction} className="flex flex-col gap-4" data-signin-step={state.step}>
      <h1 className="text-xl font-semibold">{t(title[state.step])}</h1>
      <FormError message={state.error ? t(state.error) : undefined} />

      {state.step === 'password' ? (
        <>
          <label className={fieldLabel}>
            {t('signin.username')}
            <input
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
              defaultValue={state.username ?? ''}
              dir="ltr"
              className={inputClass}
            />
          </label>
          <label className={fieldLabel}>
            {t('signin.password')}
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              dir="ltr"
              className={inputClass}
            />
          </label>
          <SubmitButton label={t('signin.submit')} locale={locale} />
        </>
      ) : null}

      {state.step === 'change_password' ? (
        <>
          <p className="text-sm text-[var(--color-text-muted)]">{t('signin.newPasswordHelp')}</p>
          <input type="hidden" name="username" value={state.username ?? ''} autoComplete="username" />
          <label className={fieldLabel}>
            {t('signin.newPassword')}
            <input
              name="newPassword"
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              autoFocus
              dir="ltr"
              className={inputClass}
            />
          </label>
          <label className={fieldLabel}>
            {t('signin.confirmPassword')}
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              dir="ltr"
              className={inputClass}
            />
          </label>
          <SubmitButton label={t('signin.save')} locale={locale} />
        </>
      ) : null}

      {state.step === 'enrol_totp' && state.enrol ? (
        <>
          <p className="text-sm text-[var(--color-text-muted)]">{t('signin.enrolHelp')}</p>
          <div
            className="mx-auto w-[200px] rounded-[var(--radius-control)] bg-white p-1"
            role="img"
            aria-label={t('signin.enrolTitle')}
            dangerouslySetInnerHTML={{ __html: state.enrol.qrSvg }}
          />
          <p className="text-sm">
            {t('signin.manualKey')}{' '}
            <code dir="ltr" className="break-all font-mono text-[13px]" data-totp-secret>
              {state.enrol.secret}
            </code>
          </p>
          <a
            href={state.enrol.otpauthUrl}
            className="text-sm font-medium text-[var(--color-primary)] underline sm:hidden"
          >
            {t('signin.openApp')}
          </a>
          {codeField}
          <SubmitButton label={t('signin.verify')} locale={locale} />
        </>
      ) : null}

      {state.step === 'totp' ? (
        <>
          <p className="text-sm text-[var(--color-text-muted)]">{t('signin.codeHelp')}</p>
          {codeField}
          <SubmitButton label={t('signin.verify')} locale={locale} />
        </>
      ) : null}

      {state.step !== 'password' ? (
        <a href="" className={`${buttonGhost} self-start`}>
          {t('signin.startOver')}
        </a>
      ) : null}
    </form>
  );
}
