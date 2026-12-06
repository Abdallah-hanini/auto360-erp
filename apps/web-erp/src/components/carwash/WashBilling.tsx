import type { Invoice, WashBilling, WashOrderOffers } from '@erp/api-client';
import { createTranslator, formatDateTime, type Locale, type MessageKey } from '@erp/localization';
import Link from 'next/link';
import { randomUUID } from 'node:crypto';
import 'server-only';
import {
  applyWashOfferAction,
  washMoneyAction,
  type WashMoneyOp,
} from '@/app/[locale]/c/[companyId]/wash-actions';
import type { FormState } from '@/lib/form-state';
import { fill } from '@/lib/notifications';
import { Badge, buttonGhost, buttonPrimary, buttonSecondary, Card, fieldLabel, inputClass, Ltr } from '../ui';
import { InlineForm } from '../workshop/InlineForm';
import { Money } from './shared';

const percent = (v: string) => String(Number(v));

/** The money of one wash order: price, discount, invoice, payments. The server computes it all. */
export function WashBillingCard({
  data,
  locale,
  companyId,
  timeZone,
  offers,
}: {
  data: WashBilling;
  offers?: WashOrderOffers | null;
  locale: Locale;
  companyId: string;
  timeZone: string;
}) {
  const t = createTranslator(locale);
  const orderId = data.orderId;
  const act = (op: WashMoneyOp) => washMoneyAction.bind(null, locale, companyId, orderId, op);
  const live = data.documents.find((d) => d.kind === 'invoice' && !d.credited) ?? null;
  const rows: [string, string][] = [
    ['quote.subtotal', data.subtotal],
    ...(Number(data.discountAmount)
      ? [['wash.discount', `-${data.discountAmount}`] as [string, string]]
      : []),
    ...(Number(data.taxAmount) ? [['wash.tax', data.taxAmount] as [string, string]] : []),
    ['wash.total', data.total],
  ];
  return (
    <Card title={t('bill.title')} id="billing">
      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap items-center gap-2" data-wash-payment>
          {live ? (
            Number(data.balance) > 0 ? (
              <Badge tone="warning">
                {fill(t('bill.owed'), { amount: `${data.balance} ${data.currency}` })}
              </Badge>
            ) : (
              <Badge tone="success">{t('bill.paid')}</Badge>
            )
          ) : data.free ? (
            <Badge tone="success">{t('wash.free')}</Badge>
          ) : (
            <Badge>{t('bill.notInvoiced')}</Badge>
          )}
          {data.discountNeedsApproval ? <Badge tone="danger">{t('wash.discountWaiting')}</Badge> : null}
        </div>

        {live ? null : (
          <dl data-wash-price className="flex max-w-xs flex-col gap-1">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 last:font-semibold">
                <dt>{t(k as MessageKey)}</dt>
                <dd>
                  <Money value={v} currency={data.currency} />
                </dd>
              </div>
            ))}
          </dl>
        )}

        {Number(data.discountPct) ? (
          <p data-wash-discount>
            {t('wash.discount')} <Ltr>{percent(data.discountPct)}%</Ltr> — {data.discountReason} ·{' '}
            {data.discountSetByName}
            {data.discountApprovedByName ? ` · ${t('wash.approvedBy')} ${data.discountApprovedByName}` : ''}
          </p>
        ) : null}

        {data.canApproveDiscount ? (
          <InlineForm
            action={act({ kind: 'approve' })}
            locale={locale}
            submitLabel={t('wash.approveDiscount')}
            submitClassName={buttonPrimary}
            ariaLabel={t('wash.approveDiscount')}
          >
            <input type="hidden" name="version" value={data.discountVersion} />
          </InlineForm>
        ) : null}

        {offers?.offers.length ? (
          <section aria-label={t('wash.offer.title')} data-wash-offers>
            <h3 className="mb-1 font-medium">{t('wash.offer.title')}</h3>
            <ul className="flex flex-col divide-y divide-[var(--color-border)]">
              {offers.offers.map((o) => (
                <li
                  key={o.id}
                  data-offer={o.name}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span>
                    {locale === 'ar' && o.nameAr ? o.nameAr : o.name} · <Ltr>{Number(o.percent)}%</Ltr>
                    {o.threshold ? (
                      <span className="block text-xs text-[var(--color-text-muted)]">
                        {fill(t(o.kind === 'points' ? 'wash.offer.pointsHave' : 'wash.offer.visitsHave'), {
                          n: String(o.balance),
                          of: String(o.threshold),
                        })}
                      </span>
                    ) : null}
                    {o.blocked === 'service' ? (
                      <span className="block text-xs text-[var(--color-text-muted)]">
                        {t('wash.offer.notOnOrder')}
                      </span>
                    ) : null}
                  </span>
                  {o.applied ? <Badge tone="success">{t('wash.offer.applied')}</Badge> : null}
                  {o.canApply ? (
                    <InlineForm
                      action={applyWashOfferAction.bind(null, locale, companyId, orderId)}
                      locale={locale}
                      submitLabel={t('wash.offer.apply')}
                      submitClassName={buttonSecondary}
                      ariaLabel={`${t('wash.offer.apply')}: ${o.name}`}
                    >
                      <input type="hidden" name="version" value={offers.discountVersion} />
                      <input type="hidden" name="offerId" value={o.id} />
                    </InlineForm>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {data.canDiscount ? (
          <details open={data.discountNeedsApproval || undefined}>
            <summary className="cursor-pointer py-2 font-medium">{t('wash.changeDiscount')}</summary>
            <p className="mb-2 text-xs text-[var(--color-text-muted)]">
              {fill(t('wash.discountLimit'), { limit: percent(data.discountLimitPct) })}
            </p>
            <InlineForm
              key={data.discountVersion}
              action={act({ kind: 'discount' })}
              locale={locale}
              submitLabel={t('wash.saveDiscount')}
              submitClassName={buttonSecondary}
              ariaLabel={t('wash.saveDiscount')}
            >
              <input type="hidden" name="version" value={data.discountVersion} />
              <label className={fieldLabel}>
                {t('wash.discountPct')}
                <input
                  name="discountPct"
                  inputMode="decimal"
                  dir="ltr"
                  defaultValue={percent(data.discountPct)}
                  className={`${inputClass} w-28`}
                />
              </label>
              <label className={`${fieldLabel} min-w-56 flex-1`}>
                {t('wash.reason')}
                <input
                  name="reason"
                  maxLength={500}
                  defaultValue={data.discountReason ?? ''}
                  className={inputClass}
                />
              </label>
            </InlineForm>
          </details>
        ) : null}

        {data.missingAccounts.length && data.canPay ? (
          <p role="note">
            {t('bill.missingAccounts')}{' '}
            <Link
              href={`/${locale}/c/${companyId}/settings/posting`}
              className="text-[var(--color-primary)] underline"
            >
              {t('posting.title')}
            </Link>
          </p>
        ) : null}

        {data.canInvoice ? (
          <InlineForm
            action={act({ kind: 'invoice' })}
            locale={locale}
            submitLabel={fill(t('wash.createInvoice'), { amount: `${data.total} ${data.currency}` })}
            submitClassName={`${buttonPrimary} min-h-11`}
            ariaLabel={t('bill.invoiceAction')}
          >
            <input type="hidden" name="total" value={data.total} />
          </InlineForm>
        ) : !live && !data.free ? (
          <p className="text-[var(--color-text-muted)]">{t('wash.invoiceWhenReady')}</p>
        ) : null}

        {data.documents.map((d) => (
          <Document key={d.id} d={d} locale={locale} act={act} canPay={data.canPay} timeZone={timeZone} />
        ))}

        {live || data.free ? (
          <div>
            <Link
              href={`/${locale}/c/${companyId}/car-wash/orders/${orderId}/invoice`}
              className={buttonGhost}
            >
              {t('wash.printInvoice')}
            </Link>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function Document({
  d,
  locale,
  act,
  canPay,
  timeZone,
}: {
  d: Invoice;
  locale: Locale;
  act: (op: WashMoneyOp) => (s: FormState, f: FormData) => Promise<FormState>;
  canPay: boolean;
  timeZone: string;
}) {
  const t = createTranslator(locale);
  const credit = d.kind === 'credit_note';
  const owed = !credit && !d.credited && Number(d.balance) > 0;
  return (
    <section
      className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--color-border)] p-3"
      data-invoice={d.number}
      aria-label={d.number}
    >
      <div className="flex flex-wrap items-center gap-2">
        <strong>
          <Ltr>{d.number}</Ltr>
        </strong>
        <Badge tone={credit ? 'neutral' : d.credited ? 'danger' : owed ? 'warning' : 'success'}>
          {credit
            ? t('bill.creditNote')
            : d.credited
              ? t('bill.cancelled')
              : owed
                ? t('bill.unpaid')
                : t('bill.paidInvoice')}
        </Badge>
        <span>
          {t('quote.total')} <Money value={d.total} currency={d.currency} />
        </span>
        <span className="text-xs text-[var(--color-text-muted)]">
          {d.invoiceDate} · {d.journalNumber}
        </span>
      </div>
      {credit ? (
        <p className="text-xs">
          {fill(t('bill.cancels'), { number: d.creditOfNumber ?? '' })} — {d.reason}
        </p>
      ) : null}
      {d.payments.length ? (
        <ul className="flex flex-col gap-1">
          {d.payments.map((p) => (
            <li key={p.id} data-payment={p.number}>
              {p.number} · {t(`bill.method.${p.method}` as MessageKey)} ·{' '}
              <Money value={p.amount} currency={d.currency} />
              {p.reference ? ` · ${p.reference}` : ''} · {p.receivedByName} ·{' '}
              {formatDateTime(locale, p.receivedAt, timeZone)}
            </li>
          ))}
        </ul>
      ) : null}
      {canPay && d.actions.includes('pay') ? (
        <InlineForm
          key={d.balance}
          action={act({ kind: 'pay', invoiceId: d.id })}
          locale={locale}
          submitLabel={t('bill.recordPayment')}
          submitClassName={`${buttonPrimary} min-h-11`}
          ariaLabel={`${t('bill.recordPayment')} ${d.number}`}
        >
          <input type="hidden" name="idempotencyKey" value={randomUUID()} />
          <label className={fieldLabel}>
            {t('bill.method')}
            <select name="method" defaultValue="cash" className={`${inputClass} w-36`}>
              {(['cash', 'card', 'bank'] as const).map((m) => (
                <option key={m} value={m}>
                  {t(`bill.method.${m}`)}
                </option>
              ))}
            </select>
          </label>
          <label className={fieldLabel}>
            {`${t('quote.amount')} (${d.currency})`}
            <input
              name="amount"
              defaultValue={d.balance}
              inputMode="decimal"
              dir="ltr"
              className={`${inputClass} w-32`}
            />
          </label>
          <label className={fieldLabel}>
            {t('bill.reference')}
            <input name="reference" maxLength={80} dir="ltr" className={`${inputClass} w-40`} />
          </label>
        </InlineForm>
      ) : null}
      {canPay && d.actions.includes('credit') ? (
        <details>
          <summary className="cursor-pointer py-1 text-xs font-medium">{t('bill.issueCredit')}</summary>
          <InlineForm
            action={act({ kind: 'credit', invoiceId: d.id })}
            locale={locale}
            submitLabel={t('bill.issueCredit')}
            submitClassName={buttonSecondary}
            ariaLabel={`${t('bill.issueCredit')} ${d.number}`}
          >
            <label className={fieldLabel}>
              {t('bill.creditReason')}
              <input name="reason" maxLength={500} className={`${inputClass} w-72`} />
            </label>
          </InlineForm>
        </details>
      ) : null}
    </section>
  );
}
