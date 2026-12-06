import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale } from '@erp/localization';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { washSheetCompany } from '@/components/carwash/sheet';
import { PrintButton } from '@/components/PrintButton';
import { WashSheet, type WashSheetValues } from '@/components/print/WashSheet';
import { ProblemNotice } from '@/components/ProblemNotice';
import { buttonGhost, Ltr } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * The car wash sheet to print (docs/CAR_WASH.md): blank, or with the customer and car of a
 * registered vehicle filled in. It records nothing; an invoice is printed from its wash order.
 */
export default async function WashSheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ vehicle?: string }>;
}) {
  const { locale, companyId } = await params;
  const { vehicle } = await searchParams;
  if (!isLocale(locale) || (vehicle !== undefined && !UUID.test(vehicle))) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, company } = ctx.data;

  const sheetCompany = await washSheetCompany(api, company, locale);

  let values: WashSheetValues = {};
  let back: { href: string; label: string } | null = null;
  if (vehicle) {
    const v = await attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/vehicles/{vehicleId}', {
          params: { path: { companyId, vehicleId: vehicle } },
        }),
      ),
    );
    if (!v.ok) {
      if (v.status === 404) notFound();
      return <ProblemNotice result={v} locale={locale} />;
    }
    const c = await attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/customers/{customerId}', {
          params: { path: { companyId, customerId: v.data.customerId } },
        }),
      ),
    );
    if (!c.ok) return <ProblemNotice result={c} locale={locale} />;
    // The date and time the sheet is opened, on the company's clock.
    const now = new Date();
    const clock = (o: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat('en-GB', { ...o, timeZone: company.timezone }).format(now);
    values = {
      date: clock({ day: '2-digit', month: '2-digit', year: 'numeric' }),
      time: clock({ hour: '2-digit', minute: '2-digit' }),
      name: c.data.name,
      mobile: c.data.phone,
      model: `${v.data.make} ${v.data.model}${v.data.year ? ` ${v.data.year}` : ''}`,
      plate: v.data.plate,
    };
    back = { href: `/${locale}/c/${companyId}/vehicles/${v.data.id}`, label: v.data.plate };
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        {back ? (
          <Link href={back.href} className={buttonGhost}>
            ← <Ltr>{back.label}</Ltr>
          </Link>
        ) : null}
        <h1 className="text-lg font-semibold">{t('wash.print')}</h1>
        <span className="ms-auto">
          <PrintButton label={t('print.print')} />
        </span>
      </div>
      <p role="note" className="mb-4 text-sm text-[var(--color-text-muted)] print:hidden">
        {vehicle ? t('wash.filledNote') : t('wash.blankNote')}
      </p>
      <WashSheet company={sheetCompany} values={values} />
    </>
  );
}
