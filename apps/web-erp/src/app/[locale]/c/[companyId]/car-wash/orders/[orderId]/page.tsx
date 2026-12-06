import { unwrap, type WashOrder } from '@erp/api-client';
import { createTranslator, formatDateTime, isLocale, type Locale, type MessageKey } from '@erp/localization';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Money, WashStatusBadge } from '@/components/carwash/shared';
import { WashBillingCard } from '@/components/carwash/WashBilling';
import { WashMaterialsCard } from '@/components/carwash/WashMaterials';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  buttonDanger,
  buttonGhost,
  buttonPrimary,
  buttonSecondary,
  Card,
  DescriptionList,
  fieldLabel,
  inputClass,
  Ltr,
  PageHeader,
  SplitLayout,
} from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { washActAction } from '../../../wash-actions';

const UUID = /^[0-9a-f-]{36}$/i;

/** One wash order: what was sold, where it stands, what happened, and what can be done now. */
export default async function WashOrderPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string; orderId: string }>;
}) {
  const { locale, companyId, orderId } = await params;
  if (!isLocale(locale) || !UUID.test(orderId)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, company } = ctx.data;
  const res = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/wash-orders/{orderId}', {
        params: { path: { companyId, orderId } },
      }),
    ),
  );
  if (!res.ok) {
    if (res.status === 404) notFound();
    return <ProblemNotice result={res} locale={locale} />;
  }
  const o = res.data;
  const money = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/wash-orders/{orderId}/billing', {
        params: { path: { companyId, orderId } },
      }),
    ),
  );
  const offers = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/wash-orders/{orderId}/offers', {
        params: { path: { companyId, orderId } },
      }),
    ),
  );
  const materials = await attempt(async () =>
    unwrap(
      await api.GET('/api/v1/companies/{companyId}/wash-orders/{orderId}/materials', {
        params: { path: { companyId, orderId } },
      }),
    ),
  );
  const base = `/${locale}/c/${companyId}`;
  const when = (iso: string) => formatDateTime(locale, iso, company.timezone);
  const lineName = (l: WashOrder['lines'][number]) => (locale === 'ar' && l.nameAr ? l.nameAr : l.name);
  return (
    <>
      <PageHeader
        title={o.number}
        eyebrow={t('wash.order')}
        back={{ href: `${base}/car-wash?branch=${o.branchId}`, label: t('wash.board') }}
        actions={
          <Link href={`${base}/car-wash/sheet?vehicle=${o.vehicleId}`} className={buttonGhost}>
            {t('wash.print')}
          </Link>
        }
      >
        <WashStatusBadge status={o.status} paused={o.paused} locale={locale} />
      </PageHeader>
      <SplitLayout
        main={
          <>
            {o.actions.length ? <Actions o={o} locale={locale} companyId={companyId} base={base} /> : null}
            <Card title={t('wash.lines')} id="lines">
              <ul className="flex flex-col divide-y divide-[var(--color-border)] text-sm">
                {o.lines.map((l) => (
                  <li key={l.name} data-wash-line className="flex justify-between gap-3 py-2">
                    <span>{lineName(l)}</span>
                    <Money value={l.price} currency={o.currency} />
                  </li>
                ))}
                <li className="flex justify-between gap-3 py-2 font-semibold" data-wash-total>
                  <span>{t('wash.total')}</span>
                  <Money value={o.total} currency={o.currency} />
                </li>
              </ul>
            </Card>
            {money.ok ? (
              <WashBillingCard
                data={money.data}
                offers={offers.ok ? offers.data : null}
                locale={locale}
                companyId={companyId}
                timeZone={company.timezone}
              />
            ) : (
              <ProblemNotice result={money} locale={locale} />
            )}
            {materials.ok ? (
              <WashMaterialsCard data={materials.data} locale={locale} companyId={companyId} orderId={o.id} />
            ) : (
              <ProblemNotice result={materials} locale={locale} />
            )}
            <Card title={t('wash.timeline')} id="timeline">
              <ol className="flex flex-col gap-3 text-sm">
                {o.events.map((e, i) => (
                  <li key={i} data-event={e.kind}>
                    <p className="font-medium">{t(`wash.event.${e.kind}` as MessageKey)}</p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      {e.actorName} · {when(e.at)}
                    </p>
                    {e.note ? <p>{e.note}</p> : null}
                  </li>
                ))}
              </ol>
            </Card>
          </>
        }
        side={
          <Card title={t('common.details')} id="details">
            <DescriptionList
              columns={1}
              items={[
                {
                  label: t('wash.vehicle'),
                  value: (
                    <Link href={`${base}/vehicles/${o.vehicleId}`} className="underline">
                      <Ltr>{o.plate}</Ltr> · {o.vehicleName}
                    </Link>
                  ),
                },
                { label: t('wash.class'), value: t(`wash.class.${o.vehicleClass}` as MessageKey) },
                {
                  label: t('job.customer'),
                  value: (
                    <>
                      {o.customerName} · <Ltr>{o.customerPhone}</Ltr>
                    </>
                  ),
                },
                { label: t('wash.station'), value: o.stationLabel ?? '—' },
                { label: t('wash.staff'), value: o.staffNames.join(', ') || '—' },
                { label: t('wash.qcRule'), value: t(`wash.qc.${o.qcMode}` as MessageKey) },
                { label: t('wash.created'), value: when(o.createdAt) },
                ...(o.notes ? [{ label: t('wash.notes'), value: o.notes }] : []),
                ...(o.releaseReason ? [{ label: t('wash.action.release'), value: o.releaseReason }] : []),
                ...(o.cancelReason ? [{ label: t('wash.status.cancelled'), value: o.cancelReason }] : []),
              ]}
            />
          </Card>
        }
      />
    </>
  );
}

