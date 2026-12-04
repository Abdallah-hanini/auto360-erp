'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition, type FormEvent } from 'react';
import { appointmentsHref, parseAppointmentView, type AppointmentView } from '@/lib/appointment-view';
import { buttonPrimary, fieldLabel, inputClass } from '../ui';

/**
 * Branch, day and search. The branch and day apply as soon as they change; without scripts the
 * form still submits with the button.
 */
export function AppointmentSearch({
  locale,
  action,
  branch,
  date,
  view,
  branches,
}: {
  locale: Locale;
  action: string;
  branch: string;
  date: string;
  view: AppointmentView;
  branches: { id: string; label: string }[];
}) {
  const t = createTranslator(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const apply = (form: HTMLFormElement) => {
    const data = Object.fromEntries(
      [...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v : '']),
    );
    const at = { branch: data.branch || branch, date: data.date || date };
    start(() => router.push(appointmentsHref(action, at, parseAppointmentView(data)), { scroll: false }));
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    apply(e.currentTarget);
  };
  return (
    <form
      method="get"
      action={action}
      onSubmit={submit}
      onChange={(e) => {
        const el = e.target as HTMLElement;
        if (el.tagName === 'SELECT') apply(e.currentTarget);
      }}
      aria-label={t('appt.find')}
      aria-busy={pending}
      className="flex flex-wrap items-end gap-3"
    >
      {view.layout === 'list' ? <input type="hidden" name="view" value="list" /> : null}
      <input type="hidden" name="status" value={view.status} />
      <input type="hidden" name="free" value={view.free ? '1' : ''} />
      <label className={fieldLabel}>
        {t('job.branch')}
        <select key={branch} name="branch" defaultValue={branch} className={`${inputClass} w-52`}>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <label className={fieldLabel}>
        {t('appt.date')}
        <input
          key={date}
          name="date"
          type="date"
          defaultValue={date}
          dir="ltr"
          className={`${inputClass} w-44`}
        />
      </label>
      <label className={`${fieldLabel} flex-1 basis-56`}>
        {t('appt.search')}
        <input key={view.q} type="search" name="q" defaultValue={view.q} className={inputClass} />
      </label>
      <button type="submit" className={buttonPrimary}>
        <Search aria-hidden size={15} />
        {t('appt.show')}
      </button>
    </form>
  );
}
