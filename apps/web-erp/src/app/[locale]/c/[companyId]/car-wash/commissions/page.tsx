import { unwrap } from '@erp/api-client';
import { createTranslator, groupDigits, isLocale } from '@erp/localization';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Money, washBranches } from '@/components/carwash/shared';
import { WashTabs } from '@/components/carwash/WashTabs';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonPrimary,
  Card,
  fieldLabel,
  filterBar,
  inputClass,
  Ltr,
  PageHeader,
} from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { fill } from '@/lib/notifications';
import { addWashCommissionRuleAction } from '../../wash-actions';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const cell = 'px-2 py-2 text-start align-top';
const num = 'px-2 py-2 text-end align-top';

/** What washers earned and why, and the rules behind it. */
export default async function WashCommissionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ branch?: string; from?: string; to?: string }>;
}) {
  const { locale, companyId } = await params;
  const sp = await searchParams;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, me } = ctx.data;
  const { list } = await washBranches(api, me, companyId, locale);
  const branchId = list.some((b) => b.id === sp.branch) ? sp.branch : undefined;
  const day = (v?: string) => (v && DAY.test(v) ? v : undefined);
  const [report, rules] = await Promise.all([
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/wash-commissions', {
          params: { path: { companyId }, query: { from: day(sp.from), to: day(sp.to), branchId } },
        }),
      ),
    ),
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/wash-commission-rules', {
          params: { path: { companyId } },
        }),
      ),
    ),
  ]);
  if (!report.ok) return <ProblemNotice result={report} locale={locale} />;
  const r = report.data;
  const rate = (kind: string, value: string) =>
    kind === 'percent' ? `${Number(value)} %` : `${groupDigits(Number(value).toFixed(2))} ${r.currency}`;
  return (
    <>
      <WashTabs
        locale={locale}
        companyId={companyId}
        active="commissions"
        manage={ctx.data.can('carwash.setup.manage')}
      />
      <PageHeader title={t('nav.washCommissions')}>{t('wash.commissionHelp')}</PageHeader>
      <div className={filterBar}>
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label={t('wash.period')}>
          <label className={fieldLabel}>
            {t('wash.from')}
            <input type="date" name="from" defaultValue={r.from} className={`${inputClass} w-44`} />
          </label>
          <label className={fieldLabel}>
            {t('wash.to')}
            <input type="date" name="to" defaultValue={r.to} className={`${inputClass} w-44`} />
          </label>
          {list.length > 1 ? (
            <label className={fieldLabel}>
              {t('job.branch')}
              <select name="branch" defaultValue={branchId ?? ''} className={`${inputClass} w-52`}>
                <option value="">{t('wash.allBranches')}</option>
                {list.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <button type="submit" className={buttonPrimary}>
            {t('ledger.apply')}
          </button>
        </form>
      </div>
      <div className="flex flex-col gap-4">
        <Card title={t('wash.performance')} id="staff">
          {r.staff.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{t('wash.noWashes')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-[var(--color-border)] text-sm">
              {r.staff.map((s) => (
                <li key={s.userId} data-earner={s.name} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>
                    <span className="font-semibold">{s.name}</span>
                    <span className="block text-xs text-[var(--color-text-muted)]">
                      {fill(t('wash.washCount'), { n: String(s.washes), back: String(s.sentBack) })}
                      {s.averageMinutes === null
                        ? ''
                        : ` · ${fill(t('wash.averageMinutes'), { n: String(s.averageMinutes) })}`}
                    </span>
                  </span>
                  <span className="font-semibold">
                    <Money value={s.amount} currency={r.currency} />
                  </span>
                </li>
              ))}
              <li className="flex justify-between gap-2 py-2 font-semibold" data-commission-total>
                <span>{t('wash.total')}</span>
                <Money value={r.total} currency={r.currency} />
              </li>
            </ul>
          )}
        </Card>
        <Card title={t('wash.earnings')} id="entries">
          {r.entries.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{t('wash.noEarnings')}</p>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('wash.earnings')}>
              <table className="w-full min-w-[40rem] text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-border)]">
                    <th className={cell}>{t('wash.date')}</th>
                    <th className={cell}>{t('wash.order')}</th>
                    <th className={cell}>{t('wash.serviceName')}</th>
                    <th className={cell}>{t('wash.staff')}</th>
                    <th className={cell}>{t('wash.rule')}</th>
                    <th className={num}>{t('wash.amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {r.entries.map((e, i) => (
                    <tr
                      key={i}
                      data-earning={e.orderNumber}
                      className="border-b border-[var(--color-border)]"
                    >
                      <td className={cell}>
                        <Ltr>{e.date}</Ltr>
                      </td>
                      <td className={cell}>
                        <Link
                          href={`/${locale}/c/${companyId}/car-wash/orders/${e.orderId}`}
                          className="underline"
                        >
                          <Ltr>{e.orderNumber}</Ltr>
                        </Link>
                      </td>
                      <td className={cell}>{locale === 'ar' ? e.serviceNameAr : e.serviceName}</td>
                      <td className={cell}>{e.staffName}</td>
                      <td className={cell}>
                        <Ltr>{rate(e.ruleKind, e.ruleValue)}</Ltr>
                        <span className="block text-xs text-[var(--color-text-muted)]">
                          {fill(t('wash.ruleWorking'), {
                            base: groupDigits(e.base),
                            total: groupDigits(e.total),
                            n: String(e.sharers),
                          })}
                        </span>
                      </td>
                      <td className={num}>
                        <Money value={e.amount} currency={r.currency} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {r.entryCount > r.entries.length ? (
            <p className="mt-2 text-sm">
              {fill(t('wash.listedOf'), { n: String(r.entries.length), all: String(r.entryCount) })}
            </p>
          ) : null}
        </Card>
        {rules.ok ? (
          <Card title={t('wash.rules')} id="rules">
            {rules.data.rules.length === 0 ? (
              <p className="mb-3 text-sm text-[var(--color-text-muted)]">{t('wash.noRules')}</p>
            ) : (
              <ul className="mb-4 flex flex-col divide-y divide-[var(--color-border)] text-sm">
                {rules.data.rules.map((x) => (
                  <li key={x.id} data-rule className="flex flex-wrap justify-between gap-2 py-2">
                    <span>
                      {x.serviceName === null
                        ? t('wash.everyService')
                        : locale === 'ar'
                          ? x.serviceNameAr
                          : x.serviceName}
                      <span className="block text-xs text-[var(--color-text-muted)]">
                        {t('wash.startsOn')} <Ltr>{x.effectiveFrom}</Ltr> · {x.createdByName}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Ltr>{rate(x.kind, x.value)}</Ltr>
                      {x.inForce ? <Badge tone="success">{t('wash.inForce')}</Badge> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {rules.data.canManage ? (
              <InlineForm
                key={rules.data.rules.length}
                action={addWashCommissionRuleAction.bind(null, locale, companyId)}
                locale={locale}
                submitLabel={t('wash.addRule')}
                ariaLabel={t('wash.addRule')}
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                <label className={fieldLabel}>
                  {t('wash.serviceName')}
                  <select name="serviceId" defaultValue="" className={inputClass}>
                    <option value="">{t('wash.everyService')}</option>
                    {rules.data.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {locale === 'ar' && s.nameAr ? s.nameAr : s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={fieldLabel}>
                  {t('wash.ruleKind')}
                  <select name="kind" defaultValue="percent" className={inputClass}>
                    <option value="percent">{t('wash.rulePercent')}</option>
                    <option value="fixed">{t('wash.ruleFixed')}</option>
                  </select>
                </label>
                <label className={fieldLabel}>
                  {t('wash.ruleValue')}
                  <input name="value" inputMode="decimal" dir="ltr" className={inputClass} />
                </label>
                <label className={fieldLabel}>
                  {t('wash.startsOn')}
                  <input
                    type="date"
                    name="effectiveFrom"
                    defaultValue={rules.data.today}
                    min={rules.data.today}
                    className={inputClass}
                  />
                </label>
              </InlineForm>
            ) : null}
          </Card>
        ) : null}
      </div>
    </>
  );
}
