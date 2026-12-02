'use client';

import { createTranslator, type Locale, type MessageKey } from '@erp/localization';
import {
  Boxes,
  Calculator,
  Eye,
  ShieldCheck,
  ShoppingCart,
  UserRound,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { FormError } from '@/components/forms';
import type { DemoUser } from '@/lib/demo';
import type { DemoState } from './demo-actions';

/** The icon follows what the account can do, most distinctive area first. */
const areaIcons: [string, LucideIcon][] = [
  ['access', ShieldCheck],
  ['accounting', Calculator],
  ['inventory', Boxes],
  ['purchasing', ShoppingCart],
  ['workshop', Wrench],
  ['customers', Users],
];

const iconFor = (u: DemoUser): LucideIcon =>
  u.isPlatformAdmin ? ShieldCheck : (areaIcons.find(([a]) => u.areas.includes(a))?.[1] ?? UserRound);

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => Array.from(p)[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

const unique = (values: string[]) => [...new Set(values)];

function Submit({ locale, disabled }: { locale: Locale; disabled: boolean }) {
  const t = createTranslator(locale);
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending}
      className="min-h-12 w-full rounded-full bg-[var(--demo-accent)] px-6 text-sm font-semibold tracking-wide text-[var(--demo-on-accent)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
    >
      {pending ? t('demo.signingIn') : t('demo.login')}
    </button>
  );
}

export function DemoAccess({
  locale,
  users,
  failed,
  action,
}: {
  locale: Locale;
  users: DemoUser[];
  /** The account list could not be loaded. */
  failed: boolean;
  action: (state: DemoState, form: FormData) => Promise<DemoState>;
}) {
  const t = createTranslator(locale);
  const [state, formAction] = useActionState(action, {} as DemoState);
  const [selected, setSelected] = useState('');
  const pick = (en: string, ar?: string | null) => (locale === 'ar' && ar ? ar : en);

  return (
    <section
      aria-labelledby="demo-title"
      data-demo-access
      className="demo-warm rounded-[20px] border border-[var(--demo-border)] bg-[var(--demo-bg)] p-5 text-[var(--demo-text)] sm:p-7"
    >
      <h2 id="demo-title" className="text-2xl font-semibold tracking-tight">
        {t('demo.title')}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-[var(--demo-muted)]">{t('demo.intro')}</p>

      {failed ? (
        <p role="alert" className="mt-5 rounded-xl border border-[var(--demo-border)] p-4 text-sm">
          {t('demo.unavailable')}{' '}
          <a href="" className="font-semibold underline">
            {t('demo.retry')}
          </a>
        </p>
      ) : users.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-[var(--demo-border)] p-4 text-sm">
          {t('demo.none')}
        </p>
      ) : (
        <form action={formAction} className="mt-5 flex flex-col gap-4">
          <FormError message={state.error ? t(state.error) : undefined} />
          <fieldset>
            <legend className="sr-only">{t('demo.choose')}</legend>
            {/* Padding keeps the focus ring inside the scrolling list. */}
            <ul className="grid max-h-[28rem] grid-cols-1 gap-2.5 overflow-y-auto p-1">
              {users.map((u) => {
                const Icon = iconFor(u);
                const roles = unique(u.roles.map((r) => pick(r.name, r.nameAr)));
                if (u.isPlatformAdmin) roles.unshift(t('demo.platformAdmin'));
                // There is no department field: the branch and company say where the person works.
                const places = unique(
                  u.roles.map(
                    (r) =>
                      `${r.branchName ? pick(r.branchName, r.branchNameAr) : t('demo.allBranches')} · ${pick(r.companyName, r.companyNameAr)}`,
                  ),
                );
                const areas = u.areas.map((a) => t(`perm.group.${a}` as MessageKey));
                return (
                  <li key={u.id}>
                    <label className="flex cursor-pointer items-start gap-3.5 rounded-2xl border border-[var(--demo-border)] bg-[var(--demo-card)] p-3.5 transition-colors hover:border-[var(--demo-accent)] has-[:checked]:border-[var(--demo-accent)] has-[:checked]:bg-[var(--demo-selected)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--demo-accent)]">
                      <input
                        type="radio"
                        name="userId"
                        value={u.id}
                        checked={selected === u.id}
                        onChange={() => setSelected(u.id)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden
                        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--demo-avatar)] text-sm font-semibold"
                      >
                        {initials(u.displayName)}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="break-words font-semibold">{u.displayName}</span>
                        <span className="text-sm">{roles.join(' · ') || t('demo.noRole')}</span>
                        {places.map((p) => (
                          <span key={p} className="text-xs text-[var(--demo-muted)]">
                            {p}
                          </span>
                        ))}
                        {areas.length ? (
                          <span className="text-xs text-[var(--demo-muted)]">
                            {areas.slice(0, 4).join(locale === 'ar' ? '، ' : ', ')}
                            {areas.length > 4 ? ` +${areas.length - 4}` : ''}
                          </span>
                        ) : null}
                      </span>
                      <Icon aria-hidden size={18} className="mt-1 shrink-0 text-[var(--demo-accent)]" />
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <Submit locale={locale} disabled={!selected} />
          <p className="flex items-start gap-2 text-xs text-[var(--demo-muted)]">
            <Eye aria-hidden size={14} className="mt-0.5 shrink-0" />
            {t('demo.readOnly')}
          </p>
        </form>
      )}
    </section>
  );
}
