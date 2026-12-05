import { unwrap, type JobListItem } from '@erp/api-client';
import { createTranslator, formatDateTime, isLocale, type Locale, type MessageKey } from '@erp/localization';
import { JOB_FLAGS, JOB_SCOPES, JOB_STATUSES } from '@erp/validation';
import { Wrench, X } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import { FilterChip } from '@/components/FilterChip';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonPrimary,
  buttonSecondary,
  Card,
  EmptyState,
  filterBar,
  Ltr,
  PageHeader,
  segmentGroup,
  segmentItem,
  Tabs,
} from '@/components/ui';
import { categoryLabel, JobCardTile } from '@/components/workshop/JobCardTile';
import { JobSearch } from '@/components/workshop/JobSearch';
import { JobStatus } from '@/components/workshop/JobStatus';
import { MyClockBanner } from '@/components/workshop/Labour';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { JOB_STAGES, jobsHref, jobsQuery, parseJobFilters, type JobFilters } from '@/lib/job-filters';

const SHOW_LABEL = {
  open: 'job.show.open',
  delivered: 'job.status.delivered',
  cancelled: 'job.status.cancelled',
  all: 'job.show.all',
} as const;
const FLAG_LABEL = { overdue: 'job.overdue', unassigned: 'job.noTechnician' } as const;
const STAGE_LABEL = {
  waiting: 'job.stage.waiting',
  workshop: 'job.stage.workshop',
  qc: 'job.status.qc',
  ready: 'job.stage.ready',
} as const;

