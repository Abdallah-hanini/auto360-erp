import { createTranslator, type Locale } from '@erp/localization';
import { LogOut } from 'lucide-react';
import { loadUser } from '@/lib/context';
import { readSession } from '@/lib/session';

/**
 * Header strip shown for the whole of a demo session: who is being demonstrated, their role in the
 * current company, that nothing can be changed, and a way out (back to the sign-in page).
 */
export async function DemoBar({ locale, companyId }: { locale: Locale; companyId?: string }) {
  if (!(await readSession())?.demo) return null;
  const user = await loadUser();
  if (!user.ok) return null;
  const t = createTranslator(locale);
  const { me } = user.data;
  const companies = companyId ? me.companies.filter((c) => c.companyId === companyId) : me.companies;
  const roles = new Set(
    companies.flatMap((c) => c.assignments.map((a) => (locale === 'ar' && a.roleNameAr) || a.roleName)),
  );
  if (me.user.isPlatformAdmin) roles.add(t('demo.platformAdmin'));
  return (
    <div
      data-demo-bar
      className="demo-warm flex items-center gap-x-2 gap-y-1 border-b md:flex-wrap md:gap-x-3 border-[var(--demo-border)] bg-[var(--demo-bg)] px-3 py-1 text-[13px] text-[var(--demo-text)] md:py-1.5 lg:px-7 print:hidden"
    >
      <span className="shrink-0 rounded-full bg-[var(--demo-accent)] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--demo-on-accent)]">
        {t('demo.badge')}
      </span>
      <span className="min-w-0 truncate md:overflow-visible md:break-words md:whitespace-normal">
        <strong>{me.user.displayName}</strong>
        {roles.size ? ` · ${[...roles].join(' · ')}` : ''}
      </span>
      <span className="hidden text-[var(--demo-muted)] md:inline">
        {t(me.demoChanges ? 'demo.changesAllowed' : 'demo.viewOnly')}
      </span>
      <form action="/session/logout" method="post" className="ms-auto shrink-0">
        <input type="hidden" name="locale" value={locale} />
        <button
          type="submit"
          className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--demo-border)] bg-[var(--demo-card)] px-3 font-semibold hover:border-[var(--demo-accent)]"
        >
          <LogOut aria-hidden size={14} />
          {t('demo.exit')}
        </button>
      </form>
    </div>
  );
}
