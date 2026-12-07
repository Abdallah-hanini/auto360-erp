'use client';

import { createTranslator, groupDigits, type Locale, type MessageKey } from '@erp/localization';
import { WASH_VEHICLE_CLASSES, type WashVehicleClass } from '@erp/validation';
import { startTransition, useActionState, useMemo, useState } from 'react';
import type { FormState } from '@/lib/form-state';
import { FormError } from '../forms';
import { buttonPrimary, buttonSecondary, inputClass, Ltr } from '../ui';

export interface WashServiceChoice {
  id: string;
  label: string;
  kind: string;
  prices: { vehicleClass: string; price: string }[];
}
export interface WashCarChoice {
  id: string;
  plate: string;
  title: string;
  owner: string;
}

const cents = (price: string) => Math.round(Number(price) * 100);

/** The price class a car usually washes as; the person can change it on the next step. */
export function guessWashClass(title: string): WashVehicleClass {
  const m = title.toLowerCase();
  if (/hilux|f-150|ranger|navara|d-max|silverado|l200|truck/.test(m)) return 'truck';
  if (/patrol|land cruiser|tahoe|suburban|escalade|armada|lx|expedition/.test(m)) return 'suv_big';
  if (/sportage|rav4|cr-v|tucson|x-trail|rogue|seltos|sorento|santa|cx-5|outlander|prado|fortuner/.test(m))
    return 'suv_small';
  return 'saloon';
}

const STEPS = ['car', 'services', 'crew', 'review'] as const;
const PAGE = 12;
const tile = (on: boolean) =>
  `flex min-h-12 w-full items-center gap-3 rounded-[var(--radius-control)] border px-3 py-2 text-start transition-colors ${
    on
      ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/10 ring-1 ring-[var(--color-primary)]'
      : 'border-[var(--color-border)] hover:bg-[var(--color-surface-muted)]'
  }`;
const tick = (on: boolean) =>
  `grid size-5 shrink-0 place-items-center rounded-full border text-[11px] ${
    on
      ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]'
      : 'border-[var(--color-border-strong)]'
  }`;

/**
 * Taking a car in as four short steps, all by choosing: the car, the washes, who washes it and where,
 * then a check. The fields the server reads are written as hidden inputs, so the form stays the one
 * it was; the total shown is a preview, the server prices the order from the catalog.
 */
