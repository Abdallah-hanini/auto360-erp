import type { PublicInspectionReport } from '@erp/api-client';
import { createTranslator, formatDateTime, isLocale, type Locale } from '@erp/localization';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/PrintButton';
import { ReportView } from '@/components/workshop/inspection/ReportView';
import { webConfig } from '@/lib/config';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };

async function load(token: string): Promise<PublicInspectionReport | null | 'error'> {
  if (!TOKEN.test(token)) return null;
  try {
    const res = await fetch(`${webConfig().API_INTERNAL_URL}/api/v1/public/inspection-reports/${token}`, {
      cache: 'no-store',
    });
    if (res.status === 404) return null;
    if (!res.ok) return 'error';
    return (await res.json()) as PublicInspectionReport;
  } catch {
    return 'error';
  }
}

/**
 * The customer's copy of a completed inspection report, opened from the private link the workshop
 * sent. No sign-in and no customer details; it stops working when the link expires or is switched off.
 */
export default async function SharedReportPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale, token } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const report = await load(token);
  const other: Locale = locale === 'ar' ? 'en' : 'ar';
  return (
    <main className="min-h-dvh bg-[var(--color-background)] px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span className="text-sm font-bold tracking-tight">{t('app.brand')}</span>
          <span className="flex items-center gap-2">
            <Link
              href={`/${other}/r/${token}`}
              hrefLang={other}
              lang={other}
              className="text-sm font-semibold hover:underline"
            >
              {other === 'ar' ? 'العربية' : 'English'}
            </Link>
            {report && report !== 'error' ? <PrintButton label={t('vir.print')} /> : null}
          </span>
        </div>
        {report === null || report === 'error' ? (
          <section role="alert" className="mx-auto mt-16 max-w-md text-center">
            <h1 className="mb-2 text-xl font-semibold">
              {report === 'error' ? t('error.title') : t('vir.notFoundTitle')}
            </h1>
            <p className="text-[var(--color-text-muted)]">
              {report === 'error' ? t('error.network') : t('vir.notFoundBody')}
            </p>
          </section>
        ) : (
          <>
            <ReportView
              report={report}
              locale={locale}
              photoHref={(id, thumb) => `/${locale}/r/${token}/photos/${id}${thumb ? '?size=thumb' : ''}`}
            />
            <p className="mt-2 text-xs text-[var(--color-text-muted)] print:hidden">
              {t('vir.linkValidUntil')} {formatDateTime(locale, report.linkExpiresAt)}
            </p>
          </>
        )}
      </div>
    </main>
  );
}
