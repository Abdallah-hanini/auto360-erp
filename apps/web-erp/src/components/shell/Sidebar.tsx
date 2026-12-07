'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { createTranslator, type Locale } from '@erp/localization';
import {
  BookOpen,
  BookText,
  Building2,
  CalendarClock,
  Droplets,
  Timer,
  LayoutGrid,
  Percent,
  Tags,
  Package,
  Boxes,
  Truck,
  PackageSearch,
  ArrowLeftRight,
  BarChart3,
  BellRing,
  ReceiptText,
  CalendarRange,
  Car,
  CarFront,
  ChevronDown,
  Contact,
  FileDown,
  Grid3x3,
  KeyRound,
  LayoutDashboard,
  ListTree,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  ShieldCheck,
  Star,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { navKey } from '@/lib/nav-preferences';
import { useStoredList } from './useStoredList';

export interface SidebarItem {
  href: string;
  label: string;
  icon: keyof typeof icons;
}
export interface SidebarGroup {
  label?: string;
  items: SidebarItem[];
}

export const icons = {
  LayoutDashboard,
  BookText,
  BookOpen,
  Scale,
  FileDown,
  ListTree,
  CalendarRange,
  Building2,
  ShieldCheck,
  Users,
  KeyRound,
  Grid3x3,
  Wrench,
  Car,
  Contact,
  CalendarClock,
  Droplets,
  Timer,
  LayoutGrid,
  Percent,
  Tags,
  Package,
  Boxes,
  Truck,
  PackageSearch,
  ArrowLeftRight,
  BarChart3,
  BellRing,
  ReceiptText,
} as const;

const groupHeading =
  'mb-1.5 px-3 text-[10.5px] font-semibold tracking-[0.09em] text-[var(--color-sidebar-muted)] uppercase';

function isActive(path: string, href: string, exact: boolean) {
  return exact ? path === href : path === href || path.startsWith(`${href}/`);
}

function NavLink({
  item,
  active,
  current,
  collapsed,
  starred,
  onNavigate,
}: {
  item: SidebarItem;
  active: boolean;
  /** Marks the link as the current page (once per menu, not on its favourite copy). */
  current: boolean;
  collapsed: boolean;
  starred: boolean;
  onNavigate?: () => void;
}) {
  const Icon = icons[item.icon];
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active && current ? 'page' : undefined}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        'group relative flex min-h-9 min-w-0 flex-1 items-center gap-3 rounded-[var(--radius-control)] px-3 text-[13.5px] text-[var(--color-sidebar-text)]/90 transition-colors hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-sidebar-text)]',
        active &&
          'bg-[var(--color-sidebar-active)] font-medium text-[var(--color-sidebar-text)] hover:bg-[var(--color-sidebar-active)]',
        collapsed && 'justify-center px-0',
        // Room for the star only while it is shown, so long names are not cut short.
        !collapsed && 'pointer-coarse:pe-10 group-focus-within/item:pe-10 group-hover/item:pe-10',
        !collapsed && starred && 'pe-10',
      )}
    >
      {active ? (
        <span
          aria-hidden
          className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[var(--color-sidebar-accent)]"
        />
      ) : null}
      <Icon
        aria-hidden
        size={17}
        strokeWidth={active ? 2.2 : 1.8}
        className={cn(
          'shrink-0',
          active
            ? 'text-[var(--color-sidebar-accent)]'
            : 'text-[var(--color-sidebar-muted)] group-hover:text-[var(--color-sidebar-text)]',
        )}
      />
      {collapsed ? null : <span className="truncate">{item.label}</span>}
    </Link>
  );
}

