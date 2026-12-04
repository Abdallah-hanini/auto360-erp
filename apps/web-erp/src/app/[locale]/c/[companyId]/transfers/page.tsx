import { unwrap } from '@erp/api-client';
import { SearchSelect } from '@/components/SearchSelect';
import { createTranslator, formatDateTime, isLocale, type MessageKey } from '@erp/localization';
import { randomUUID } from 'node:crypto';
import { ArrowLeftRight } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/DataTable';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Badge, Card, EmptyState, fieldLabel, inputClass, Ltr, PageHeader, Tabs } from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { sendTransferAction } from '../inventory-actions';

const ROWS = [0, 1, 2, 3, 4];

/** Stock transfers between branches: in transit or all, and sending stock (T-78). */
export default async function TransfersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ status?: string; from?: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const sp = await searchParams;
  const status = sp.status === 'all' ? 'all' : 'open';
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, company } = ctx.data;
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/transfers', {
        params: { path: { companyId }, query: { status } },
      }),
    ),
  );
  if (!res.ok) return <ProblemNotice result={res} locale={locale} />;
  const d = res.data;
  const from = d.fromBranches.find((b) => b.id === sp.from) ?? d.fromBranches[0] ?? null;
  const stock = from
    ? await attempt(async () =>
        unwrap(
          await api.GET('/api/v1/companies/{companyId}/parts', {
            params: { path: { companyId }, query: { branchId: from.id } },
          }),
        ),
      )
    : null;
  const choices = stock?.ok ? stock.data.parts.filter((x) => Number(x.onHand) > 0) : [];
  const base = `/${locale}/c/${companyId}`;
  return (
    <>
      <PageHeader title={t('tr.title')}>{t('tr.help')}</PageHeader>
      {from ? (
        <Card title={t('tr.send')} id="send" className="mb-6">
          {d.fromBranches.length > 1 ? (
            <nav className="mb-3 flex flex-wrap gap-2 text-sm" aria-label={t('tr.from')}>
              {d.fromBranches.map((b) => (
                <Link
                  key={b.id}
                  href={`${base}/transfers?from=${b.id}#send`}
                  aria-current={b.id === from.id ? 'page' : undefined}
                  className={
                    b.id === from.id
                      ? 'font-semibold underline'
                      : 'text-[var(--color-primary)] hover:underline'
                  }
                >
                  {`${t('tr.from')} ${b.code}`}
                </Link>
              ))}
            </nav>
          ) : null}
          {choices.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{t('tr.nothing')}</p>
          ) : (
            <InlineForm
              action={sendTransferAction.bind(null, locale, companyId, from.id)}
              locale={locale}
              submitLabel={t('tr.send')}
              className="flex flex-col gap-3"
              ariaLabel={t('tr.send')}
            >
              <input type="hidden" name="idempotencyKey" value={randomUUID()} />
              <div className="flex flex-wrap items-end gap-3">
                <p className="text-sm">
                  {t('tr.from')} <strong>{from.code}</strong>
                </p>
                <label className={fieldLabel}>
                  {t('tr.to')}
                  <select name="toBranchId" className={`${inputClass} w-36`}>
                    {d.toBranches
                      .filter((b) => b.id !== from.id)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              {ROWS.map((i) => (
                <div key={i} className="flex flex-wrap items-end gap-3" data-transfer-row={i}>
                  <label className={fieldLabel}>
                    {`${t('inv.sku')} ${i + 1}`}
                    <SearchSelect
                      locale={locale}
                      name={`part${i}`}
                      className="w-72"
                      options={[
                        { value: '', label: '—' },
                        ...choices.map((c) => ({
                          value: c.id,
                          label: `${c.sku} — ${c.name} (${c.onHand} ${t(`inv.unit.${c.unit}` as MessageKey)})`,
                        })),
                      ]}
                    />
                  </label>
                  <label className={fieldLabel}>
                    {`${t('inv.quantity')} ${i + 1}`}
                    <input
                      name={`quantity${i}`}
                      inputMode="decimal"
                      dir="ltr"
                      className={`${inputClass} w-24`}
                    />
                  </label>
                </div>
              ))}
              <label className={fieldLabel}>
                {t('tr.note')}
                <input name="note" maxLength={300} className={`${inputClass} w-full max-w-md`} />
              </label>
            </InlineForm>
          )}
        </Card>
      ) : null}
      <Tabs
        label={t('tr.title')}
        items={[
          { href: `${base}/transfers`, label: t('tr.inTransit'), current: status === 'open' },
          { href: `${base}/transfers?status=all`, label: t('tr.all'), current: status === 'all' },
        ]}
      />
      {d.transfers.length === 0 ? (
        <EmptyState icon={<ArrowLeftRight aria-hidden size={18} />}>{t('tr.none')}</EmptyState>
      ) : (
        <Card title={t('tr.title')} flush>
          <DataTable
            locale={locale}
            tableId="transfers"
            caption={t('tr.title')}
            exportName="transfers"
            limit={500}
            columns={[
              { key: 'number', label: t('inv.number') },
              { key: 'route', label: t('tr.route') },
              { key: 'value', label: t('inv.value'), numeric: true },
              { key: 'sent', label: t('tr.sent') },
              { key: 'status', label: t('common.status') },
            ]}
            rows={d.transfers.map((x) => {
              const route = `${x.fromBranchCode} → ${x.toBranchCode}`;
              const state = t(`tr.status.${x.status}` as MessageKey);
              return {
                id: x.id,
                attrs: { 'data-transfer': x.number, 'data-status': x.status },
                values: [x.number, route, x.value, x.dispatchedAt, state],
                cells: [
                  <Link
                    key="n"
                    href={`${base}/transfers/${x.id}`}
                    className="font-medium text-[var(--color-primary)] hover:underline"
                  >
                    <Ltr>{x.number}</Ltr>
                  </Link>,
                  <Ltr key="r">{route}</Ltr>,
                  <Ltr key="v">{x.value}</Ltr>,
                  `${x.dispatchedByName} · ${formatDateTime(locale, x.dispatchedAt, company.timezone)}`,
                  <Badge
                    key="s"
                    tone={
                      x.status === 'in_transit' ? 'warning' : x.status === 'received' ? 'success' : 'neutral'
                    }
                  >
                    {state}
                  </Badge>,
                ],
              };
            })}
          />
        </Card>
      )}
    </>
  );
}
