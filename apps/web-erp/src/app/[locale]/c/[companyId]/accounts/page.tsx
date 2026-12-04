import { unwrap } from '@erp/api-client';
import { DataTable } from '@/components/DataTable';
import { createTranslator, isLocale, type MessageKey } from '@erp/localization';
import { accountReportingClasses, accountTypes } from '@erp/validation';
import { ListTree } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProblemNotice } from '@/components/ProblemNotice';
import { SimpleForm } from '@/components/SimpleForm';
import { Badge, Card, EmptyState, Ltr, PageHeader, JumpAction } from '@/components/ui';
import { accountLabel, accountTree } from '@/lib/accounts';
import { attempt } from '@/lib/api';
import { loadCompany, localName } from '@/lib/context';
import { createAccountAction } from '../actions';

export default async function AccountsPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, can } = ctx.data;
  const accounts = await attempt(async () =>
    unwrap(await api.GET('/api/v1/companies/{companyId}/accounts', { params: { path: { companyId } } })),
  );
  const typeLabel = (type: string) => t(`account.type.${type}` as MessageKey);
  const headers = accounts.ok ? accounts.data.filter((a) => !a.isPosting) : [];
  return (
    <>
      <PageHeader
        title={t('nav.accounts')}
        actions={
          can('accounting.account.manage') ? (
            <JumpAction href="#new-account" label={t('account.new')} />
          ) : null
        }
      />
      <Card>
        {!accounts.ok ? (
          <ProblemNotice result={accounts} locale={locale} />
        ) : accounts.data.length === 0 ? (
          <EmptyState icon={<ListTree aria-hidden size={18} />}>{t('account.empty')}</EmptyState>
        ) : (
          <DataTable
            locale={locale}
            tableId="accounts"
            caption={t('nav.accounts')}
            sortable={false}
            pageSize={Infinity}
            columns={[
              { key: 'code', label: t('common.code') },
              { key: 'name', label: t('common.name') },
              { key: 'type', label: t('account.type') },
              { key: 'kind', label: t('account.kind') },
              { key: 'class', label: t('account.reportingClass') },
            ]}
            rows={accountTree(accounts.data).map(({ account: a, depth }) => {
              const kind = t(a.isPosting ? 'account.posting' : 'account.header');
              const cls = a.reportingClass ? t(`account.class.${a.reportingClass}` as MessageKey) : null;
              const name = localName(a, locale);
              return {
                id: a.id,
                values: [a.code, name, typeLabel(a.type), kind, cls],
                cells: [
                  <span key="c" style={{ paddingInlineStart: `${depth * 1.25}rem` }}>
                    <Ltr className={a.isPosting ? '' : 'font-semibold'}>{a.code}</Ltr>
                  </span>,
                  a.isPosting && can('accounting.journal.read') ? (
                    <Link
                      key="n"
                      href={`/${locale}/c/${companyId}/ledger?account=${a.id}`}
                      className="text-[var(--color-primary)] hover:underline"
                    >
                      {name}
                    </Link>
                  ) : (
                    <span key="n" className={a.isPosting ? '' : 'font-semibold'}>
                      {name}
                    </span>
                  ),
                  typeLabel(a.type),
                  kind,
                  cls ? (
                    <Badge key="r" tone="info">
                      {cls}
                    </Badge>
                  ) : null,
                ],
              };
            })}
          />
        )}
      </Card>
      {can('accounting.account.manage') ? (
        <Card title={t('account.new')} id="new-account">
          <SimpleForm
            locale={locale}
            idPrefix="account"
            action={createAccountAction.bind(null, locale, companyId)}
            submitLabel={t('common.create')}
            columns={3}
            fields={[
              { name: 'code', label: t('common.code'), required: true, maxLength: 32, dir: 'ltr' },
              { name: 'name', label: t('common.name'), required: true, maxLength: 200 },
              { name: 'nameAr', label: t('common.nameAr'), maxLength: 200, dir: 'rtl' },
              {
                name: 'type',
                label: t('account.type'),
                type: 'select',
                required: true,
                options: accountTypes.map((a) => ({ value: a, label: typeLabel(a) })),
              },
              {
                name: 'kind',
                label: t('account.kind'),
                type: 'select',
                required: true,
                hint: t('account.kindHelp'),
                options: [
                  { value: 'posting', label: t('account.posting') },
                  { value: 'header', label: t('account.header') },
                ],
              },
              {
                name: 'reportingClass',
                label: t('account.reportingClass'),
                type: 'select',
                hint: t('account.reportingClassHelp'),
                options: [
                  { value: '', label: t('account.class.none') },
                  ...accountReportingClasses.map((c) => ({
                    value: c,
                    label: t(`account.class.${c}` as MessageKey),
                  })),
                ],
              },
              {
                name: 'parentId',
                label: t('account.parent'),
                type: 'select',
                options: [
                  { value: '', label: '—' },
                  ...headers.map((h) => ({ value: h.id, label: accountLabel(h, locale) })),
                ],
              },
            ]}
          />
        </Card>
      ) : null}
    </>
  );
}
