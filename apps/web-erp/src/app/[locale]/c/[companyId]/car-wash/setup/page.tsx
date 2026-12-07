import { unwrap } from '@erp/api-client';
import { createTranslator, isLocale, type MessageKey } from '@erp/localization';
import { WASH_QC_MODES } from '@erp/validation';
import { notFound } from 'next/navigation';
import { BranchPicker, washBranches } from '@/components/carwash/shared';
import { WashTabs } from '@/components/carwash/WashTabs';
import { ProblemNotice } from '@/components/ProblemNotice';
import { buttonSecondary, Card, fieldLabel, inputClass, Ltr, PageHeader } from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import { createWashStationAction, saveWashSettingAction, updateWashStationAction } from '../../wash-actions';

/** A branch's wash stations and its quality check rule. */
export default async function WashSetupPage({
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
  if (res.ok && !res.data.canSetup) return <ProblemNotice result={{ status: 403 }} locale={locale} />;
  return (
    <>
      <WashTabs
        locale={locale}
        companyId={companyId}
        active="stations"
        manage={ctx.data.can('carwash.setup.manage')}
      />
      <PageHeader title={t('wash.tab.stations')} />
      <BranchPicker branches={list} branchId={branchId} locale={locale} />
      {!res.ok ? (
        <ProblemNotice result={res} locale={locale} />
      ) : (
        <div className="flex flex-col gap-4">
          <Card title={t('wash.stations')} id="stations">
            <ul className="mb-4 flex flex-col gap-3">
              {res.data.stations.map((s) => (
                <li key={s.id} data-setup={s.code}>
                  <InlineForm
                    key={s.version}
                    action={updateWashStationAction.bind(null, locale, companyId, branchId, s.id)}
                    locale={locale}
                    submitLabel={t('wash.editStation')}
                    submitClassName={buttonSecondary}
                    ariaLabel={`${t('wash.editStation')} ${s.code}`}
                  >
                    <input type="hidden" name="version" value={s.version} />
                    <span className="min-w-16 self-center font-semibold">
                      <Ltr>{s.code}</Ltr>
                    </span>
                    <label className={fieldLabel}>
                      {t('wash.stationName')}
                      <input
                        name="name"
                        defaultValue={s.name}
                        maxLength={60}
                        className={`${inputClass} w-48`}
                      />
                    </label>
                    <label className={fieldLabel}>
                      {t('common.status')}
                      <select name="active" defaultValue={String(s.active)} className={`${inputClass} w-36`}>
                        <option value="true">{t('wash.active')}</option>
                        <option value="false">{t('wash.inactive')}</option>
                      </select>
                    </label>
                  </InlineForm>
                </li>
              ))}
            </ul>
            <InlineForm
              key={res.data.stations.length}
              action={createWashStationAction.bind(null, locale, companyId, branchId)}
              locale={locale}
              submitLabel={t('wash.addStation')}
              ariaLabel={t('wash.addStation')}
            >
              <label className={fieldLabel}>
                {t('wash.code')}
                <input name="code" maxLength={10} dir="ltr" className={`${inputClass} w-28`} />
              </label>
              <label className={fieldLabel}>
                {t('wash.stationName')}
                <input name="name" maxLength={60} className={`${inputClass} w-48`} />
              </label>
            </InlineForm>
          </Card>
          <Card title={t('wash.qcRule')} id="quality">
            <p className="mb-3 text-sm text-[var(--color-text-muted)]">{t('wash.qcRuleHelp')}</p>
            <InlineForm
              key={`${branchId}-${res.data.settingVersion}`}
              action={saveWashSettingAction.bind(null, locale, companyId, branchId)}
              locale={locale}
              submitLabel={t('wash.saveRule')}
              ariaLabel={t('wash.saveRule')}
            >
              <input type="hidden" name="version" value={res.data.settingVersion} />
              <label className={`${fieldLabel} min-w-60`}>
                {t('wash.qcRule')}
                <select name="qcMode" defaultValue={res.data.qcMode} className={inputClass}>
                  {WASH_QC_MODES.map((m) => (
                    <option key={m} value={m}>
                      {t(`wash.qc.${m}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </label>
            </InlineForm>
          </Card>
        </div>
      )}
    </>
  );
}
