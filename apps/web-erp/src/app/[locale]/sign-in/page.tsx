import { createTranslator, isLocale } from '@erp/localization';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { LanguageSwitch } from '@/components/shell/HeaderLinks';
import { buttonPrimary } from '@/components/ui';
import { signInConfig } from '@/lib/config';
import { demoConfig, listDemoUsers } from '@/lib/demo';
import { safeReturnTo } from '@/lib/session-crypto';
import { signInStep } from './actions';
import { demoLogin } from './demo-actions';
import { DemoAccess } from './DemoAccess';
import { DemoSwitch } from './DemoSwitch';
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

/**
 * Built-in sign-in (cloud). With Keycloak (AUTH_MODE=oidc) the identity server shows its own page,
 * so this one is used only in demo mode: the demo accounts beside a button on to Keycloak.
 */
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
  const demo = demoConfig();
  if (!c || (c.mode !== 'builtin' && !demo))
    redirect(`/session/login?returnTo=${encodeURIComponent(returnTo)}`);
  const accounts = demo ? await listDemoUsers(demo) : null;
  // 404: the web server has demo mode on but the API does not. Show the ordinary sign-in only.
  const showDemo = !!accounts && (accounts.ok || accounts.status !== 404);
  const t = createTranslator(locale);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--color-bg)] px-4 py-10">
      <div className={`w-full ${showDemo ? 'max-w-sm lg:max-w-4xl' : 'max-w-sm'}`}>
        <div className="mb-6 flex items-center justify-between">
          <span className="text-lg font-bold tracking-tight">{t('app.brand')}</span>
          <Suspense>
            <LanguageSwitch locale={locale} />
          </Suspense>
        </div>
        <div
          className={showDemo ? 'grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]' : ''}
        >
          <div className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[0_1px_2px_rgb(16_24_40/0.06)]">
            {c.mode === 'builtin' ? (
              <SignInForm locale={locale} action={signInStep.bind(null, locale, returnTo)} />
            ) : (
              <div className="flex flex-col gap-4">
                <h1 className="text-xl font-semibold">{t('signin.title')}</h1>
                <p className="text-sm text-[var(--color-text-muted)]">{t('auth.prompt')}</p>
                <a
                  href={`/session/login?direct=1&returnTo=${encodeURIComponent(returnTo)}`}
                  className={buttonPrimary}
                >
                  {t('auth.signIn')}
                </a>
              </div>
            )}
            {accounts?.ok && accounts.data.length ? (
              <DemoSwitch
                locale={locale}
                users={accounts.data}
                action={demoLogin.bind(null, locale, returnTo)}
              />
            ) : null}
          </div>
          {showDemo ? (
            <DemoAccess
              locale={locale}
              users={accounts.ok ? accounts.data : []}
              failed={!accounts.ok}
              action={demoLogin.bind(null, locale, returnTo)}
            />
          ) : null}
        </div>
      </div>
    </main>
  );
}