export function WashOrderForm({
  action,
  locale,
  idempotencyKey,
  currency,
  cars,
  services,
  staff,
  stations,
  vehicleId,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  locale: Locale;
  idempotencyKey: string;
  currency: string;
  cars: WashCarChoice[];
  services: WashServiceChoice[];
  staff: { id: string; name: string }[];
  stations: { value: string; label: string }[];
  vehicleId?: string;
}) {
  const t = createTranslator(locale);
  const [state, submit, pending] = useActionState(action, {} as FormState);
  const start = cars.find((c) => c.id === vehicleId);
  const [step, setStep] = useState(start ? 1 : 0);
  const [carId, setCarId] = useState(start?.id ?? '');
  const [vehicleClass, setClass] = useState<WashVehicleClass>(start ? guessWashClass(start.title) : 'saloon');
  const [chosen, setChosen] = useState<string[]>([]);
  const [crew, setCrew] = useState<string[]>([]);
  const [station, setStation] = useState('');
  const [notes, setNotes] = useState('');
  const [noting, setNoting] = useState(false);
  const [find, setFind] = useState('');
  const [shown, setShown] = useState(PAGE);

  const car = cars.find((c) => c.id === carId);
  const matches = useMemo(() => {
    const q = find.trim().toLowerCase();
    return q ? cars.filter((c) => `${c.plate} ${c.title} ${c.owner}`.toLowerCase().includes(q)) : cars;
  }, [cars, find]);
  const offered = services.flatMap((s) => {
    const price = s.prices.find((p) => p.vehicleClass === vehicleClass)?.price;
    return price === undefined ? [] : [{ ...s, price }];
  });
  const picked = offered.filter((s) => chosen.includes(s.id));
  const total = picked.reduce((sum, s) => sum + cents(s.price), 0);
  const money = (c: number) => `${groupDigits((c / 100).toFixed(2))} ${currency}`;
  const firstError = state.fieldErrors ? Object.values(state.fieldErrors)[0] : undefined;
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  const ready = [!!car, picked.length > 0, true, true];
  const last = step === STEPS.length - 1;

  const choose = (c: WashCarChoice) => {
    setCarId(c.id);
    setClass(guessWashClass(c.title));
    setChosen([]);
  };
  const pickCrew = (id: string) => {
    const next = toggle(crew, id);
    setCrew(next);
    // Somebody is washing, so the natural next thing is a free station.
    if (next.length && station === '') setStation('auto');
    if (!next.length) setStation('');
  };
  const stationLabel =
    station === ''
      ? t('wash.stationChoice.wait')
      : station === 'auto'
        ? t('wash.stationChoice.auto')
        : (stations.find((s) => s.value === station)?.label ?? '');

  return (
    <form
      aria-label={t('wash.new')}
      className="flex flex-col gap-5"
      noValidate
      // Submitted by hand so a refused order keeps everything that was chosen.
      onSubmit={(e) => {
        e.preventDefault();
        if (!last) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => submit(data));
      }}
    >
      <FormError message={state.error ?? firstError} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="vehicleId" value={carId} />
      <input type="hidden" name="vehicleClass" value={vehicleClass} />
      <input type="hidden" name="stationId" value={station} />
      <input type="hidden" name="notes" value={notes} />
      {picked.map((s) => (
        <input key={s.id} type="hidden" name={`service:${s.id}`} value="on" />
      ))}
      {crew.map((id) => (
        <input key={id} type="hidden" name={`staff:${id}`} value="on" />
      ))}

      <nav aria-label={t('wash.wizard.steps')}>
        <ol className="flex items-center gap-2 text-sm">
          {STEPS.map((k, i) => {
            const done = i < step;
            const canGo = i < step || (i > step && ready.slice(0, i).every(Boolean));
            return (
              <li
                key={k}
                className="flex min-w-0 flex-1 items-center gap-2"
                aria-current={i === step ? 'step' : undefined}
              >
                <button
                  type="button"
                  disabled={!canGo && i !== step}
                  onClick={() => setStep(i)}
                  data-step={k}
                  className={`flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-control)] px-2 text-start ${
                    i === step ? 'font-semibold' : 'text-[var(--color-text-muted)]'
                  }`}
                >
                  <span className={tick(done || i === step)}>{done ? '✓' : i + 1}</span>
                  <span className={`truncate ${i === step ? '' : 'max-sm:hidden'}`}>
                    {t(`wash.step.${k}` as MessageKey)}
                  </span>
                </button>
                {i < STEPS.length - 1 ? (
                  <span
                    aria-hidden
                    className="h-px w-4 shrink-0 bg-[var(--color-border-strong)] max-sm:w-2"
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          {t('wash.wizard.stepOf')
            .replace('{n}', String(step + 1))
            .replace('{total}', String(STEPS.length))}
        </p>
      </nav>

      {step === 0 ? (
        <section aria-label={t('wash.step.car')} className="flex flex-col gap-3">
          <input
            type="search"
            className={inputClass}
            value={find}
            placeholder={t('wash.wizard.find')}
            aria-label={t('wash.wizard.find')}
            onChange={(e) => {
              setFind(e.target.value);
              setShown(PAGE);
            }}
          />
          {matches.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{t('wash.wizard.noCar')}</p>
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {matches.slice(0, shown).map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-pressed={c.id === carId}
                    data-car={c.plate}
                    className={tile(c.id === carId)}
                    onClick={() => choose(c)}
                  >
                    <span className={tick(c.id === carId)}>{c.id === carId ? '✓' : ''}</span>
                    <span className="min-w-0 flex-1">
                      <Ltr className="block text-base font-semibold">{c.plate}</Ltr>
                      <span className="block truncate text-xs text-[var(--color-text-muted)]">
                        {c.title} · {c.owner}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {matches.length > shown ? (
            <button
              type="button"
              className={`${buttonSecondary} min-h-11`}
              onClick={() => setShown((n) => n + PAGE)}
            >
              {t('wash.wizard.more')} ({matches.length - shown})
            </button>
          ) : null}
        </section>
      ) : null}

      {step === 1 ? (
        <section aria-label={t('wash.step.services')} className="flex flex-col gap-5">
          <p className="text-sm">
            <span className="text-[var(--color-text-muted)]">{t('wash.vehicle')}: </span>
            <Ltr className="font-semibold">{car?.plate}</Ltr> {car?.title}
          </p>
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">{t('wash.class')}</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {WASH_VEHICLE_CLASSES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={vehicleClass === c}
                  className={tile(vehicleClass === c)}
                  onClick={() => {
                    setClass(c);
                    setChosen([]);
                  }}
                >
                  <span className={tick(vehicleClass === c)}>{vehicleClass === c ? '✓' : ''}</span>
                  {t(`wash.class.${c}` as MessageKey)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">{t('wash.chooseServices')}</legend>
            {offered.length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)]">{t('wash.notOffered')}</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {offered.map((s) => {
                  const on = chosen.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={on}
                      data-service={s.label}
                      className={tile(on)}
                      onClick={() => setChosen((now) => toggle(now, s.id))}
                    >
                      <span className={tick(on)}>{on ? '✓' : ''}</span>
                      <span className="min-w-0 flex-1">
                        {s.label}
                        <span className="block text-xs text-[var(--color-text-muted)]">
                          {t(`wash.serviceKind.${s.kind}` as MessageKey)}
                        </span>
                      </span>
                      <Ltr className="font-semibold">{groupDigits(s.price)}</Ltr>
                    </button>
                  );
                })}
              </div>
            )}
          </fieldset>
        </section>
      ) : null}

      {step === 2 ? (
        <section aria-label={t('wash.step.crew')} className="flex flex-col gap-5">
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">{t('wash.staff')}</legend>
            {staff.length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)]">{t('wash.noStaff')}</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {staff.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={crew.includes(s.id)}
                    data-washer={s.name}
                    className={tile(crew.includes(s.id))}
                    onClick={() => pickCrew(s.id)}
                  >
                    <span className={tick(crew.includes(s.id))}>{crew.includes(s.id) ? '✓' : ''}</span>
                    {s.name}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-2 text-xs text-[var(--color-text-muted)]">{t('wash.wizard.crewHelp')}</p>
          </fieldset>
          {crew.length ? (
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium">{t('wash.station')}</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  { value: 'auto', label: t('wash.stationChoice.auto') },
                  ...stations,
                  { value: '', label: t('wash.stationChoice.wait') },
                ].map((s) => (
                  <button
                    key={s.value || 'wait'}
                    type="button"
                    aria-pressed={station === s.value}
                    data-station={s.value || 'wait'}
                    className={tile(station === s.value)}
                    onClick={() => setStation(s.value)}
                  >
                    <span className={tick(station === s.value)}>{station === s.value ? '✓' : ''}</span>
                    {s.label}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          {noting ? (
            <label className="flex flex-col gap-1.5 text-[13px] font-medium">
              {t('wash.notes')}
              <textarea
                rows={2}
                maxLength={500}
                className={inputClass}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          ) : (
            <button
              type="button"
              className={`${buttonSecondary} min-h-11 self-start`}
              onClick={() => setNoting(true)}
            >
              {t('wash.wizard.addNote')}
            </button>
          )}
        </section>
      ) : null}

      {step === 3 ? (
        <section aria-label={t('wash.step.review')} className="flex flex-col gap-4">
          <p className="text-sm text-[var(--color-text-muted)]">{t('wash.wizard.reviewHelp')}</p>
          <dl className="grid grid-cols-1 gap-3 rounded-[var(--radius-control)] border border-[var(--color-border)] p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[var(--color-text-muted)]">{t('wash.vehicle')}</dt>
              <dd>
                <Ltr className="font-semibold">{car?.plate}</Ltr> · {car?.title}
                <span className="block text-xs text-[var(--color-text-muted)]">{car?.owner}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-text-muted)]">{t('wash.class')}</dt>
              <dd>{t(`wash.class.${vehicleClass}` as MessageKey)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-text-muted)]">{t('wash.staff')}</dt>
              <dd>
                {crew.length
                  ? staff
                      .filter((s) => crew.includes(s.id))
                      .map((s) => s.name)
                      .join('، ')
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-text-muted)]">{t('wash.station')}</dt>
              <dd>{stationLabel}</dd>
            </div>
            {notes ? (
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--color-text-muted)]">{t('wash.notes')}</dt>
                <dd>{notes}</dd>
              </div>
            ) : null}
          </dl>
          <ul className="divide-y divide-[var(--color-border)] rounded-[var(--radius-control)] border border-[var(--color-border)] text-sm">
            {picked.map((s) => (
              <li key={s.id} className="flex justify-between gap-3 px-4 py-2.5">
                <span>{s.label}</span>
                <Ltr>{groupDigits(s.price)}</Ltr>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 border-t border-[var(--color-border)] bg-[var(--color-surface)] px-1 py-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <p className="me-auto flex items-baseline gap-2 text-base font-semibold" data-wash-total>
          <span className="text-sm font-medium text-[var(--color-text-muted)]">{t('wash.total')}</span>
          <Ltr>{money(total)}</Ltr>
        </p>
        {step > 0 ? (
          <button type="button" className={`${buttonSecondary} min-h-11`} onClick={() => setStep(step - 1)}>
            {t('wash.wizard.back')}
          </button>
        ) : null}
        {last ? (
          <button key="create" type="submit" className={`${buttonPrimary} min-h-11`} disabled={pending}>
            {pending ? t('common.saving') : t('wash.create')}
          </button>
        ) : (
          <button
            key="next"
            type="button"
            className={`${buttonPrimary} min-h-11`}
            disabled={!ready[step]}
            onClick={() => setStep(step + 1)}
          >
            {t('wash.wizard.next')}
          </button>
        )}
      </div>
      {!last && !ready[step] ? (
        <p className="-mt-3 text-xs text-[var(--color-text-muted)]" role="status">
          {step === 0 ? t('wash.wizard.pickCar') : t('wash.wizard.pickService')}
        </p>
      ) : null}
    </form>
  );
}
