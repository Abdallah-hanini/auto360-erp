import { unwrap } from '@erp/api-client';
import { DataTable } from '@/components/DataTable';
import { createTranslator, formatDateTime, isLocale } from '@erp/localization';
import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProblemNotice } from '@/components/ProblemNotice';
import { buttonSecondary, Card, EmptyState, Ltr, PageHeader } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';

export default async function AuditPage({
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
  const { api, company, me } = ctx.data;
  const base = `/${locale}/c/${companyId}/audit`;
  const page = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/audit-events', {
        params: { path: { companyId }, query: { limit: 50, ...(cursor ? { cursor } : {}) } },
      }),
    ),
  );
  return (
    <>
      <PageHeader title={t('nav.audit')} />
      <Card>
        {!page.ok ? (
          <ProblemNotice result={page} locale={locale} />
        ) : page.data.items.length === 0 ? (
          <EmptyState icon={<ShieldCheck aria-hidden size={18} />}>{t('audit.empty')}</EmptyState>
        ) : (
          <DataTable
            locale={locale}
            tableId="audit"
            caption={t('nav.audit')}
            pageSize={Infinity}
            note={cursor || page.data.nextCursor ? t('table.thisPage') : undefined}
            columns={[
              { key: 'when', label: t('audit.when') },
              { key: 'action', label: t('audit.action') },
              { key: 'entity', label: t('audit.entity') },
              { key: 'actor', label: t('audit.actor') },
              { key: 'reason', label: t('common.reason') },
            ]}
            rows={page.data.items.map((e) => {
              const entity = `${e.entityType} ${e.entityId.slice(0, 8)}`;
              const actor =
                e.actorUserId === me.user.id ? me.user.displayName : (e.actorUserId?.slice(0, 8) ?? '—');
              return {
                id: e.id,
                values: [e.occurredAt, e.action, entity, actor, e.reason ?? null],
                cells: [
                  formatDateTime(locale, e.occurredAt, company.timezone),
                  <Ltr key="a">{e.action}</Ltr>,
                  <Ltr key="e">{entity}</Ltr>,
                  e.actorUserId === me.user.id ? actor : <Ltr key="u">{actor}</Ltr>,
                  e.reason ?? '',
                ],
              };
            })}
          />
        )}
        {page.ok && (cursor || page.data.nextCursor) ? (
          <nav className="mt-4 flex gap-2" aria-label={t('nav.audit')}>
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
