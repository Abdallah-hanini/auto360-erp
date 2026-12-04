import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale } from '@erp/localization';
import { Users } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StaffForm } from '@/components/access/StaffForm';
import { DataTable } from '@/components/DataTable';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Badge, Card, EmptyState, PageHeader, JumpAction } from '@/components/ui';
import { branchLabel, roleLabel } from '@/lib/access';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { createStaffAction } from '../access-actions';

export default async function UsersPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, can, me } = ctx.data;
  const path = { params: { path: { companyId } } };
  const [users, roles, branches] = await Promise.all([
    attempt(async () => unwrap(await api.GET('/api/v1/companies/{companyId}/users', path))),
    can('iam.role.read')
      ? attempt(async () => unwrap(await api.GET('/api/v1/companies/{companyId}/roles', path)))
      : Promise.resolve({ ok: true as const, data: [] }),
    can('org.branch.read')
      ? attempt(async () => unwrap(await api.GET('/api/v1/companies/{companyId}/branches', path)))
      : Promise.resolve({ ok: true as const, data: [] }),
  ]);
  const base = `/${locale}/c/${companyId}/users`;
  const myAssignments = me.companies.find((c) => c.companyId === companyId)?.assignments ?? [];
  const companyWide = myAssignments.some((a) => a.branchId === null);
  const branchList = branches.ok ? branches.data : [];
  const scopeBranches = companyWide
    ? branchList
    : branchList.filter((b) => myAssignments.some((a) => a.branchId === b.id));

  return (
    <>
      <PageHeader
        title={t('users.title')}
        actions={
          can('iam.user.manage') && roles.ok ? <JumpAction href="#add-staff" label={t('users.add')} /> : null
        }
      />
      <Card flush>
        {!users.ok ? (
          <div className="p-5">
            <ProblemNotice result={users} locale={locale} />
          </div>
        ) : users.data.length === 0 ? (
          <EmptyState icon={<Users aria-hidden size={18} />}>{t('users.empty')}</EmptyState>
        ) : (
          <DataTable
            locale={locale}
            tableId="users"
            caption={t('users.title')}
            columns={[
              { key: 'name', label: t('common.name'), primary: true },
              { key: 'email', label: t('users.email') },
              { key: 'access', label: t('users.access') },
              { key: 'status', label: t('common.status') },
            ]}
            rows={users.data.map((u) => {
              const access = u.assignments.map(
                (a) =>
                  `${roleLabel({ name: a.roleName, nameAr: a.roleNameAr, code: a.roleCode }, locale)} · ${branchLabel(branchList, a.branchId ?? null, locale, t('common.allBranches'))}`,
              );
              const status = t(u.status === 'active' ? 'users.statusActive' : 'users.statusInactive');
              return {
                id: u.id,
                values: [u.displayName, u.email, access.join(', '), status],
                cells: [
                  <span key="n">
                    <Link href={`${base}/${u.id}`} className="text-[var(--color-primary)] hover:underline">
                      {u.displayName}
                    </Link>
                    <span className="ms-2 inline-flex gap-1">
                      {u.id === me.user.id ? <Badge tone="info">{t('users.you')}</Badge> : null}
                      {u.isPlatformAdmin ? <Badge>{t('users.platformAdmin')}</Badge> : null}
                    </span>
                  </span>,
                  <span key="e" dir="ltr">
                    {u.email}
                  </span>,
                  <ul key="a" className="flex flex-wrap gap-1.5">
                    {access.map((label, i) => (
                      <li key={u.assignments[i]!.assignmentId}>
                        <Badge tone="neutral">{label}</Badge>
                      </li>
                    ))}
                  </ul>,
                  <Badge key="s" tone={u.status === 'active' ? 'success' : 'danger'}>
                    {status}
                  </Badge>,
                ],
              };
            })}
          />
        )}
      </Card>
      {can('iam.user.manage') && roles.ok ? (
        <Card title={t('users.add')} id="add-staff">
          <StaffForm
            locale={locale}
            action={createStaffAction.bind(null, locale, companyId)}
            roles={roles.data.map((r) => ({ id: r.id, label: roleLabel(r, locale) }))}
            branches={scopeBranches.map((b) => ({
              id: b.id,
              label: branchLabel(branchList, b.id, locale, ''),
            }))}
            allowCompanyWide={companyWide}
            usersHref={base}
          />
        </Card>
      ) : null}
    </>
  );
}
