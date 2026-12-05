'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { Bell, Building2, Check, Grid2x2, Home, LogOut, Plus, Search, UserRound, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { sectionFor } from '@/lib/navigation';
import { navKey, recentAndFrequent, visited } from '@/lib/nav-preferences';
import { normalizeSearch } from '@/lib/search-text';
import type { ThemePreference } from '@/lib/theme';
import { BottomSheet } from './BottomSheet';
import { LanguageSwitch } from './HeaderLinks';
import { icons, type SidebarGroup, type SidebarItem } from './Sidebar';
import { ThemeSwitcher } from './ThemeSwitcher';
import { useUnreadCount } from './unread';
import { updateStoredList, useStoredList } from './useStoredList';

const VISITS = 'erp.nav.visits';
const tab =
  'flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium text-[var(--color-text-muted)] aria-[current=page]:text-[var(--color-primary)] aria-[expanded=true]:text-[var(--color-primary)] data-[active]:text-[var(--color-primary)]';
const row =
  'flex min-h-12 w-full items-center gap-3 rounded-[var(--radius-control)] px-3 text-start text-[15px] hover:bg-[var(--color-surface-muted)]';
const heading = 'mt-4 mb-1 px-1 text-xs font-semibold text-[var(--color-text-muted)]';

type Sheet = 'modules' | 'new' | 'account' | null;

function Tile({ item, active, onOpen }: { item: SidebarItem; active: boolean; onOpen: () => void }) {
  const Icon = icons[item.icon];
  return (
    <li>
      <Link
        href={item.href}
        onClick={onOpen}
        aria-current={active ? 'page' : undefined}
        className="flex h-full min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] px-1.5 py-2 text-center text-xs leading-4 font-medium aria-[current=page]:border-[var(--color-primary)] aria-[current=page]:bg-[var(--color-primary-soft)]"
      >
        <Icon aria-hidden size={20} className="shrink-0 text-[var(--color-primary)]" />
        <span>{item.label}</span>
      </Link>
    </li>
  );
}

function Modules({
  locale,
  groups,
  current,
  onOpen,
}: {
  locale: Locale;
  groups: SidebarGroup[];
  current?: string;
  onOpen: () => void;
}) {
  const t = createTranslator(locale);
  const [query, setQuery] = useState('');
  const [log] = useStoredList(VISITS);
  const [favourites] = useStoredList('erp.nav.favourites');
  const all = groups.flatMap((g) => g.items);
  // Only pages this menu still offers: a stored page never outlives the permission for it.
  const find = (keys: string[]) => keys.flatMap((k) => all.filter((i) => navKey(i.href) === k));
  const { recent, frequent } = recentAndFrequent(log);
  const q = normalizeSearch(query);
  const matches = groups.flatMap((g) =>
    g.items.filter((i) => normalizeSearch(`${i.label} ${g.label ?? ''}`).includes(q)),
  );
  const sections = q
    ? [{ id: 'matches', label: '', items: matches }]
    : [
        { id: 'favourites', label: t('nav.favourites'), items: find(favourites) },
        { id: 'recent', label: t('modules.recent'), items: find(recent) },
        { id: 'frequent', label: t('modules.frequent'), items: find(frequent) },
        ...groups.map((g, i) => ({ id: `group-${i}`, label: g.label ?? t('tab.home'), items: g.items })),
      ];
  return (
    <>
      <label className="relative block">
        <span className="sr-only">{t('modules.search')}</span>
        <Search
          aria-hidden
          size={17}
          className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('modules.search')}
          className="min-h-12 w-full rounded-[var(--radius-control)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] ps-10 pe-3 text-base"
        />
      </label>
      <nav aria-label={t('tab.modules')}>
        {sections
          .filter((s) => s.items.length)
          .map((s) => (
            <div key={s.id} data-modules={s.id}>
              {s.label ? <p className={heading}>{s.label}</p> : null}
              <ul className="grid grid-cols-3 gap-2 pt-1">
                {s.items.map((i) => (
                  <Tile key={i.href} item={i} active={i.href === current} onOpen={onOpen} />
                ))}
              </ul>
            </div>
          ))}
        {q && !matches.length ? (
          <p className="py-8 text-center text-sm text-[var(--color-text-muted)]">{t('modules.none')}</p>
        ) : null}
      </nav>
    </>
  );
}

function SignOut({
  locale,
  switching,
  icon,
  label,
}: {
  locale: Locale;
  switching?: boolean;
  icon: ReactNode;
  label: string;
}) {
  return (
    <form action="/session/logout" method="post">
      {switching ? <input type="hidden" name="switch" value="1" /> : null}
      <input type="hidden" name="locale" value={locale} />
      <button type="submit" className={cn(row, !switching && 'text-[var(--color-danger)]')}>
        {icon}
        {label}
      </button>
    </form>
  );
}

function InboxTab({
  locale,
  path,
  inboxHref,
  countHref,
}: {
  locale: Locale;
  path: string;
  inboxHref: string;
  countHref: string;
}) {
  const t = createTranslator(locale);
  const count = useUnreadCount(countHref);
  return (
    <Link
      href={inboxHref}
      aria-current={path === inboxHref ? 'page' : undefined}
      aria-label={
        count ? `${t('tab.inbox')}: ${t('notify.unreadCount').replace('{n}', String(count))}` : undefined
      }
      className={tab}
    >
      <span className="relative">
        <Bell aria-hidden size={21} />
        {count ? (
          <span
            aria-hidden
            className="absolute -end-2.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[var(--color-danger-brand)] px-1 text-[10px] leading-[18px] font-bold text-white"
          >
            {count > 99 ? '99+' : count}
          </span>
        ) : null}
      </span>
      <span className="max-w-full truncate">{t('tab.inbox')}</span>
    </Link>
  );
}

