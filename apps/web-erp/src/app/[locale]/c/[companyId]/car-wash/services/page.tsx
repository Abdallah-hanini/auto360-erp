import { unwrap, type WashService, type WashServiceList } from '@erp/api-client';
import { createTranslator, groupDigits, isLocale, type Locale, type MessageKey } from '@erp/localization';
import { WASH_SERVICE_KINDS, WASH_SHEET_ROWS, WASH_VEHICLE_CLASSES } from '@erp/validation';
import { notFound } from 'next/navigation';
import { WashServiceMaterials } from '@/components/carwash/WashMaterials';
import { WashTabs } from '@/components/carwash/WashTabs';
import { ProblemNotice } from '@/components/ProblemNotice';
import { Badge, buttonSecondary, Card, fieldLabel, inputClass, Ltr, PageHeader } from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany, localName } from '@/lib/context';
import { fill } from '@/lib/notifications';
import { saveWashServiceAction } from '../../wash-actions';

/** What the car wash sells, with its price for each vehicle type. */
export default async function WashServicesPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string }>;
}) {
  const { locale, companyId } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const res = await attempt(async () =>
    unwrap(
      await ctx.data.api.GET('/api/v1/companies/{companyId}/wash-services', {
        params: { path: { companyId } },
      }),
    ),
  );
  const rules = await attempt(async () =>
    unwrap(
      await ctx.data.api.GET('/api/v1/companies/{companyId}/wash-materials', {
        params: { path: { companyId } },
      }),
    ),
  );
  return (
    <>
      <WashTabs
        locale={locale}
        companyId={companyId}
        active="services"
        manage={ctx.data.can('carwash.setup.manage')}
      />
      <PageHeader title={t('wash.services')}>{t('wash.servicesHelp')}</PageHeader>
      {!res.ok ? (
        <ProblemNotice result={res} locale={locale} />
      ) : (
        <div className="flex flex-col gap-4">
          {res.data.services.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{t('wash.noServices')}</p>
          ) : (
            <ul className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
              {res.data.services.map((s) => (
                <li
                  key={s.id}
                  data-service={s.code}
                  className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-semibold">
                      {localName(s, locale)}{' '}
                      <span className="text-xs text-[var(--color-text-muted)]">
                        <Ltr>{s.code}</Ltr>
                      </span>
                    </h2>
                    <Badge tone={s.active ? 'info' : 'neutral'}>
                      {s.active ? t(`wash.serviceKind.${s.kind}` as MessageKey) : t('wash.inactive')}
                    </Badge>
                  </div>
                  <dl className="mt-2 text-sm">
                    {s.prices.map((p) => (
                      <div key={p.vehicleClass} className="flex justify-between gap-3">
                        <dt>{t(`wash.class.${p.vehicleClass}` as MessageKey)}</dt>
                        <dd>
                          <Ltr>
                            {groupDigits(p.price)} {res.data.currency}
                          </Ltr>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {rules.ok ? (
                    <WashServiceMaterials
                      rules={rules.data}
                      serviceId={s.id}
                      code={s.code}
                      locale={locale}
                      companyId={companyId}
                    />
                  ) : null}
                  {res.data.canManage ? (
                    <details className="mt-3">
                      <summary className="cursor-pointer py-2 text-sm font-medium text-[var(--color-primary)]">
                        {t('wash.saveService')}
                      </summary>
                      <ServiceForm service={s} list={res.data} locale={locale} companyId={companyId} />
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {res.data.canManage ? (
            <Card title={t('wash.addService')} id="add-service">
              <ServiceForm list={res.data} locale={locale} companyId={companyId} />
            </Card>
          ) : null}
        </div>
      )}
    </>
  );
}

function ServiceForm({
  service,
  list,
  locale,
  companyId,
}: {
  service?: WashService;
  list: WashServiceList;
  locale: Locale;
  companyId: string;
}) {
  const t = createTranslator(locale);
  const parts = list.services.filter((x) => x.kind !== 'package');
  const submit = service ? t('wash.saveService') : t('wash.addService');
  return (
    <InlineForm
      // A saved change reloads the form with the new version and values.
      key={service ? `${service.id}-${service.version}` : `new-${list.services.length}`}
      action={saveWashServiceAction.bind(null, locale, companyId, service?.id ?? '')}
      locale={locale}
      submitLabel={submit}
      submitClassName={service ? buttonSecondary : undefined}
      ariaLabel={service ? `${submit} ${service.code}` : submit}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
    >
      {service ? (
        <>
          <input type="hidden" name="version" value={service.version} />
          <label className={fieldLabel}>
            {t('common.status')}
            <select name="active" defaultValue={String(service.active)} className={inputClass}>
              <option value="true">{t('wash.active')}</option>
              <option value="false">{t('wash.inactive')}</option>
            </select>
          </label>
        </>
      ) : (
        <>
          <label className={fieldLabel}>
            {t('wash.code')}
            <input name="code" maxLength={20} dir="ltr" className={inputClass} />
          </label>
          <label className={fieldLabel}>
            {t('wash.serviceKind')}
            <select name="kind" defaultValue="wash" className={inputClass}>
              {WASH_SERVICE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`wash.serviceKind.${k}` as MessageKey)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label className={fieldLabel}>
        {t('wash.serviceName')}
        <input name="name" maxLength={100} defaultValue={service?.name} className={inputClass} />
      </label>
      <label className={fieldLabel}>
        {t('wash.serviceNameAr')}
        <input
          name="nameAr"
          maxLength={100}
          dir="rtl"
          defaultValue={service?.nameAr ?? ''}
          className={inputClass}
        />
      </label>
      <label className={fieldLabel}>
        {t('wash.minutes')}
        <input
          name="durationMinutes"
          type="number"
          min={1}
          max={1440}
          defaultValue={service?.durationMinutes ?? 20}
          dir="ltr"
          className={inputClass}
        />
      </label>
      <label className={fieldLabel}>
        {t('wash.sheetRow')}
        <select name="sheetRow" defaultValue={service?.sheetRow ?? ''} className={inputClass}>
          <option value="">{t('wash.sheetRow.other')}</option>
          {WASH_SHEET_ROWS.map((r) => (
            <option key={r} value={r}>
              {t(`wash.sheetRow.${r}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>
      {WASH_VEHICLE_CLASSES.map((c) => (
        <label key={c} className={fieldLabel}>
          {fill(t('wash.priceFor'), { class: t(`wash.class.${c}` as MessageKey) })}
          <input
            name={`price_${c}`}
            inputMode="decimal"
            dir="ltr"
            defaultValue={service?.prices.find((p) => p.vehicleClass === c)?.price ?? ''}
            className={inputClass}
          />
        </label>
      ))}
      {parts.length && (!service || service.kind === 'package') ? (
        <fieldset className="sm:col-span-2">
          <legend className="mb-1 text-[13px] font-medium">{t('wash.includes')}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {parts.map((p) => (
              <label key={p.id} className="flex min-h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name={`include:${p.id}`}
                  defaultChecked={service?.includes.includes(p.id)}
                  className="size-5"
                />
                {localName(p, locale)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
    </InlineForm>
  );
}
