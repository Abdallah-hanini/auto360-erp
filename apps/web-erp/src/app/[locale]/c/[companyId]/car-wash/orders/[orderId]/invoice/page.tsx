import { unwrap } from '@erp/api-client';
import { createTranslator, groupDigits, isLocale } from '@erp/localization';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { washSheetCompany } from '@/components/carwash/sheet';
import { PrintButton } from '@/components/PrintButton';
import { WashSheet, washSheetCell } from '@/components/print/WashSheet';
import { ProblemNotice } from '@/components/ProblemNotice';
import { buttonGhost, Ltr } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';

const UUID = /^[0-9a-f-]{36}$/i;

/** A wash invoice (or a wash given free) printed in the layout of the shop's paper invoice. */
export default async function WashInvoicePage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string; orderId: string }>;
}) {
  const { locale, companyId, orderId } = await params;
  if (!isLocale(locale) || !UUID.test(orderId)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, company } = ctx.data;
  const path = { params: { path: { companyId, orderId } } };
  const [order, money, sheetCompany] = await Promise.all([
    attempt(async () => unwrap(await api.GET('/api/v1/companies/{companyId}/wash-orders/{orderId}', path))),
    attempt(async () =>
      unwrap(await api.GET('/api/v1/companies/{companyId}/wash-orders/{orderId}/billing', path)),
    ),
    washSheetCompany(api, company, locale),
  ]);
  if (!order.ok) {
    if (order.status === 404) notFound();
    return <ProblemNotice result={order} locale={locale} />;
  }
  if (!money.ok) return <ProblemNotice result={money} locale={locale} />;
  const o = order.data;
  const invoice = money.data.documents.find((d) => d.kind === 'invoice' && !d.credited) ?? null;
  // Amounts are printed only for an invoice that exists, or a wash given free.
  if (!invoice && !money.data.free) notFound();
  const created = new Date(o.createdAt);
  const clock = (f: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { ...f, timeZone: company.timezone }).format(created);
  // The order's priced lines are the invoice's lines, in the same order.
  const priced = o.lines.filter((l) => Number(l.price) > 0);
  const amounts: Record<string, string[]> = {};
  const other: { name: string; amount: string }[] = [];
  for (const l of priced) {
    const cell = washSheetCell(o.vehicleClass, l.sheetRow);
    if (cell) (amounts[cell] ??= []).push(groupDigits(l.price));
    else other.push({ name: l.name, amount: groupDigits(l.price) });
  }
  const totals = invoice ?? money.data;
  const paid = invoice
    ? invoice.payments.reduce((n, p) => n + Math.round(Number(p.amount) * 100), 0) / 100
    : 0;
  const [y, m, d] = (invoice?.invoiceDate ?? '').split('-');
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/${locale}/c/${companyId}/car-wash/orders/${orderId}`} className={buttonGhost}>
          ← <Ltr>{o.number}</Ltr>
        </Link>
        <h1 className="text-lg font-semibold">{t('wash.printInvoice')}</h1>
        <span className="ms-auto">
          <PrintButton label={t('print.print')} />
        </span>
      </div>
      <WashSheet
        company={sheetCompany}
        values={{
          date: invoice ? `${d}/${m}/${y}` : clock({ day: '2-digit', month: '2-digit', year: 'numeric' }),
          time: clock({ hour: '2-digit', minute: '2-digit' }),
          name: o.customerName,
          mobile: o.customerPhone,
          model: o.vehicleName,
          plate: o.plate,
        }}
        priced={{
          number: invoice?.number ?? o.number,
          amounts,
          other,
          totals: [
            ...(Number(totals.discountAmount)
              ? [
                  { key: 'quote.subtotal', value: groupDigits(totals.subtotal) },
                  { key: 'wash.discount', value: `-${groupDigits(totals.discountAmount)}` },
                ]
              : []),
            ...(Number(totals.taxAmount) ? [{ key: 'wash.tax', value: groupDigits(totals.taxAmount) }] : []),
            { key: 'wash.total', value: `${groupDigits(totals.total)} ${o.currency}` },
            ...(invoice
              ? [
                  { key: 'wash.paidAmount', value: groupDigits(paid.toFixed(2)) },
                  { key: 'bill.balance', value: groupDigits(invoice.balance) },
                ]
              : []),
          ],
        }}
      />
    </>
  );
}
