import { unwrap } from '@erp/api-client';
import { createTranslator, formatDateTime, groupDigits, isLocale, type MessageKey } from '@erp/localization';
import { notFound } from 'next/navigation';
import { AlertsCard } from '@/components/dashboard/AlertsCard';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonSecondary,
  Card,
  EmptyState,
  fieldLabel,
  inputClass,
  Ltr,
  PageHeader,
  SplitLayout,
  Table,
  td,
  tdNum,
  th,
  thNum,
} from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { alertAction } from '../alert-actions';

const SWITCHES = [
  'stockEnabled',
  'receivablesEnabled',
  'payablesEnabled',
  'reconciliationEnabled',
  'marginEnabled',
  'targetEnabled',
] as const;

/** Alerts (R3b1): what is raised now for this person, the history, and the owner's settings. */
export default async function AlertsPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, company } = ctx.data;
  const base = `/${locale}/c/${companyId}`;
  const path = { params: { path: { companyId } } };
  const [history, settings] = await Promise.all([
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/alerts/history', {
          params: { path: { companyId }, query: { status: 'all' } },
        }),
      ),
    ),
    attempt(async () => unwrap(await api.GET('/api/v1/companies/{companyId}/alerts/settings', path))),
  ]);
  const act = (op: 'settings' | 'check') => alertAction.bind(null, locale, companyId, op);
  const label = (key: string, count: number | null | undefined) =>
    t(`plan.alertShort.${key}` as MessageKey).replace('{n}', String(count ?? 0));
  const s = settings.ok ? settings.data : null;
  return (
    <>
      <PageHeader title={t('nav.alerts')}>
        {s ? t('plan.alertsHelp').replace('{minutes}', String(s.sweepMinutes)) : null}
      </PageHeader>
      <SplitLayout
        main={
          <>
            <AlertsCard api={api} companyId={companyId} locale={locale} base={base} showAll={false} />
            <Card title={t('plan.history')} id="history" flush>
              {!history.ok ? (
                <div className="p-5">
                  <ProblemNotice result={history} locale={locale} />
                </div>
              ) : history.data.events.length === 0 ? (
                <EmptyState>{t('plan.noHistory')}</EmptyState>
              ) : (
                <Table caption={t('plan.history')}>
                  <thead>
                    <tr>
                      <th scope="col" className={th}>
                        {t('plan.alert')}
                      </th>
                      <th scope="col" className={th}>
                        {t('common.branch')}
                      </th>
                      <th scope="col" className={thNum}>
                        {t('rpt.amount')}
                      </th>
                      <th scope="col" className={th}>
                        {t('plan.opened')}
                      </th>
                      <th scope="col" className={th}>
                        {t('plan.resolved')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.data.events.map((e) => (
                      <tr key={e.id} data-alert-event={e.key} data-status={e.status}>
                        <td className={td}>
                          <a
                            href={`${base}/${e.href}`}
                            className="font-medium text-[var(--color-primary)] hover:underline"
                          >
                            {label(e.key, e.count)}
                          </a>
                        </td>
                        <td className={td}>{e.branchCode ?? t('plan.wholeCompany')}</td>
                        <td className={tdNum}>
                          {e.amount ? <Ltr>{`${groupDigits(e.amount)} ${history.data.currency}`}</Ltr> : '—'}
                        </td>
                        <td className={td}>
                          <time dateTime={e.openedAt}>
                            {formatDateTime(locale, e.openedAt, company.timezone)}
                          </time>
                        </td>
                        <td className={td}>
                          {e.resolvedAt ? (
                            <time dateTime={e.resolvedAt}>
                              {formatDateTime(locale, e.resolvedAt, company.timezone)}
                            </time>
                          ) : (
                            <Badge tone={e.severity === 'danger' ? 'danger' : 'warning'}>
                              {t('plan.stillOpen')}
                            </Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          </>
        }
        side={
          s?.canManage ? (
            <>
              <Card title={t('plan.alertSettings')} id="settings">
                <InlineForm
                  action={act('settings')}
                  locale={locale}
                  submitLabel={t('cust.save')}
                  ariaLabel={t('plan.alertSettings')}
                  className="flex flex-col gap-3"
                >
                  <input type="hidden" name="version" value={s.version} />
                  <label className={fieldLabel}>
                    {t('plan.overdueDays')}
                    <input
                      name="overdueDays"
                      type="number"
                      min={1}
                      max={365}
                      defaultValue={s.overdueDays}
                      dir="ltr"
                      className={`${inputClass} w-28`}
                    />
                  </label>
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-1 text-[13px] font-medium">{t('plan.alertsOn')}</legend>
                    {SWITCHES.map((k) => (
                      <label key={k} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name={k} defaultChecked={s[k]} className="size-4" />
                        {t(`plan.switch.${k}` as MessageKey)}
                      </label>
                    ))}
                  </fieldset>
                </InlineForm>
              </Card>
              <Card title={t('plan.checkNow')} id="check">
                <p className="mb-3 text-sm text-[var(--color-text-muted)]">{t('plan.checkNowHelp')}</p>
                <InlineForm
                  action={act('check')}
                  locale={locale}
                  submitLabel={t('plan.checkNow')}
                  submitClassName={buttonSecondary}
                  ariaLabel={t('plan.checkNow')}
                />
              </Card>
            </>
          ) : null
        }
      />
    </>
  );
}