/** WEB-009 repair board (open jobs by stage) and WEB-019 job card list, filtered on the server. */
export default async function JobsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const filters = parseJobFilters(await searchParams);
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, can, company } = ctx.data;
  const path = { companyId };
  const [res, categories] = await Promise.all([
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/job-board', {
          params: { path, query: jobsQuery(filters) },
        }),
      ),
    ),
    attempt(async () =>
      unwrap(await api.GET('/api/v1/companies/{companyId}/job-categories', { params: { path } })),
    ),
  ]);
  const myClock = can('workshop.job.work')
    ? await attempt(async () =>
        unwrap(await api.GET('/api/v1/companies/{companyId}/time-entries/current', { params: { path } })),
      )
    : null;
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  if (!categories.ok) return <ProblemNotice result={categories} locale={locale} />;

  const { jobs, total, facets, branches } = res.data;
  const base = `/${locale}/c/${companyId}/jobs`;
  const href = (change: Partial<JobFilters>) => jobsHref(base, filters, change);
  const named = (name: string, nameAr?: string | null) => (locale === 'ar' && nameAr ? nameAr : name);
  const status = (s: string) => t(`job.status.${s}` as MessageKey);

  const countOf = (id: string | null) => facets.categories.find((c) => c.categoryId === id)?.count ?? 0;
  const everyCategory = facets.categories.reduce((n, c) => n + c.count, 0);
  // Choices that would show nothing are left out, unless chosen.
  const categoryChips = [
    ...categories.data.categories.map((c) => ({
      id: c.id,
      label: named(c.name, c.nameAr),
      count: countOf(c.id),
    })),
    { id: 'none', label: t('inv.noCategory'), count: countOf(null) },
  ].filter((c) => c.count > 0 || c.id === filters.category);
  const everyStatus = facets.statuses.reduce((n, s) => n + s.count, 0);
  const statusChips = JOB_STATUSES.map((s) => ({
    id: s,
    count: facets.statuses.find((x) => x.status === s)?.count ?? 0,
  })).filter((s) => s.count > 0 || s.id === filters.status);

  const technician = facets.technicians.find((x) => x.id === filters.technician);
  const branch = branches.find((b) => b.id === filters.branch);
  const active: { key: string; label: string; change: Partial<JobFilters> }[] = [];
  if (filters.q) active.push({ key: 'q', label: `“${filters.q}”`, change: { q: '' } });
  if (filters.flag) active.push({ key: 'flag', label: t(FLAG_LABEL[filters.flag]), change: { flag: '' } });
  if (filters.status) active.push({ key: 'status', label: status(filters.status), change: { status: '' } });
  if (filters.category)
    active.push({
      key: 'category',
      label: categoryChips.find((c) => c.id === filters.category)?.label ?? t('inv.category'),
      change: { category: '' },
    });
  if (filters.technician)
    active.push({
      key: 'technician',
      label: filters.technician === 'me' ? t('job.myJobs') : (technician?.name ?? t('job.technician')),
      change: { technician: '' },
    });
  if (filters.branch)
    active.push({
      key: 'branch',
      label: branch ? `${branch.code} — ${named(branch.name, branch.nameAr)}` : t('job.branch'),
      change: { branch: '' },
    });
  const cleared = href({ status: '', flag: '', category: '', technician: '', branch: '', q: '' });
  const showing = t('job.showing').replace('{shown}', String(jobs.length)).replace('{total}', String(total));

  return (
    <>
      <PageHeader
        title={t('job.title')}
        actions={
          <>
            <Link className={buttonSecondary} href={`${base}/categories`}>
              {t('inv.categories')}
            </Link>
            {can('workshop.job.manage') ? (
              <Link className={buttonPrimary} href={`${base}/new`}>
                {t('job.new')}
              </Link>
            ) : null}
          </>
        }
      >
        {t('job.notIncluded')}
      </PageHeader>
      {myClock?.ok && myClock.data.entry ? (
        <MyClockBanner
          entry={myClock.data.entry}
          locale={locale}
          companyId={companyId}
          timeZone={company.timezone}
        />
      ) : null}

      <div data-filterbar className={`${filterBar} flex flex-col gap-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label={t('job.showing.label')} className={segmentGroup}>
            {JOB_SCOPES.map((s) => (
              <Link
                key={s}
                href={href({ show: s, status: '', flag: '' })}
                scroll={false}
                aria-current={filters.show === s ? 'true' : undefined}
                data-job-show={s}
                className={`${segmentItem} gap-2`}
              >
                {t(SHOW_LABEL[s])}
                <span className="tabular text-xs">{facets.shows[s]}</span>
              </Link>
            ))}
          </nav>
          <ul className="flex flex-wrap gap-2" aria-label={t('job.attention')}>
            {JOB_FLAGS.map((f) => (
              <li key={f} data-job-flag={f}>
                <FilterChip
                  href={href({ flag: filters.flag === f ? '' : f })}
                  label={t(FLAG_LABEL[f])}
                  count={facets.flags[f]}
                  current={filters.flag === f}
                />
              </li>
            ))}
          </ul>
        </div>
        <JobSearch
          locale={locale}
          action={base}
          filters={filters}
          technicians={facets.technicians.map((x) => ({ id: x.id, label: `${x.name} (${x.count})` }))}
          branches={branches.map((b) => ({ id: b.id, label: `${b.code} — ${named(b.name, b.nameAr)}` }))}
          mine={can('workshop.job.work')}
        />
        {categories.data.categories.length > 0 ? (
          <nav data-more-filter aria-label={t('inv.category')}>
            <ul className="flex flex-wrap gap-2">
              <li>
                <FilterChip
                  href={href({ category: '' })}
                  label={t('inv.allCategories')}
                  count={everyCategory}
                  current={!filters.category}
                />
              </li>
              {categoryChips.map((c) => (
                <li key={c.id}>
                  <FilterChip
                    href={href({ category: filters.category === c.id ? '' : c.id })}
                    label={c.label}
                    count={c.count}
                    current={filters.category === c.id}
                  />
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {statusChips.length > 1 || filters.status ? (
          <nav aria-label={t('common.status')}>
            <ul className="flex flex-wrap gap-2">
              <li>
                <FilterChip
                  href={href({ status: '' })}
                  label={t('job.allStatuses')}
                  count={everyStatus}
                  current={!filters.status}
                />
              </li>
              {statusChips.map((s) => (
                <li key={s.id} data-job-status={s.id}>
                  <FilterChip
                    href={href({ status: filters.status === s.id ? '' : s.id })}
                    label={status(s.id)}
                    count={s.count}
                    current={filters.status === s.id}
                  />
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {active.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-3 text-[13px]">
            <span className="text-[var(--color-text-muted)]">{t('inv.activeFilters')}</span>
            {active.map((a) => (
              <Link
                key={a.key}
                href={href(a.change)}
                scroll={false}
                aria-label={`${t('inv.removeFilter')}: ${a.label}`}
                data-active-filter={a.key}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[var(--color-surface-muted)] ps-3 pe-2 font-medium hover:underline"
              >
                {a.label}
                <X aria-hidden size={14} />
              </Link>
            ))}
            <Link href={cleared} className="ms-1 font-medium text-[var(--color-primary)] hover:underline">
              {t('inv.clearFilters')}
            </Link>
          </div>
        ) : null}
      </div>

      {filters.show === 'open' ? (
        <Tabs
          label={t('job.title')}
          items={[
            { href: href({ layout: 'board' }), label: t('job.board'), current: filters.layout === 'board' },
            { href: href({ layout: 'list' }), label: t('job.list'), current: filters.layout === 'list' },
          ]}
        />
      ) : null}
      <p className="mb-3 text-sm text-[var(--color-text-muted)]" data-jobs-shown>
        {showing}
      </p>

      {jobs.length === 0 ? (
        <EmptyState
          icon={<Wrench aria-hidden size={18} />}
          action={
            active.length > 0 ? (
              <Link href={cleared} className={buttonSecondary}>
                {t('inv.clearFilters')}
              </Link>
            ) : can('workshop.job.manage') ? (
              <Link className={buttonPrimary} href={`${base}/new`}>
                {t('job.new')}
              </Link>
            ) : undefined
          }
        >
          {active.length > 0 ? t('table.noMatch') : t('job.empty')}
        </EmptyState>
      ) : filters.layout === 'list' ? (
        <JobTable jobs={jobs} locale={locale} base={base} timeZone={company.timezone} />
      ) : (
        <div
          role="list"
          aria-label={t('job.board')}
          className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 2xl:grid-cols-4"
        >
          {JOB_STAGES.map((stage) => {
            const mine = jobs.filter((j) => (stage.statuses as readonly string[]).includes(j.status));
            return (
              <section
                key={stage.key}
                role="listitem"
                aria-labelledby={`stage-${stage.key}`}
                data-stage={stage.key}
                className="flex min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-2.5"
              >
                <h2
                  id={`stage-${stage.key}`}
                  className="flex items-center justify-between gap-2 px-1.5 pt-1 text-sm font-semibold"
                >
                  {t(STAGE_LABEL[stage.key])}
                  <span className="tabular rounded-full bg-[var(--color-surface)] px-2 py-0.5 text-xs ring-1 ring-[var(--color-border)]">
                    {mine.length}
                  </span>
                </h2>
                {mine.length === 0 ? <p className="px-1.5 pb-2 text-[13px]">{t('job.stageEmpty')}</p> : null}
                {mine.map((j) => (
                  <JobCardTile
                    key={j.id}
                    job={j}
                    locale={locale}
                    href={`${base}/${j.id}`}
                    timeZone={company.timezone}
                  />
                ))}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function JobTable({
  jobs,
  locale,
  base,
  timeZone,
}: {
  jobs: JobListItem[];
  locale: Locale;
  base: string;
  timeZone: string;
}) {
  const t = createTranslator(locale);
  const when = (iso: string) => formatDateTime(locale, iso, timeZone);
  return (
    <Card title={t('job.title')} flush>
      <DataTable
        locale={locale}
        tableId="jobs"
        caption={t('job.title')}
        exportName="job-cards"
        limit={200}
        columns={[
          { key: 'number', label: t('job.number'), primary: true },
          { key: 'status', label: t('common.status') },
          { key: 'vehicle', label: t('job.vehicle') },
          { key: 'category', label: t('inv.category') },
          { key: 'technician', label: t('job.technician') },
          { key: 'promised', label: t('job.promised') },
        ]}
        rows={jobs.map((j) => {
          const category = categoryLabel(locale, j);
          const people = j.technicianNames.join(', ');
          return {
            id: j.id,
            values: [
              j.number,
              t(`job.status.${j.status}` as MessageKey),
              `${j.plate} · ${j.vehicleName} · ${j.customerName}`,
              category,
              people || null,
              j.promisedAt ?? null,
            ],
            cells: [
              <span key="n" className="block whitespace-nowrap">
                <Link
                  href={`${base}/${j.id}`}
                  className="font-semibold text-[var(--color-primary)] hover:underline"
                >
                  <Ltr>{j.number}</Ltr>
                </Link>
                <span className="block text-xs text-[var(--color-text-muted)]">{when(j.createdAt)}</span>
              </span>,
              <span key="s" className="flex flex-wrap gap-1.5">
                <JobStatus status={j.status} locale={locale} />
                {j.overdue ? <Badge tone="danger">{t('job.overdue')}</Badge> : null}
              </span>,
              <span key="v" className="block min-w-44">
                <Ltr className="font-semibold">{j.plate}</Ltr> · {j.vehicleName}
                <span className="block text-xs text-[var(--color-text-muted)]">{j.customerName}</span>
              </span>,
              category ? (
                <Badge key="c" tone="info">
                  {category}
                </Badge>
              ) : (
                '—'
              ),
              <span key="t" className="block min-w-32">
                {people || '—'}
                {j.unassigned ? (
                  <span className="block text-xs font-semibold text-[var(--color-danger)]">
                    {t('job.noTechnician')}
                  </span>
                ) : (
                  <span className="block text-xs text-[var(--color-text-muted)]">
                    {t('job.tasksProgress')
                      .replace('{done}', String(j.tasksDone))
                      .replace('{total}', String(j.tasksTotal))}
                  </span>
                )}
              </span>,
              <span key="p" className="whitespace-nowrap">
                {j.promisedAt ? when(j.promisedAt) : '—'}
              </span>,
            ],
          };
        })}
      />
    </Card>
  );
}
