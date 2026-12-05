import { unwrap } from '@erp/api-client';
import { createTranslator, groupDigits, type Locale, type MessageKey } from '@erp/localization';
import Link from 'next/link';
import { Suspense } from 'react';
import { attempt, type Api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { loadCompany } from '@/lib/context';
import { asOfDate } from '@/lib/ledger';
import { ProblemNotice } from '../ProblemNotice';
import { Badge, Card, Ltr, Skeleton, TextLink } from '../ui';

/** The job list sends at most this many; a full page is shown as "200+". */
const JOB_CAP = 200;

interface Props {
  api: Api;
  companyId: string;
  locale: Locale;
  base: string;
  can: (permission: string) => boolean;
}

/**
 * Day-to-day panels under the figures: open workshop work, inventory value and the latest journals,
 * each only with its permission. Each streams in on its own, and every figure is the API's.
 */
export function Operations(props: Props) {
  const panels = [
    props.can('workshop.job.read') ? { key: 'work', title: 'dash.workshop', Body: OpenWork } : null,
    props.can('inventory.read') ? { key: 'stock', title: 'dash.inventory', Body: Inventory } : null,
    props.can('accounting.journal.read')
      ? { key: 'journals', title: 'dash.recentJournals', Body: Recent }
      : null,
    props.can('reports.financial.read') ? { key: 'owed', title: 'dash.owed', Body: Owed } : null,
  ].filter((p) => p !== null);
  if (!panels.length) return null;
  const t = createTranslator(props.locale);
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-x-6',
        panels.length > 1 && 'lg:grid-cols-2',
        panels.length === 3 && 'xl:grid-cols-3',
      )}
    >
      {panels.map(({ key, title, Body }) => (
        <Card key={key} title={t(title as MessageKey)} id={`dash-${key}`}>
          <Suspense
            fallback={
              <div aria-busy="true">
                <Skeleton className="h-24 w-full" />
              </div>
            }
          >
            <Body {...props} />
          </Suspense>
        </Card>
      ))}
    </div>
  );
}

async function OpenWork({ api, companyId, locale, base }: Props) {
  const t = createTranslator(locale);
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/jobs', {
        params: { path: { companyId }, query: { view: 'open', limit: JOB_CAP } },
      }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const jobs = res.data;
  const more = jobs.length >= JOB_CAP ? '+' : '';
  const figures = [
    { label: t('dash.openJobs'), n: jobs.length },
    { label: t('dash.overdueJobs'), n: jobs.filter((j) => j.overdue).length, alert: true },
    { label: t('dash.inQc'), n: jobs.filter((j) => j.status === 'qc').length },
    { label: t('dash.readyJobs'), n: jobs.filter((j) => j.status === 'ready').length },
  ];
  return (
    <>
      <ul className="divide-y divide-[var(--color-border)]">
        {figures.map((f) => (
          <li key={f.label} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
            <span className="text-sm">{f.label}</span>
            <span
              className={cn(
                'tabular text-xl font-semibold',
                f.alert && f.n > 0 && 'text-[var(--color-danger)]',
              )}
            >
              <Ltr>{`${f.n}${more}`}</Ltr>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm">
        <TextLink href={`${base}/jobs`}>{t('dash.viewAll')}</TextLink>
      </p>
    </>
  );
}

async function Inventory({ api, companyId, locale, base }: Props) {
  const t = createTranslator(locale);
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/inventory/valuation', { params: { path: { companyId } } }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const v = res.data;
  return (
    <>
      <p className="tabular text-[28px] leading-9 font-semibold">
        <Ltr>{groupDigits(v.totalValue)}</Ltr>{' '}
        <span className="text-sm font-medium text-[var(--color-text-muted)]">{v.currency}</span>
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--color-text-muted)]">
        {v.ledgerBalance === null ? (
          <Badge>{t('inv.noInventoryAccount')}</Badge>
        ) : v.reconciled ? (
          <Badge tone="success">{t('inv.reconciled')}</Badge>
        ) : (
          <Badge tone="danger">{t('inv.notReconciled')}</Badge>
        )}
      </p>
      <p className="mt-4 text-sm">
        <TextLink href={`${base}/stock`}>{t('dash.viewAll')}</TextLink>
      </p>
    </>
  );
}

/** Open customer invoices and supplier bills as of today, from the two aging reports. */
async function Owed({ api, companyId, locale, base }: Props) {
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const query = { asOf: asOfDate(ctx.data.company.timezone, {}) };
  const params = { params: { path: { companyId }, query } };
  const [ar, ap] = await Promise.all([
    attempt(async () =>
      unwrap(await api.GET('/api/v1/companies/{companyId}/reports/receivables-aging', params)),
    ),
    attempt(async () =>
      unwrap(await api.GET('/api/v1/companies/{companyId}/reports/payables-aging', params)),
    ),
  ]);
  const rows = [
    { key: 'receivables', label: t('dash.receivable'), res: ar },
    { key: 'payables', label: t('dash.payable'), res: ap },
  ];
  return (
    <ul className="divide-y divide-[var(--color-border)]">
      {rows.map(({ key, label, res }) => (
        <li key={key} data-owed={key} className="py-2.5 first:pt-0">
          {res.ok ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TextLink href={`${base}/reports/${key}`}>{label}</TextLink>
              <span className="tabular text-xl font-semibold">
                <Ltr>{groupDigits(res.data.total)}</Ltr>{' '}
                <span className="text-sm font-medium text-[var(--color-text-muted)]">
                  {res.data.currency}
                </span>
              </span>
              {res.data.ledgerBalance !== null && !res.data.reconciled ? (
                <Badge tone="danger">{t('inv.notReconciled')}</Badge>
              ) : null}
            </div>
          ) : (
            <ProblemNotice result={res} locale={locale} />
          )}
        </li>
      ))}
    </ul>
  );
}

async function Recent({ api, companyId, locale, base }: Props) {
  const t = createTranslator(locale);
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/journals', {
        params: { path: { companyId }, query: { limit: 5 } },
      }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  if (!res.data.items.length)
    return <p className="text-sm text-[var(--color-text-muted)]">{t('dash.nothingYet')}</p>;
  return (
    <>
      <ul className="divide-y divide-[var(--color-border)]">
        {res.data.items.map((j) => (
          <li key={j.id}>
            <Link
              href={`${base}/journals/${j.id}`}
              className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2.5 text-sm hover:bg-[var(--color-surface-muted)]"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{j.description}</span>
                <span className="block text-xs text-[var(--color-text-muted)]">
                  <Ltr>{`${j.number} · ${j.postingDate}`}</Ltr>
                </span>
              </span>
              <Ltr className="shrink-0 font-medium">{`${groupDigits(j.totalDebit)} ${j.currency}`}</Ltr>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm">
        <TextLink href={`${base}/journals`}>{t('dash.viewAll')}</TextLink>
      </p>
    </>
  );
}
