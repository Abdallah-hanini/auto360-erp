import { isLocale } from '@erp/localization';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { say, type CopyKey } from '@/campaign/copy';
import { cues, INTRO, JOURNEYS, journeyScenes } from '@/campaign/film';
import { InteractiveFilm } from '@/campaign/InteractiveFilm';
import { RenderStage } from '@/campaign/RenderStage';
import { Brand } from '@/campaign/Stage';
import { openHref } from '@/campaign/targets';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: say(locale, 'title'), description: say(locale, 'intro') };
}

/**
 * The Auto360 interactive product film. Public: it holds only captured demo-company pictures and
 * asks the API for nothing; every product link goes through sign-in.
 */
export default async function ExperiencePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ render?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if ((await searchParams).render === 'full') return <RenderStage locale={locale} />;
  const t = (k: CopyKey) => say(locale, k);
  const other = locale === 'ar' ? 'en' : 'ar';
  const link = 'text-[#d4bc90] underline underline-offset-4';
  return (
    <div className="min-h-dvh bg-[#0d0e0c] text-[#f4efe4]">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-4 md:px-6">
        <header className="flex items-center justify-between gap-3">
          <Brand size={18} />
          <Link
            href={`/${other}/experience`}
            lang={other}
            className={`${link} inline-flex min-h-11 items-center`}
          >
            {t('ui.language')}
          </Link>
        </header>
        <h1 className="sr-only">{t('title')}</h1>
        <noscript>
          <p>{t('ui.noScript')}</p>
        </noscript>
        <InteractiveFilm locale={locale} />
        <details className="rounded-xl border border-[#ffffff1f] p-4">
          <summary className="min-h-8 cursor-pointer font-semibold">{t('ui.textVersion')}</summary>
          <p className="mt-2 text-sm text-[#bdb6a4]">
            {cues(INTRO)
              .map((c) => t(c.text))
              .join(' ')}
          </p>
          {JOURNEYS.map((j) => (
            <section key={j} className="mt-4">
              <h2 className="font-semibold text-[#d4bc90]">{t(`journey.${j}`)}</h2>
              <ul className="mt-1 list-disc ps-5 text-sm">
                {journeyScenes(j)
                  .filter((s) => s.target)
                  .map((s) => (
                    <li key={s.id}>
                      {t(s.say)}{' '}
                      <a className={link} href={openHref(locale, s.target!)}>
                        {t(`go.${s.target!}`)}
                      </a>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </details>
      </main>
    </div>
  );
}
