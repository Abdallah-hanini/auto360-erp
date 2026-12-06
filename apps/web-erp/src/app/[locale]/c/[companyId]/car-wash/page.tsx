import { unwrap, type WashCard } from '@erp/api-client';
import { createTranslator, isLocale, type Locale, type MessageKey } from '@erp/localization';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BranchPicker, Money, washBranches, WashStatusBadge } from '@/components/carwash/shared';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Badge, buttonPrimary, buttonSecondary, Ltr, Notice, PageHeader } from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { washActAction } from '../wash-actions';

const COLUMNS = ['waiting', 'assigned', 'washing', 'quality_check', 'ready', 'closed'] as const;
/** Steps that need nothing typed can be taken straight from the board. */
const QUICK = ['start', 'resume', 'finish', 'pass', 'collect', 'pause'];

/** The live board: every station and every car between the counter and hand-over. */
export default async function WashBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ branch?: string }>;
}) {
  const { locale, companyId } = await params;
  const sp = await searchParams;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, me } = ctx.data;
  const { list, branchId } = await washBranches(api, me, companyId, locale, sp.branch);
  if (!branchId) return <ProblemNotice result={{ status: 403 }} locale={locale} />;
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/branches/{branchId}/wash-board', {
        params: { path: { companyId, branchId } },
      }),
    ),
  );
  const base = `/${locale}/c/${companyId}/car-wash`;
  const back = `${base}?branch=${branchId}`;
  return (
    <>
      <PageHeader
        title={t('wash.board')}
        actions={
          res.ok && res.data.canOrder ? (
            <Link href={`${base}/new?branch=${branchId}`} className={buttonPrimary}>
              {t('wash.new')}
            </Link>
          ) : null
        }
      >
        {t('wash.boardHelp')}
      </PageHeader>
      <BranchPicker branches={list} branchId={branchId} locale={locale} />
      {!res.ok ? (
        <ProblemNotice result={res} locale={locale} />
      ) : (
        <>
          {res.data.stations.some((s) => s.active) ? (
            <ul aria-label={t('wash.stations')} className="mb-4 flex flex-wrap gap-2">
              {res.data.stations
                .filter((s) => s.active)
                .map((s) => (
                  <li
                    key={s.id}
                    data-station={s.code}
                    className="rounded-[var(--radius-control)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
                  >
                    <span className="font-semibold">
                      <Ltr>{s.code}</Ltr>
                    </span>{' '}
                    · {s.orderNumber ? <Ltr>{s.orderNumber}</Ltr> : t('wash.stationFree')}
                  </li>
                ))}
            </ul>
          ) : (
            <Notice tone="info">{t('wash.noStations')}</Notice>
          )}
          <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
            {COLUMNS.map((column) => {
              const cards = res.data.orders.filter((o) =>
                column === 'closed'
                  ? o.status === 'completed' || o.status === 'cancelled'
                  : o.status === column,
              );
              const title =
                column === 'closed' ? t('wash.closedToday') : t(`wash.status.${column}` as MessageKey);
              return (
                <section
                  key={column}
                  data-column={column}
                  aria-label={title}
                  className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3"
                >
                  <h2 className="mb-2 flex justify-between text-sm font-semibold">
                    {title}
                    <span className="tabular text-[var(--color-text-muted)]">{cards.length}</span>
                  </h2>
                  {cards.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-muted)]">{t('wash.empty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {cards.map((o) => (
                        <Tile
                          key={o.id}
                          o={o}
                          locale={locale}
                          companyId={companyId}
                          base={base}
                          back={back}
                        />
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

function Tile({
  o,
  locale,
  companyId,
  base,
  back,
}: {
  o: WashCard;
  locale: Locale;
  companyId: string;
  base: string;
  back: string;
}) {
  const t = createTranslator(locale);
  const services = locale === 'ar' ? o.serviceNamesAr : o.serviceNames;
  return (
    <li
      data-order={o.number}
      className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm shadow-[var(--shadow-card)]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-base font-bold">
          <Ltr>{o.plate}</Ltr>
        </span>
        <span className="inline-flex flex-wrap justify-end gap-1">
          {o.cleared ? <Badge tone="success">{t('bill.paid')}</Badge> : null}
          <WashStatusBadge status={o.status} paused={o.paused} locale={locale} />
        </span>
      </div>
      <p>
        {o.vehicleName} · {o.customerName}
      </p>
      <p className="text-[var(--color-text-muted)]">{services.join('، ')}</p>
      <p className="text-xs text-[var(--color-text-muted)]">
        {[o.stationLabel, o.staffNames.join(', ')].filter(Boolean).join(' · ')}
      </p>
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`${base}/orders/${o.id}`}
          aria-label={`${t('wash.open')} ${o.number}`}
          className="font-medium text-[var(--color-primary)] hover:underline"
        >
          <Ltr>{o.number}</Ltr>
        </Link>
        <span className="font-semibold">
          <Money value={o.total} currency={o.currency} />
        </span>
      </div>
      {o.actions.some((a) => QUICK.includes(a)) ? (
        <div className="flex flex-wrap gap-2">
          {QUICK.filter((a) => (o.actions as string[]).includes(a)).map((a) => (
            <InlineForm
              key={a}
              action={washActAction.bind(null, locale, companyId, o.id, back)}
              locale={locale}
              submitLabel={t(`wash.action.${a}` as MessageKey)}
              submitClassName={`${a === 'pause' ? buttonSecondary : buttonPrimary} min-h-11`}
              ariaLabel={`${t(`wash.action.${a}` as MessageKey)} ${o.number}`}
            >
              <input type="hidden" name="action" value={a} />
              <input type="hidden" name="version" value={o.version} />
            </InlineForm>
          ))}
        </div>
      ) : null}
    </li>
  );
}
