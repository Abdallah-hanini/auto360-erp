import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale, type MessageKey } from '@erp/localization';
import { notFound } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import { WashTabs } from '@/components/carwash/WashTabs';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonPrimary,
  buttonSecondary,
  Card,
  fieldLabel,
  inputClass,
  Ltr,
  PageHeader,
} from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { fill } from '@/lib/notifications';
import { adjustWashRewardsAction, createWashOfferAction, washOfferAction } from '../../wash-actions';

const TONE = { proposed: 'warning', approved: 'success', ended: 'neutral' } as const;

/** Promotions and rewards: who made them, who approved them, and what customers have saved up. */
export default async function WashOffersPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api } = ctx.data;
  const res = await attempt(async () =>
    unwrap(await api.GET('/api/v1/companies/{companyId}/wash-offers', { params: { path: { companyId } } })),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const d = res.data;
  const name = (x: { name: string; nameAr: string | null }) =>
    locale === 'ar' && x.nameAr ? x.nameAr : x.name;
  const terms = (o: (typeof d.offers)[number]) => {
    const off = fill(t(o.service ? 'wash.offer.offService' : 'wash.offer.offOrder'), {
      pct: String(Number(o.percent)),
      service: o.service ? name(o.service) : '',
    });
    if (o.kind === 'promotion') return off;
    if (o.kind === 'visits')
      return `${fill(t('wash.offer.afterVisits'), {
        n: String(o.threshold),
        service: o.earnService ? name(o.earnService) : t('wash.offer.anyWash'),
      })} · ${off}`;
    return `${fill(t('wash.offer.forPoints'), { n: String(o.threshold), per: String(Number(o.pointsPerUnit)) })} · ${off}`;
  };
  const services = (
    <>
      {d.services.map((s) => (
        <option key={s.id} value={s.id}>
          {name(s)}
        </option>
      ))}
    </>
  );
  return (
    <>
      <WashTabs
        locale={locale}
        companyId={companyId}
        active="offers"
        manage={ctx.data.can('carwash.setup.manage')}
      />
      <PageHeader title={t('nav.washOffers')}>{t('wash.offer.help')}</PageHeader>
      <div className="flex flex-col gap-4">
        <Card title={t('wash.offer.list')} id="offers">
          {d.offers.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{t('wash.offer.none')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-[var(--color-border)] text-sm">
              {d.offers.map((o) => (
                <li
                  key={o.id}
                  data-offer={o.name}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <span>
                    <span className="font-semibold">{name(o)}</span>
                    <span className="block">{terms(o)}</span>
                    <span className="block text-xs text-[var(--color-text-muted)]">
                      <Ltr>{`${o.startsOn} – ${o.endsOn ?? '…'}`}</Ltr> · {t('wash.offer.by')}{' '}
                      {o.createdByName}
                      {o.approvedByName ? ` · ${t('wash.approvedBy')} ${o.approvedByName}` : ''}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge tone={TONE[o.status as keyof typeof TONE]}>
                      {t(`wash.offer.status.${o.status}` as MessageKey)}
                    </Badge>
                    {(['approve', 'end'] as const)
                      .filter((a) => (a === 'approve' ? o.canApprove : o.canEnd))
                      .map((a) => (
                        <InlineForm
                          key={a}
                          action={washOfferAction.bind(null, locale, companyId, o.id)}
                          locale={locale}
                          submitLabel={t(`wash.offer.${a}` as MessageKey)}
                          submitClassName={a === 'approve' ? buttonPrimary : buttonSecondary}
                          ariaLabel={`${t(`wash.offer.${a}` as MessageKey)}: ${o.name}`}
                        >
                          <input type="hidden" name="action" value={a} />
                        </InlineForm>
                      ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {d.canCreate ? (
          <Card title={t('wash.offer.new')} id="new-offer">
            <InlineForm
              key={d.offers.length}
              action={createWashOfferAction.bind(null, locale, companyId)}
              locale={locale}
              submitLabel={t('wash.offer.add')}
              ariaLabel={t('wash.offer.new')}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <label className={fieldLabel}>
                {t('wash.offer.kind')}
                <select name="kind" defaultValue="promotion" className={inputClass}>
                  <option value="promotion">{t('wash.offer.kind.promotion')}</option>
                  <option value="visits">{t('wash.offer.kind.visits')}</option>
                  <option value="points">{t('wash.offer.kind.points')}</option>
                </select>
              </label>
              <label className={fieldLabel}>
                {t('wash.offer.name')}
                <input name="name" maxLength={80} className={inputClass} />
              </label>
              <label className={fieldLabel}>
                {t('wash.offer.nameAr')}
                <input name="nameAr" dir="rtl" maxLength={80} className={inputClass} />
              </label>
              <label className={fieldLabel}>
                {t('wash.offer.percent')}
                <input name="percent" inputMode="decimal" dir="ltr" className={inputClass} />
              </label>
              <label className={fieldLabel}>
                {t('wash.offer.target')}
                <select name="serviceId" defaultValue="" className={inputClass}>
                  <option value="">{t('wash.offer.wholeOrder')}</option>
                  {services}
                </select>
              </label>
              <label className={fieldLabel}>
                {t('wash.offer.counts')}
                <select name="earnServiceId" defaultValue="" className={inputClass}>
                  <option value="">{t('wash.offer.anyWash')}</option>
                  {services}
                </select>
              </label>
              <label className={fieldLabel}>
                {t('wash.offer.threshold')}
                <input name="threshold" inputMode="numeric" dir="ltr" className={inputClass} />
              </label>
              <label className={fieldLabel}>
                {t('wash.offer.perUnit')}
                <input name="pointsPerUnit" inputMode="decimal" dir="ltr" className={inputClass} />
              </label>
              <label className={fieldLabel}>
                {t('wash.startsOn')}
                <input
                  type="date"
                  name="startsOn"
                  defaultValue={d.today}
                  min={d.today}
                  className={inputClass}
                />
              </label>
              <label className={fieldLabel}>
                {t('wash.offer.endsOn')}
                <input type="date" name="endsOn" min={d.today} className={inputClass} />
              </label>
            </InlineForm>
          </Card>
        ) : null}
        {d.balances.length ? (
          <Card title={t('wash.offer.balances')} id="balances">
            <ul className="flex flex-col divide-y divide-[var(--color-border)] text-sm">
              {d.balances.map((b) => (
                <li key={`${b.offerId}:${b.customerId}`} data-balance={b.customerName} className="py-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>
                      <span className="font-semibold">{b.customerName}</span> ·{' '}
                      {name({ name: b.offerName, nameAr: b.offerNameAr })}
                    </span>
                    <span className="font-semibold" data-units>
                      {b.units}
                    </span>
                  </div>
                  <details>
                    <summary className="cursor-pointer py-1 text-xs">{t('wash.offer.correct')}</summary>
                    <InlineForm
                      key={b.units}
                      action={adjustWashRewardsAction.bind(null, locale, companyId, b.offerId, b.customerId)}
                      locale={locale}
                      submitLabel={t('wash.offer.correct')}
                      submitClassName={buttonSecondary}
                      ariaLabel={`${t('wash.offer.correct')}: ${b.customerName}`}
                    >
                      <input type="hidden" name="idempotencyKey" value={randomUUID()} />
                      <label className={fieldLabel}>
                        {t('wash.offer.units')}
                        <input name="units" inputMode="numeric" dir="ltr" className={`${inputClass} w-28`} />
                      </label>
                      <label className={`${fieldLabel} min-w-48 flex-1`}>
                        {t('wash.reason')}
                        <input name="reason" maxLength={300} className={inputClass} />
                      </label>
                    </InlineForm>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