function Actions({
  o,
  locale,
  companyId,
  base,
}: {
  o: WashOrder;
  locale: Locale;
  companyId: string;
  base: string;
}) {
  const t = createTranslator(locale);
  const back = `${base}/car-wash/orders/${o.id}`;
  const can = (a: string) => (o.actions as string[]).includes(a);
  const label = (a: string) => t(`wash.action.${a}` as MessageKey);
  const act = washActAction.bind(null, locale, companyId, o.id, back);
  const hidden = (a: string) => (
    <>
      <input type="hidden" name="action" value={a} />
      <input type="hidden" name="version" value={o.version} />
    </>
  );
  return (
    <Card title={t('wash.actions')} id="actions">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {['start', 'resume', 'finish', 'pass', 'collect', 'pause', 'unassign'].filter(can).map((a) => (
            <InlineForm
              key={a}
              action={act}
              locale={locale}
              submitLabel={label(a)}
              submitClassName={`${a === 'pause' || a === 'unassign' ? buttonSecondary : buttonPrimary} min-h-11`}
              ariaLabel={label(a)}
            >
              {hidden(a)}
            </InlineForm>
          ))}
        </div>
        {can('assign') ? (
          <InlineForm
            action={act}
            locale={locale}
            submitLabel={label('assign')}
            className="flex flex-col items-start gap-3"
            ariaLabel={label('assign')}
          >
            {hidden('assign')}
            <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
              <legend className="mb-1 text-[13px] font-medium">{t('wash.staff')}</legend>
              {o.staffOptions.map((s) => (
                <label key={s.id} className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={`staff:${s.id}`}
                    defaultChecked={o.staffIds.includes(s.id)}
                    className="size-5"
                  />
                  {s.name}
                </label>
              ))}
              {o.staffOptions.length === 0 ? <p className="text-sm">{t('wash.noStaff')}</p> : null}
            </fieldset>
            <label className={fieldLabel}>
              {t('wash.station')}
              <select name="stationId" defaultValue={o.stationId ?? 'auto'} className={`${inputClass} w-60`}>
                <option value="auto">{t('wash.stationChoice.auto')}</option>
                {o.stationOptions.map((s) => (
                  <option key={s.id} value={s.id}>{`${s.code} · ${s.name}`}</option>
                ))}
              </select>
            </label>
          </InlineForm>
        ) : null}
        {['fail', 'release', 'cancel'].filter(can).map((a) => (
          <InlineForm
            key={a}
            action={act}
            locale={locale}
            submitLabel={label(a)}
            submitClassName={`${a === 'release' ? buttonPrimary : buttonDanger} min-h-11`}
            ariaLabel={label(a)}
          >
            {hidden(a)}
            <label className={`${fieldLabel} min-w-60 flex-1`}>
              {t('wash.reason')}
              <input name="reason" maxLength={500} className={inputClass} />
            </label>
          </InlineForm>
        ))}
      </div>
    </Card>
  );
}
