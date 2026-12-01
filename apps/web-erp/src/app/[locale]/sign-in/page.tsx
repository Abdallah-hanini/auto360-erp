import { createTranslator, isLocale } from '@erp/localization';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { LanguageSwitch } from '@/components/shell/HeaderLinks';
import { signInConfig } from '@/lib/config';
import { safeReturnTo } from '@/lib/session-crypto';
import { signInStep } from './actions';
import { SignInForm } from './SignInForm';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? createTranslator(locale)('auth.signIn') : 'Sign in' };
}

/** Built-in sign-in (cloud). With Keycloak (AUTH_MODE=oidc) the identity server shows its own page. */
export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const returnTo = safeReturnTo((await searchParams).returnTo, `/${locale}`);
  const c = signInConfig();
  if (!c || c.mode !== 'builtin') redirect(`/session/login?returnTo=${encodeURIComponent(returnTo)}`);
  const t = createTranslator(locale);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--color-bg)] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-between">
          <span className="text-lg font-bold tracking-tight">{t('app.brand')}</span>
          <Suspense>
            <LanguageSwitch locale={locale} />
          </Suspense>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[0_1px_2px_rgb(16_24_40/0.06)]">
          <SignInForm locale={locale} action={signInStep.bind(null, locale, returnTo)} />
        </div>
      </div>
    </main>
  );
}
