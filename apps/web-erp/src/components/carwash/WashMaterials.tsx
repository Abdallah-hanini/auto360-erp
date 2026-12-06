import type { WashMaterials, WashRules } from '@erp/api-client';
import { createTranslator, groupDigits, type Locale, type MessageKey } from '@erp/localization';
import 'server-only';
import { issueWashMaterialsAction, saveWashRulesAction } from '@/app/[locale]/c/[companyId]/wash-actions';
import { localName } from '@/lib/context';
import { fill } from '@/lib/notifications';
import { Badge, buttonSecondary, Card, fieldLabel, inputClass, Ltr } from '../ui';
import { InlineForm } from '../workshop/InlineForm';
import { Money } from './shared';

const amount = (q: string) => groupDigits(q.replace(/\.?0+$/, ''));

/** The consumables of one order: what it uses and whether it has left stock. */
export function WashMaterialsCard({
  data,
  locale,
  companyId,
  orderId,
}: {
  data: WashMaterials;
  locale: Locale;
  companyId: string;
  orderId: string;
}) {
  const t = createTranslator(locale);
  if (!data.materials.length) return null;
  return (
    <Card title={t('wash.materials')} id="materials">
      <div className="flex flex-col gap-3 text-sm">
        <ul className="flex flex-col divide-y divide-[var(--color-border)]">
          {data.materials.map((m) => (
            <li key={m.sku} data-material={m.sku} className="flex flex-wrap justify-between gap-2 py-2">
              <span>
                {localName(m, locale)} · <Ltr>{`${amount(m.quantity)} ${m.unit}`}</Ltr>
                {m.movementNumber ? (
                  <span className="block text-xs text-[var(--color-text-muted)]">
                    <Ltr>{m.movementNumber}</Ltr>
                  </span>
                ) : null}
                {m.status === 'pending' && m.problem ? (
                  <span className="block text-xs">{t(`wash.material.${m.problem}` as MessageKey)}</span>
                ) : null}
              </span>
              <span className="flex items-center gap-2">
                {m.cost ? <Money value={m.cost} currency={data.currency} /> : null}
                <Badge
                  tone={m.status === 'issued' ? 'success' : m.status === 'pending' ? 'warning' : 'neutral'}
                >
                  {t(`wash.material.${m.status}` as MessageKey)}
                </Badge>
              </span>
            </li>
          ))}
        </ul>
        {data.totalCost ? (
          <p className="flex justify-between gap-3 font-semibold" data-material-total>
            <span>{t('wash.materialCost')}</span>
            <Money value={data.totalCost} currency={data.currency} />
          </p>
        ) : null}
        {data.canIssue ? (
          <InlineForm
            action={issueWashMaterialsAction.bind(null, locale, companyId, orderId)}
            locale={locale}
            submitLabel={t('wash.recordMaterials')}
            submitClassName={`${buttonSecondary} min-h-11`}
            ariaLabel={t('wash.recordMaterials')}
          >
            {null}
          </InlineForm>
        ) : null}
      </div>
    </Card>
  );
}

/** What one service uses, and the form to change it. */
export function WashServiceMaterials({
  rules,
  serviceId,
  code,
  locale,
  companyId,
}: {
  rules: WashRules;
  serviceId: string;
  code: string;
  locale: Locale;
  companyId: string;
}) {
  const t = createTranslator(locale);
  const service = rules.services.find((s) => s.serviceId === serviceId);
  if (!service) return null;
  const free = rules.parts.filter((p) => !service.materials.some((m) => m.sku === p.sku));
  return (
    <div className="mt-2 text-sm">
      {service.materials.length ? (
        <ul data-service-materials className="flex flex-col gap-1">
          {service.materials.map((m) => (
            <li key={m.sku} className="flex justify-between gap-3 text-[var(--color-text-muted)]">
              <span>{localName(m, locale)}</span>
              <Ltr>{`${amount(m.quantity)} ${m.unit}`}</Ltr>
            </li>
          ))}
        </ul>
      ) : null}
      {rules.canManage ? (
        <details className="mt-1">
          <summary className="cursor-pointer py-2 font-medium text-[var(--color-primary)]">
            {t('wash.materials')}
          </summary>
          {rules.parts.length === 0 ? <p>{t('wash.noParts')}</p> : null}
          <InlineForm
            key={service.version}
            action={saveWashRulesAction.bind(null, locale, companyId, serviceId)}
            locale={locale}
            submitLabel={t('wash.saveMaterials')}
            submitClassName={buttonSecondary}
            ariaLabel={`${t('wash.saveMaterials')} ${code}`}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            <input type="hidden" name="version" value={service.version} />
            {service.materials.map((m) => (
              <label key={m.sku} className={`${fieldLabel} sm:col-span-2`}>
                {fill(t('wash.quantityOf'), { part: localName(m, locale), unit: m.unit })}
                <input
                  name={`qty:${m.sku}`}
                  inputMode="decimal"
                  dir="ltr"
                  defaultValue={m.quantity.replace(/\.?0+$/, '')}
                  className={inputClass}
                />
              </label>
            ))}
            <label className={fieldLabel}>
              {t('wash.addPart')}
              <select name="newSku" defaultValue="" className={inputClass}>
                <option value="">—</option>
                {free.map((p) => (
                  <option
                    key={p.sku}
                    value={p.sku}
                  >{`${p.sku} · ${localName(p, locale)} (${p.unit})`}</option>
                ))}
              </select>
            </label>
            <label className={fieldLabel}>
              {t('wash.perWash')}
              <input name="newQty" inputMode="decimal" dir="ltr" className={inputClass} />
            </label>
          </InlineForm>
        </details>
      ) : null}
    </div>
  );
}
