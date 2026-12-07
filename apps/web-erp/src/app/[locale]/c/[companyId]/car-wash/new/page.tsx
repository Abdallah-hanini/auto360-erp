import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale } from '@erp/localization';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { washBranches, BranchPicker } from '@/components/carwash/shared';
import { WashOrderForm } from '@/components/carwash/WashOrderForm';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Card, PageHeader } from '@/components/ui';
import { attempt } from '@/lib/api';
import { loadCompany, localName } from '@/lib/context';
import { createWashOrderAction } from '../../wash-actions';

/** Takes a car in at the counter. */
export default async function NewWashOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string }>;
  searchParams: Promise<{ branch?: string; vehicle?: string }>;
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
  const [vehicles, services, board] = await Promise.all([
    attempt(async () =>
      unwrap(await api.GET('/api/v1/companies/{companyId}/vehicles', { params: { path: { companyId } } })),
    ),
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/wash-services', { params: { path: { companyId } } }),
      ),
    ),
    attempt(async () =>
      unwrap(
        await api.GET('/api/v1/companies/{companyId}/branches/{branchId}/wash-board', {
          params: { path: { companyId, branchId } },
        }),
      ),
    ),
  ]);
  if (!vehicles.ok) return <ProblemNotice result={vehicles} locale={locale} />;
  if (!services.ok) return <ProblemNotice result={services} locale={locale} />;
  if (!board.ok) return <ProblemNotice result={board} locale={locale} />;
  if (!board.data.canOrder) return <ProblemNotice result={{ status: 403 }} locale={locale} />;
  const base = `/${locale}/c/${companyId}`;
  return (
    <>
      <PageHeader
        title={t('wash.new')}
        back={{ href: `${base}/car-wash?branch=${branchId}`, label: t('wash.board') }}
      >
        {t('wash.newHelp')}
      </PageHeader>
      <BranchPicker branches={list} branchId={branchId} locale={locale} />
      <p className="mb-3 text-sm">
        <Link href={`${base}/customers`} className="text-[var(--color-primary)] underline">
          {t('wash.newCustomer')}
        </Link>
      </p>
      <Card>
        <WashOrderForm
          key={branchId}
          action={createWashOrderAction.bind(null, locale, companyId, branchId)}
          locale={locale}
          idempotencyKey={randomUUID()}
          currency={services.data.currency}
          vehicleId={sp.vehicle}
          cars={vehicles.data.map((v) => ({
            id: v.id,
            plate: v.plate,
            title: `${v.make} ${v.model}`,
            owner: v.customerName,
          }))}
          services={services.data.services
            .filter((s) => s.active)
            .map((s) => ({ id: s.id, label: localName(s, locale), kind: s.kind, prices: s.prices }))}
          staff={board.data.staff}
          stations={board.data.stations
            .filter((s) => s.active && !s.orderNumber)
            .map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))}
        />
      </Card>
    </>
  );
}
