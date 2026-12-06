'use client';

import { createTranslator, groupDigits, type Locale, type MessageKey } from '@erp/localization';
import { WASH_VEHICLE_CLASSES, type WashVehicleClass } from '@erp/validation';
import { startTransition, useActionState, useState } from 'react';
import type { FormState } from '@/lib/form-state';
import { FormError } from '../forms';
import { SearchSelect } from '../SearchSelect';
import { buttonPrimary, fieldLabel, inputClass, Ltr } from '../ui';

export interface WashServiceChoice {
  id: string;
  label: string;
  kind: string;
  prices: { vehicleClass: string; price: string }[];
}

const cents = (price: string) => Math.round(Number(price) * 100);
const box = 'size-5 shrink-0 accent-[var(--color-primary)]';
const row =
  'flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] border border-[var(--color-border)] px-3 py-2';

/**
 * Taking a car in: car, vehicle type, services, who washes it and where. The total shown is a
 * preview; the server prices the order from the catalog.
 */
export function WashOrderForm({
  action,
  locale,
  idempotencyKey,
  currency,
  vehicles,
  services,
  staff,
  stations,
  vehicleId,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  locale: Locale;
  idempotencyKey: string;
  currency: string;
  vehicles: { value: string; label: string }[];
  services: WashServiceChoice[];
  staff: { id: string; name: string }[];
  stations: { value: string; label: string }[];
  vehicleId?: string;
}) {
  const t = createTranslator(locale);
  const [state, submit, pending] = useActionState(action, {} as FormState);
  const [vehicle, setVehicle] = useState(vehicleId ?? '');
  const [vehicleClass, setClass] = useState<WashVehicleClass>('saloon');
  const [chosen, setChosen] = useState<string[]>([]);
  const offered = services.flatMap((s) => {
    const price = s.prices.find((p) => p.vehicleClass === vehicleClass)?.price;
    return price === undefined ? [] : [{ ...s, price }];
  });
  const total = offered.filter((s) => chosen.includes(s.id)).reduce((sum, s) => sum + cents(s.price), 0);
  const firstError = state.fieldErrors ? Object.values(state.fieldErrors)[0] : undefined;
  return (
    <form
      aria-label={t('wash.new')}
      className="flex flex-col gap-5"
      noValidate
      // Submitted by hand so a refused order keeps everything that was chosen.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => submit(data));
      }}
    >
      <FormError message={state.error ?? firstError} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <label className={fieldLabel}>
        {t('wash.vehicle')}
        <SearchSelect
          name="vehicleId"
          locale={locale}
          className={inputClass}
          value={vehicle}
          onValueChange={setVehicle}
          options={[{ value: '', label: t('wash.chooseVehicle') }, ...vehicles]}
        />
      </label>

      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">{t('wash.class')}</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {WASH_VEHICLE_CLASSES.map((c) => (
            <label key={c} className={row}>
              <input
                type="radio"
                name="vehicleClass"
                value={c}
                className={box}
                checked={vehicleClass === c}
                onChange={() => {
                  setClass(c);
                  setChosen([]);
                }}
              />
              {t(`wash.class.${c}` as MessageKey)}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">{t('wash.chooseServices')}</legend>
        {offered.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">{t('wash.notOffered')}</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {offered.map((s) => (
              <label key={s.id} className={row}>
                <input
                  type="checkbox"
                  name={`service:${s.id}`}
                  className={box}
                  checked={chosen.includes(s.id)}
                  onChange={(e) =>
                    setChosen((now) => (e.target.checked ? [...now, s.id] : now.filter((x) => x !== s.id)))
                  }
                />
                <span className="flex-1">
                  {s.label}
                  <span className="block text-xs text-[var(--color-text-muted)]">
                    {t(`wash.serviceKind.${s.kind}` as MessageKey)}
                  </span>
                </span>
                <Ltr>{groupDigits(s.price)}</Ltr>
              </label>
            ))}
          </div>
        )}
        <p className="mt-3 flex justify-between text-base font-semibold" data-wash-total>
          <span>{t('wash.total')}</span>
          <Ltr>
            {groupDigits((total / 100).toFixed(2))} {currency}
          </Ltr>
        </p>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">{t('wash.staff')}</legend>
        {staff.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">{t('wash.noStaff')}</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {staff.map((s) => (
              <label key={s.id} className={row}>
                <input type="checkbox" name={`staff:${s.id}`} className={box} />
                {s.name}
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <label className={fieldLabel}>
        {t('wash.station')}
        <select name="stationId" className={inputClass} defaultValue="">
          <option value="">{t('wash.stationChoice.wait')}</option>
          <option value="auto">{t('wash.stationChoice.auto')}</option>
          {stations.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label className={fieldLabel}>
        {t('wash.notes')}
        <textarea name="notes" rows={2} maxLength={500} className={inputClass} />
      </label>
      <div>
        <button type="submit" className={`${buttonPrimary} min-h-11`} disabled={pending}>
          {pending ? t('common.saving') : t('wash.create')}
        </button>
      </div>
    </form>
  );
}