function NavList({
  locale,
  groups,
  collapsed,
  label,
  onNavigate,
}: {
  locale: Locale;
  groups: SidebarGroup[];
  collapsed: boolean;
  label: string;
  onNavigate?: () => void;
}) {
  const t = createTranslator(locale);
  const path = usePathname() ?? '';
  const first = groups[0]?.items[0]?.href;
  const [closed, toggleGroup] = useStoredList('erp.nav.closed');
  const [favourites, toggleFavourite] = useStoredList('erp.nav.favourites');
  const all = groups.flatMap((g) => g.items);
  // One page, one marked entry: the most specific address that covers it.
  const setup = all.find((i) => i.href.endsWith('/car-wash/setup'));
  // The wash settings are tabs under one entry: services, offers and commissions belong to it.
  const inSetup = !!setup && /\/car-wash\/(services|offers|commissions)(\/|$)/.test(path);
  const current = inSetup
    ? setup.href
    : all
        .filter((i) => isActive(path, i.href, i.href === first))
        .reduce((best, i) => (i.href.length > best.length ? i.href : best), '');
  // Only pages this menu still offers: a favourite never outlives the permission for it.
  const starred = favourites.flatMap((k) => all.filter((i) => navKey(i.href) === k));
  const sections = [
    ...(starred.length ? [{ label: t('nav.favourites'), items: starred, favourite: true }] : []),
    ...groups.map((g) => ({ ...g, favourite: false })),
  ];
  return (
    <nav aria-label={label} className="scroll-quiet flex-1 overflow-y-auto px-3 py-4">
      {sections.map((g, gi) => {
        const lead = g.items[0];
        const groupKey = lead ? navKey(lead.href) : String(gi);
        const holdsCurrent = g.items.some((i) => i.href === current);
        const open = collapsed || g.favourite || !g.label || holdsCurrent || !closed.includes(groupKey);
        return (
          <div key={g.favourite ? 'favourites' : groupKey} className="mb-5 last:mb-0">
            {g.label && !collapsed ? (
              g.favourite ? (
                <p className={groupHeading}>{g.label}</p>
              ) : (
                <button
                  type="button"
                  aria-expanded={open}
                  // The group holding the page on screen stays open.
                  disabled={holdsCurrent}
                  onClick={() => toggleGroup(groupKey)}
                  className={cn(groupHeading, 'flex w-full items-center justify-between gap-2')}
                >
                  {g.label}
                  {holdsCurrent ? null : (
                    <ChevronDown aria-hidden size={13} className={cn(!open && '-rotate-90 rtl:rotate-90')} />
                  )}
                </button>
              )
            ) : collapsed && gi > 0 ? (
              <hr className="mx-3 mb-3 border-[var(--color-sidebar-border)]" />
            ) : null}
            {open ? (
              <ul className="flex flex-col gap-px">
                {g.items.map((i) => {
                  const key = navKey(i.href);
                  const isStarred = favourites.includes(key);
                  return (
                    <li key={i.href} className="group/item relative flex items-center">
                      <NavLink
                        item={i}
                        active={i.href === current}
                        current={!g.favourite}
                        collapsed={collapsed}
                        starred={isStarred}
                        onNavigate={onNavigate}
                      />
                      {collapsed ? null : (
                        <button
                          type="button"
                          aria-pressed={isStarred}
                          aria-label={`${t(isStarred ? 'nav.unfavourite' : 'nav.favourite')}: ${i.label}`}
                          title={t(isStarred ? 'nav.unfavourite' : 'nav.favourite')}
                          onClick={() => toggleFavourite(key)}
                          className={cn(
                            'absolute end-0.5 flex size-8 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-sidebar-muted)] hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-sidebar-text)] focus-visible:opacity-100',
                            // With a mouse the star appears on hover; touch screens always show it.
                            !isStarred && 'pointer-fine:opacity-0 pointer-fine:group-hover/item:opacity-100',
                            isStarred && 'text-[var(--color-sidebar-accent)]',
                          )}
                        >
                          <Star aria-hidden size={14} fill={isStarred ? 'currentColor' : 'none'} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}

function Brand({ collapsed, companyName }: { collapsed: boolean; companyName?: string }) {
  return (
    <div
      className={cn(
        'flex h-16 shrink-0 items-center gap-3 border-b border-[var(--color-sidebar-border)] px-5',
        collapsed && 'justify-center px-0',
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--color-sidebar-accent)]/35 bg-[var(--color-sidebar-active)] text-[var(--color-sidebar-accent)]">
        <CarFront aria-hidden size={18} strokeWidth={2.2} />
      </span>
      {collapsed ? null : (
        <span className="min-w-0">
          <span
            className="block text-[15px] leading-5 font-bold tracking-[0.02em] text-[var(--color-sidebar-text)]"
            dir="ltr"
          >
            AUTO<span className="text-[var(--color-sidebar-accent)]">360</span>
          </span>
          {companyName ? (
            <span className="mt-0.5 block truncate text-[11.5px] text-[var(--color-sidebar-muted)]">
              {companyName}
            </span>
          ) : null}
        </span>
      )}
    </div>
  );
}

/** Desktop sidebar: 244 px expanded, 68 px collapsed (preference kept in a cookie). */
export function DesktopSidebar({
  locale,
  groups,
  initialCollapsed,
  companyName,
}: {
  locale: Locale;
  groups: SidebarGroup[];
  initialCollapsed: boolean;
  companyName?: string;
}) {
  const t = createTranslator(locale);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `erp_sidebar=${next ? 'collapsed' : 'expanded'}; path=/; max-age=31536000; samesite=lax`;
  };
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <aside
      className={cn(
        'erp-sidebar sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-[var(--color-sidebar-border)] bg-[var(--color-sidebar)] text-[var(--color-sidebar-text)] lg:flex print:hidden',
        collapsed ? 'w-[68px]' : 'w-[244px]',
      )}
    >
      <Brand collapsed={collapsed} companyName={companyName} />
      <NavList locale={locale} groups={groups} collapsed={collapsed} label={t('nav.mainLabel')} />
      <button
        type="button"
        onClick={toggle}
        aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
        aria-expanded={!collapsed}
        className="mx-3 mt-1 mb-3 flex min-h-9 items-center justify-center gap-2 rounded-[var(--radius-control)] text-[13px] text-[var(--color-sidebar-muted)] transition-colors hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-sidebar-text)]"
      >
        <ToggleIcon aria-hidden size={18} className="rtl:-scale-x-100" />
        {collapsed ? null : t('nav.collapse')}
      </button>
    </aside>
  );
}

/** Below 1024 px the same navigation opens as a drawer from the start edge. */
export function MobileNav({
  locale,
  groups,
  companyName,
  userName,
}: {
  locale: Locale;
  groups: SidebarGroup[];
  companyName?: string;
  userName?: string;
}) {
  const t = createTranslator(locale);
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label={t('nav.openMenu')}
        className="flex size-10 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)] lg:hidden"
      >
        <Menu aria-hidden size={18} />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="erp-fade fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]" />
        <Dialog.Content
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="erp-sidebar fixed inset-y-0 start-0 z-50 flex w-[280px] max-w-[85vw] flex-col border-e border-[var(--color-sidebar-border)] bg-[var(--color-sidebar)] text-[var(--color-sidebar-text)] shadow-[var(--shadow-raised)]"
        >
          <Dialog.Title className="sr-only">{t('nav.mainLabel')}</Dialog.Title>
          <Dialog.Description className="sr-only">{companyName ?? ''}</Dialog.Description>
          <div className="flex items-center justify-between border-b border-[var(--color-sidebar-border)] [&>div]:border-b-0">
            <Brand collapsed={false} companyName={companyName} />
            <Dialog.Close
              aria-label={t('nav.closeMenu')}
              className="me-3 flex size-10 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-sidebar-muted)] hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-sidebar-text)]"
            >
              <X aria-hidden size={18} />
            </Dialog.Close>
          </div>
          <NavList
            locale={locale}
            groups={groups}
            collapsed={false}
            label={t('nav.mainLabel')}
            onNavigate={() => setOpen(false)}
          />
          {userName ? (
            <div className="flex items-center gap-3 border-t border-[var(--color-sidebar-border)] px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <p className="min-w-0 flex-1 truncate text-sm font-medium">{userName}</p>
              <form action="/session/logout" method="post">
                <input type="hidden" name="locale" value={locale} />
                <button
                  type="submit"
                  className="flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-3 text-sm text-[var(--color-sidebar-muted)] hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-sidebar-text)]"
                >
                  <LogOut aria-hidden size={16} className="rtl:-scale-x-100" />
                  {t('auth.signOut')}
                </button>
              </form>
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
