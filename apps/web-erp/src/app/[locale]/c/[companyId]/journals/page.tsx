import { unwrap } from '@erp/api-client';
import { DataTable } from '@/components/DataTable';
import { createTranslator, groupDigits, isLocale } from '@erp/localization';
import { BookText } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProblemNotice } from '@/components/ProblemNotice';
import { buttonPrimary, buttonSecondary, Card, EmptyState, Ltr, PageHeader } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';

export default async function JournalsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ cursor?: string }>;
}) {
  const { locale, companyId } = await params;
  const { cursor } = await searchParams;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, can } = ctx.data;
  const base = `/${locale}/c/${companyId}/journals`;
  const page = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/journals', {
        params: { path: { companyId }, query: { limit: 25, ...(cursor ? { cursor } : {}) } },
      }),
    ),
  );
  return (
    <>
      <PageHeader
        title={t('nav.journals')}
        actions={
          can('accounting.journal.post') ? (
            <Link href={`${base}/new`} className={buttonPrimary}>
              {t('journal.new')}
            </Link>
          ) : null
        }
      />
      <Card>
        {!page.ok ? (
          <ProblemNotice result={page} locale={locale} />
        ) : page.data.items.length === 0 ? (
          <EmptyState icon={<BookText aria-hidden size={18} />}>{t('journal.empty')}</EmptyState>
        ) : (
          <DataTable
            locale={locale}
            tableId="journals"
            caption={t('nav.journals')}
            pageSize={Infinity}
            note={cursor || page.data.nextCursor ? t('table.thisPage') : undefined}
            columns={[
              { key: 'number', label: t('journal.number') },
              { key: 'date', label: t('journal.postingDate') },
              { key: 'description', label: t('common.description') },
              { key: 'total', label: t('common.total'), numeric: true },
              { key: 'source', label: t('journal.source') },
            ]}
            rows={page.data.items.map((j) => {
              const source = t(
                j.sourceType === 'reversal' ? 'journal.source.reversal' : 'journal.source.manual',
              );
              return {
                id: j.id,
                values: [j.number, j.postingDate, j.description, j.totalDebit, source],
                cells: [
                  <Link key="n" href={`${base}/${j.id}`} className="font-semibold underline">
                    <Ltr className="whitespace-nowrap">{j.number}</Ltr>
                  </Link>,
                  <Ltr key="d" className="whitespace-nowrap">
                    {j.postingDate}
                  </Ltr>,
                  j.description,
                  <Ltr key="t" className="whitespace-nowrap">
                    {groupDigits(j.totalDebit)} {j.currency}
                  </Ltr>,
                  <span key="s">
                    {source}
                    {j.reversedById ? <> · {t('journal.reversedBy')}</> : null}
                  </span>,
                ],
              };
            })}
          />
        )}
        {page.ok && (cursor || page.data.nextCursor) ? (
          <nav className="mt-4 flex gap-2" aria-label={t('nav.journals')}>
            {cursor ? (
              <Link href={base} className={buttonSecondary}>
                {t('common.first')}
              </Link>
            ) : null}
            {page.data.nextCursor ? (
              <Link
                href={`${base}?cursor=${encodeURIComponent(page.data.nextCursor)}`}
                className={buttonSecondary}
              >
                {t('common.next')}
              </Link>
            ) : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}
