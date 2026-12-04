import { createTranslator, isLocale } from '@erp/localization';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { say } from '@/campaign/copy';
import { isTarget, TARGETS } from '@/campaign/targets';
import { ProblemNotice } from '@/components/ProblemNotice';
import { buttonSecondary, Card, Notice, PageHeader } from '@/components/ui';
import { companyName, loadUser } from '@/lib/context';

export const dynamic = 'force-dynamic';

/**
 * A film link: signs the person in if needed, then opens the real screen in their company. With
 * several companies they choose; with none that may see the screen, they are told so.
 */
export default async function OpenFromFilm({
  params,
}: {
  params: Promise<{ locale: string; target: string }>;
}) {
  const { locale, target } = await params;
  if (!isLocale(locale) || !isTarget(target)) notFound();
  const user = await loadUser();
  if (!user.ok) return <ProblemNotice result={user} locale={locale} />;
  const { path, permission, label } = TARGETS[target];
  const companies = user.data.me.companies.filter((c) => !permission || c.permissions.includes(permission));
  const href = (id: string) => `/${locale}/c/${id}${path}`;
  if (companies.length === 1) redirect(href(companies[0]!.companyId));
  const t = createTranslator(locale);
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-4 py-10">
      <PageHeader title={say(locale, label)} />
      {companies.length ? (
        <Card title={t('nav.companies')}>
          <ul className="flex flex-col gap-2">
            {companies.map((c) => (
              <li key={c.companyId}>
                <Link className={`${buttonSecondary} w-full`} href={href(c.companyId)}>
                  {companyName(c, locale)}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Notice>{t('error.forbidden')}</Notice>
      )}
      <Link
        className="text-sm font-medium text-[var(--color-primary)] hover:underline"
        href={`/${locale}/experience`}
      >
        {say(locale, 'ui.film')}
      </Link>
    </main>
  );
}
