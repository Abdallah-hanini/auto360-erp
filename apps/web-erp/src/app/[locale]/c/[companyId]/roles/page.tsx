import { unwrap, type Role } from '@erp/api-client';
import { createTranslator, isLocale, type MessageKey } from '@erp/localization';
import { roleModule } from '@erp/validation';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton } from '@/components/access/ActionButton';
import { RoleForm } from '@/components/access/RoleForm';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonSecondary,
  Card,
  JumpAction,
  Ltr,
  PageHeader,
  Table,
  td,
  tdNum,
  th,
  thNum,
} from '@/components/ui';
import { ROLE_SECTIONS, roleLabel, type RoleSection } from '@/lib/access';
import { attempt } from '@/lib/api';
import { cn } from '@/lib/cn';
import { loadCompany } from '@/lib/context';
import { fill } from '@/lib/notifications';
import { addRoleTemplateAction, createRoleAction } from '../access-actions';

export default async function RolesPage({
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
  const path = { params: { path: { companyId } } };
  const [roles, templates] = await Promise.all([
    attempt(async () => unwrap(await api.GET('/api/v1/companies/{companyId}/roles', path))),
    attempt(async () => unwrap(await api.GET('/api/v1/companies/{companyId}/role-templates', path))),
  ]);
  const base = `/${locale}/c/${companyId}/roles`;
  const manage = can('iam.role.manage');
  const section = (r: Role) => roleModule(r) as RoleSection;
  // Ready-made roles still to add, per module (only offered to people who may define roles).
  const offered = (s: RoleSection) =>
    manage && templates.ok ? templates.data.filter((x) => x.module === s && x.roleId === null) : [];

  const rolesTable = (list: Role[], caption: string) => (
    <Table caption={caption}>
      <thead>
        <tr>
          <th scope="col" className={th}>
            {t('common.name')}
          </th>
          <th scope="col" className={th}>
            {t('common.code')}
          </th>
          <th scope="col" className={thNum}>
            {t('roles.permissions')}
          </th>
          <th scope="col" className={thNum}>
            {t('roles.members')}
          </th>
        </tr>
      </thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.id}>
            <th scope="row" className={`${td} text-start font-medium`}>
              <Link href={`${base}/${r.id}`} className="text-[var(--color-primary)] hover:underline">
                {roleLabel(r, locale)}
              </Link>
              {r.isSystem ? (
                <span className="ms-2">
                  <Badge>{t('roles.system')}</Badge>
                </span>
              ) : null}
            </th>
            <td className={td}>
              <Ltr>{r.code}</Ltr>
            </td>
            <td className={tdNum}>{r.permissions.length}</td>
            <td className={tdNum}>{r.memberCount}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );

  return (
    <>
      <PageHeader
        title={t('roles.title')}
        actions={manage ? <JumpAction href="#new-role" label={t('roles.new')} /> : null}
      >
        {t('roles.intro')}
      </PageHeader>
      {!roles.ok ? (
        <Card>
          <ProblemNotice result={roles} locale={locale} />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {!templates.ok && manage ? (
            <Card>
              <ProblemNotice result={templates} locale={locale} />
            </Card>
          ) : null}
          {ROLE_SECTIONS.map((s) => {
            const list = roles.data.filter((r) => section(r) === s);
            const ready = offered(s);
            if (list.length === 0 && ready.length === 0) return null;
            const title = t(`roles.module.${s}` as MessageKey);
            return (
              <section key={s} aria-label={title} data-role-module={s}>
                <Card title={title} flush>
                  {list.length ? (
                    rolesTable(list, `${t('roles.inUse')}: ${title}`)
                  ) : (
                    <p className="px-5 py-4 text-sm text-[var(--color-text-muted)] sm:px-6">
                      {t('roles.noneInModule')}
                    </p>
                  )}
                  {ready.length ? (
                    <div className="border-t border-[var(--color-border)] px-5 py-4 sm:px-6">
                      <h3 className="mb-3 text-sm font-semibold">{t('roles.readyMade')}</h3>
                      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {ready.map((x) => (
                          <li
                            key={x.code}
                            data-template={x.code}
                            className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--color-border)] p-3"
                          >
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                              <span className="font-medium">{locale === 'ar' ? x.nameAr : x.name}</span>
                              <span className="text-xs text-[var(--color-text-muted)]">
                                {fill(t('roles.permissionCount'), { n: String(x.permissions.length) })}
                              </span>
                            </div>
                            <p className="text-sm text-[var(--color-text-muted)]">
                              {t(`roleTemplate.${x.code}` as MessageKey)}
                            </p>
                            {x.canAdd ? (
                              <ActionButton
                                locale={locale}
                                label={`${t('roles.add')}: ${locale === 'ar' ? x.nameAr : x.name}`}
                                className={cn(
                                  buttonSecondary,
                                  'h-auto max-w-full self-start py-2 text-start whitespace-normal',
                                )}
                                action={addRoleTemplateAction.bind(null, locale, companyId, x.code)}
                              />
                            ) : (
                              <p className="text-xs text-[var(--color-text-muted)]">{t('roles.cannotAdd')}</p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </Card>
              </section>
            );
          })}
        </div>
      )}
      {manage ? (
        <div className="mt-6">
          <Card title={t('roles.new')} id="new-role">
            <RoleForm locale={locale} mode="create" action={createRoleAction.bind(null, locale, companyId)} />
          </Card>
        </div>
      ) : null}
    </>
  );
}
