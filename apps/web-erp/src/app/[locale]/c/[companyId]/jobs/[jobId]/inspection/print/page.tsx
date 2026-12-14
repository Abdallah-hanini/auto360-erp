import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale } from '@erp/localization';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/PrintButton';
import { Letterhead } from '@/components/print/Letterhead';
import { ProblemNotice } from '@/components/ProblemNotice';
import { buttonGhost } from '@/components/ui';
import { ReportView } from '@/components/workshop/inspection/ReportView';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';

const UUID = /^[0-9a-f-]{36}$/i;

/** The inspection report on A4 (print or "Save as PDF"), in the page's language, with the letterhead. */
export default async function InspectionPrintPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string; jobId: string }>;
}) {
  const { locale, companyId, jobId } = await params;
  if (!isLocale(locale) || !UUID.test(jobId)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, company } = ctx.data;
  const path = { params: { path: { companyId, jobId } } };
  const res = await attempt(async () =>
    unwrap(await api.GET('/api/v1/companies/{companyId}/jobs/{jobId}/full-inspection', path)),
  );
  if (!res.ok) {
    if (res.status === 404) notFound();
    return <ProblemNotice result={res} locale={locale} />;
  }
  const profile = await attempt(async () =>
    unwrap(await api.GET('/api/v1/companies/{companyId}/profile', { params: { path: { companyId } } })),
  );
  const job = await attempt(async () =>
    unwrap(await api.GET('/api/v1/companies/{companyId}/jobs/{jobId}', path)),
  );
  const base = `/${locale}/c/${companyId}/jobs/${jobId}/inspection`;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={base} className={buttonGhost}>
          ← {t('vir.title')}
        </Link>
        <span className="ms-auto">
          <PrintButton label={t('vir.print')} />
        </span>
      </div>
      <div className="mx-auto max-w-[210mm] print:max-w-none" data-sheet="inspection">
        <header className="mb-4 border-b-2 border-[var(--color-text)] pb-3">
          <Letterhead
            company={company}
            profile={profile.ok ? profile.data : null}
            locale={locale}
            companyId={companyId}
            branchCode={job.ok ? job.data.branchCode : ''}
          />
        </header>
        <ReportView
          report={res.data}
          locale={locale}
          timeZone={company.timezone}
          customerName={res.data.customerName}
          photoHref={(id, thumb) => `${base}/photos/${id}${thumb ? '?size=thumb' : ''}`}
        />
      </div>
    </>
  );
}
