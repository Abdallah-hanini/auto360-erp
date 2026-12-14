'use client';

import type { InspectionReport } from '@erp/api-client';
import { createTranslator, type Locale, type MessageKey } from '@erp/localization';
import { useActionState, useEffect, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import type { FormState } from '@/lib/form-state';
import { FormError } from '../../forms';
import { buttonPrimary, buttonSecondary, fieldLabel, inputClass } from '../../ui';

const RATINGS = ['very_good', 'good', 'bad', 'not_available'] as const;
const PILL: Record<(typeof RATINGS)[number], string> = {
  very_good:
    'peer-checked:border-[var(--color-success-brand)] peer-checked:bg-[var(--color-success-bg)] peer-checked:text-[var(--color-success)]',
  good: 'peer-checked:border-[var(--color-warning-brand)] peer-checked:bg-[var(--color-warning-bg)] peer-checked:text-[var(--color-warning)]',
  bad: 'peer-checked:border-[var(--color-danger-brand)] peer-checked:bg-[var(--color-danger-bg)] peer-checked:text-[var(--color-danger)]',
  not_available:
    'peer-checked:border-[var(--color-border-strong)] peer-checked:bg-[var(--color-surface-muted)] peer-checked:text-[var(--color-text)]',
};
const pillBase =
  'inline-flex min-h-9 cursor-pointer items-center rounded-full border border-[var(--color-border)] px-3 text-[13px] font-medium select-none peer-focus-visible:shadow-[var(--shadow-focus)]';

function Buttons({ locale }: { locale: Locale }) {
  const t = createTranslator(locale);
  const { pending } = useFormStatus();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="submit" name="intent" value="save" className={buttonSecondary} disabled={pending}>
        {pending ? t('common.saving') : t('vir.save')}
      </button>
      <button
        type="submit"
        name="intent"
        value="complete"
        className={buttonPrimary}
        disabled={pending}
        onClick={(e) => {
          if (!window.confirm(`${t('vir.completeConfirmTitle')}\n${t('vir.completeConfirmBody')}`))
            e.preventDefault();
        }}
      >
        {t('vir.complete')}
      </button>
    </div>
  );
}

/**
 * Recording form for a draft report: per point a rating, ready-made findings, a note, and a paint
 * reading (panels) or a percentage. Plain fields, so it works without JavaScript; the server checks
 * every rule again and the body diagram beside it follows the ratings as they change.
 */