/**
 * Phone navigation (below 768 px): home, the module picker, new records, notifications and the
 * account. The same role-filtered lists as the sidebar and header; the server enforces access.
 */
export function MobileTabBar({
  locale,
  groups,
  quickCreate,
  notifications,
  user,
  companies,
  currentCompanyId,
  theme,
}: {
  locale: Locale;
  groups: SidebarGroup[];
  quickCreate: { href: string; label: string }[];
  notifications?: { inboxHref: string; countHref: string };
  user: { name: string; email?: string };
  companies: { id: string; name: string; code: string }[];
  currentCompanyId?: string;
  theme: ThemePreference;
}) {
  const t = createTranslator(locale);
  const path = usePathname() ?? '';
  const [sheet, setSheet] = useState<Sheet>(null);
  const home = groups[0]?.items[0]?.href ?? `/${locale}`;
  const section = sectionFor(groups, path, home)?.href;
  const inModule = !!section && section !== home;
  // Any navigation closes the sheet, including the browser's back button.
  useEffect(() => setSheet(null), [path]);
  useEffect(() => {
    if (section && section !== home) updateStoredList(VISITS, (l) => visited(l, navKey(section)));
  }, [path, section, home]);
  const close = () => setSheet(null);
  const opens = (name: Sheet) => ({
    type: 'button' as const,
    'aria-expanded': sheet === name,
    'aria-haspopup': 'dialog' as const,
    onClick: () => setSheet(name),
    className: tab,
  });
  return (
    <>
      <nav
        data-tabbar
        aria-label={t('tab.label')}
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-[var(--color-border)] bg-[var(--color-surface)] pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
      >
        <Link href={home} aria-current={path === home ? 'page' : undefined} className={tab}>
          <Home aria-hidden size={21} />
          <span className="max-w-full truncate">{t('tab.home')}</span>
        </Link>
        <button {...opens('modules')} data-active={inModule || undefined}>
          <Grid2x2 aria-hidden size={21} />
          <span className="max-w-full truncate">{t('tab.modules')}</span>
        </button>
        {quickCreate.length ? (
          <button {...opens('new')}>
            <span className="flex size-8 items-center justify-center rounded-full bg-[var(--color-primary)] text-[var(--color-on-primary)]">
              <Plus aria-hidden size={19} />
            </span>
            <span className="max-w-full truncate">{t('tab.new')}</span>
          </button>
        ) : null}
        {notifications ? <InboxTab locale={locale} path={path} {...notifications} /> : null}
        <button {...opens('account')}>
          <UserRound aria-hidden size={21} />
          <span className="max-w-full truncate">{t('tab.account')}</span>
        </button>
      </nav>

      <BottomSheet locale={locale} title={t('tab.modules')} open={sheet === 'modules'} onClose={close}>
        <Modules locale={locale} groups={groups} current={section} onOpen={close} />
      </BottomSheet>
      <BottomSheet locale={locale} title={t('shell.new')} open={sheet === 'new'} onClose={close}>
        <ul>
          {quickCreate.map((i) => (
            <li key={i.href}>
              <Link href={i.href} onClick={close} className={row}>
                <Plus aria-hidden size={18} className="text-[var(--color-primary)]" />
                {i.label}
              </Link>
            </li>
          ))}
        </ul>
      </BottomSheet>
      <BottomSheet locale={locale} title={t('tab.account')} open={sheet === 'account'} onClose={close}>
        <p className="px-3 text-base font-semibold">{user.name}</p>
        {user.email ? (
          <p className="px-3 text-sm text-[var(--color-text-muted)]">
            <span dir="ltr">{user.email}</span>
          </p>
        ) : null}
        {companies.length > 1 ? (
          <>
            <p className={cn(heading, 'px-3')}>{t('nav.companies')}</p>
            <ul>
              {companies.map((c) => (
                <li key={c.id}>
                  <Link href={`/${locale}/c/${c.id}`} onClick={close} className={row}>
                    <Building2 aria-hidden size={18} />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    {c.id === currentCompanyId ? <Check aria-hidden size={16} /> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <div className="my-3 flex items-center justify-between gap-3 border-y border-[var(--color-border)] px-3 py-2">
          <span className="text-sm text-[var(--color-text-muted)]">{t('account.language')}</span>
          <span className="flex items-center gap-1">
            <Suspense fallback={null}>
              <LanguageSwitch locale={locale} />
            </Suspense>
            <ThemeSwitcher locale={locale} initial={theme} />
          </span>
        </div>
        <SignOut
          locale={locale}
          switching
          icon={<Users aria-hidden size={18} />}
          label={t('auth.switchUser')}
        />
        <SignOut
          locale={locale}
          icon={<LogOut aria-hidden size={18} className="rtl:-scale-x-100" />}
          label={t('auth.signOut')}
        />
      </BottomSheet>
    </>
  );
}