export function RecordForm({
  report,
  locale,
  formId,
  action,
}: {
  report: InspectionReport;
  locale: Locale;
  formId: string;
  action: (s: FormState, f: FormData) => Promise<FormState>;
}) {
  const t = createTranslator(locale);
  const [state, formAction] = useActionState(action, {} as FormState);
  const ref = useRef<HTMLFormElement>(null);
  const errors = state.fieldErrors ?? {};
  const pick = (x: { en: string; ar: string }) => (locale === 'ar' ? x.ar : x.en);
  useEffect(() => {
    const first = Object.keys(state.fieldErrors ?? {})[0];
    if (!first) return;
    const el = ref.current?.querySelector<HTMLElement>(`[name="${CSS.escape(first)}"]`);
    el?.closest('details')?.setAttribute('open', '');
    el?.focus();
  }, [state]);
  const pointError = (key: string) =>
    errors[`rating_${key}`] ?? errors[`finding_${key}`] ?? errors[`note_${key}`] ?? errors[`reading_${key}`];
  const missing = new Set(report.missing);

  return (
    <form
      ref={ref}
      id={formId}
      action={formAction}
      className="flex flex-col gap-4"
      aria-label={t('vir.title')}
    >
      <input type="hidden" name="version" value={report.version} />
      <FormError message={state.error ?? (Object.keys(errors).length ? t('vir.checkFields') : undefined)} />

      <fieldset className="grid grid-cols-1 gap-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="px-1 text-sm font-semibold">{t('vir.vehicle')}</legend>
        <label className={fieldLabel}>
          {t('vir.odometer')}
          <input
            name="odometer"
            inputMode="numeric"
            pattern="[0-9]*"
            dir="ltr"
            defaultValue={state.values?.odometer ?? report.odometer ?? ''}
            className={inputClass}
          />
        </label>
        {(['important', 'wear', 'other'] as const).map((k) => (
          <label key={k} className={fieldLabel}>
            {t(`vir.notes.${k}` as MessageKey)}
            <textarea
              name={`general_${k}`}
              rows={2}
              maxLength={2000}
              defaultValue={state.values?.[`general_${k}`] ?? report.notes[k] ?? ''}
              className={`${inputClass} min-h-16 py-2`}
            />
          </label>
        ))}
      </fieldset>

      {report.sections.map((s) => {
        const rated = s.points.filter((p) => p.rating).length;
        return (
          <details
            key={s.key}
            id={`sec-${s.key}`}
            open
            className="scroll-mt-36 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card)]"
          >
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
              <span className="text-[15px] font-semibold">{pick(s)}</span>
              <span className="text-xs text-[var(--color-text-muted)]">
                {t('vir.progress')} {rated} {t('vir.of')} {s.points.length}
              </span>
            </summary>
            <div className="border-t border-[var(--color-border)] px-4 pb-4 sm:px-6">
              <ul className="divide-y divide-[var(--color-border)]">
                {s.points.map((p) => {
                  const err = pointError(p.key);
                  const ticked = new Set(p.findings.map((f) => f.key));
                  const labelId = `lbl-${p.key}`;
                  return (
                    <li
                      key={p.key}
                      id={`pt-${p.key}`}
                      data-point={p.key}
                      className="flex scroll-mt-36 flex-col gap-2 py-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span id={labelId} className="text-sm font-medium">
                          {pick(p)}
                          {missing.has(p.key) ? (
                            <span className="ms-2 text-xs font-normal text-[var(--color-text-muted)]">
                              · {t('vir.rating.none')}
                            </span>
                          ) : null}
                        </span>
                        {p.kind !== 'check' ? (
                          <label className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
                            {p.kind === 'panel' ? t('vir.paint') : t('vir.percent')}
                            <input
                              name={`reading_${p.key}`}
                              inputMode="numeric"
                              pattern="[0-9]*"
                              dir="ltr"
                              defaultValue={p.reading ?? ''}
                              aria-label={`${pick(p)}: ${p.kind === 'panel' ? t('vir.paint') : t('vir.percent')}`}
                              className={`${inputClass} w-24`}
                            />
                          </label>
                        ) : null}
                      </div>
                      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
                        {RATINGS.map((r) => (
                          <label key={r}>
                            <input
                              type="radio"
                              name={`rating_${p.key}`}
                              value={r}
                              defaultChecked={p.rating === r}
                              className="peer sr-only"
                            />
                            <span className={`${pillBase} ${PILL[r]}`}>
                              {t(`vir.rating.${r}` as MessageKey)}
                            </span>
                          </label>
                        ))}
                      </div>
                      {p.options.length ? (
                        <fieldset className="flex flex-wrap gap-1.5">
                          <legend className="sr-only">
                            {t('vir.findings')}: {pick(p)}
                          </legend>
                          {p.options.map((f) => (
                            <label key={f.key}>
                              <input
                                type="checkbox"
                                name={`finding_${p.key}`}
                                value={f.key}
                                defaultChecked={ticked.has(f.key)}
                                className="peer sr-only"
                              />
                              <span
                                className={`${pillBase} min-h-8 px-2.5 text-xs font-normal peer-checked:border-[var(--color-primary)] peer-checked:bg-[var(--color-info-bg)] peer-checked:text-[var(--color-text)]`}
                              >
                                {pick(f)}
                              </span>
                            </label>
                          ))}
                        </fieldset>
                      ) : null}
                      <input
                        name={`note_${p.key}`}
                        defaultValue={p.note ?? ''}
                        maxLength={500}
                        placeholder={t('vir.note')}
                        aria-label={`${t('vir.note')}: ${pick(p)}`}
                        className={inputClass}
                      />
                      {err ? (
                        <p role="alert" className="text-sm text-[var(--color-danger)]">
                          {err}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <label className={`${fieldLabel} mt-2`}>
                {t('vir.sectionNote')}
                <textarea
                  name={`section_${s.key}`}
                  rows={2}
                  maxLength={1000}
                  defaultValue={s.note ?? ''}
                  className={`${inputClass} min-h-16 py-2`}
                />
              </label>
            </div>
          </details>
        );
      })}

      <div className="sticky bottom-0 z-10 flex flex-col gap-2 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3 shadow-[var(--shadow-raised)] sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[var(--color-text-muted)]">{t('vir.completeHelp')}</p>
        <Buttons locale={locale} />
      </div>
    </form>
  );
}
