import { createTranslator, getDirection, type Locale } from '@erp/localization';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { Suspense, type ReactNode } from 'react';
import { FLASH_COOKIE } from '@/lib/flash';
import { sidebarCollapsed, themePreference } from '@/lib/preferences';
import { currentPath } from '@/lib/session';
import { Breadcrumbs, LanguageSwitch, type Crumb } from './shell/HeaderLinks';
import { QuickJump } from './shell/CommandPalette';
import { NavigationProgress } from './shell/NavigationProgress';
import { HeaderSearch } from './shell/HeaderSearch';
import { NotificationBell } from './shell/NotificationBell';
import { QuickCreate } from './shell/QuickCreate';
import { DemoBar } from './shell/DemoBar';
import { CompanySwitcher, ProfileMenu } from './shell/Menus';
import { DesktopSidebar, MobileNav, type SidebarGroup } from './shell/Sidebar';
import { ThemeSwitcher } from './shell/ThemeSwitcher';
import { Toaster } from './shell/Toaster';

export type { Crumb };

/**
 * Application shell: role-filtered sidebar (desktop) / drawer (mobile), 56 px header with
 * breadcrumbs, company switcher, language and profile menus, and the main landmark.
 */
export async function AppShell({
  locale,
  title,
  titleHref,
  user,
  groups = [],
  crumbs = [],
  sectionBase,
  searchHref,
  notifications,
  quickCreate = [],
  companies = [],
  currentCompany,
  canCreateCompany = false,
  children,
}: {
  locale: Locale;
  title: string;
  titleHref: string;
  user?: { name: string; email?: string };
  groups?: SidebarGroup[];
  crumbs?: Crumb[];
  /** Company home path; the current section crumb is then derived from the URL. */
  sectionBase?: string;
  /** Company search page; shows the header search when set. */
  searchHref?: string;
  /** Company inbox and unread-count endpoint; shows the bell when set. */
  notifications?: { inboxHref: string; countHref: string };
  /** Shortcuts for the header "new" menu, already filtered by permission. */
  quickCreate?: { href: string; label: string }[];
  companies?: { id: string; name: string; code: string }[];
  currentCompany?: { id: string; name: string };
  canCreateCompany?: boolean;
  children: ReactNode;
}) {
  const t = createTranslator(locale);
  const other: Locale = locale === 'ar' ? 'en' : 'ar';
  const path = await currentPath();
  const switchHref = path.replace(/^\/(en|ar)(?=\/|$|\?)/, `/${other}`);
  const [collapsed, theme] = await Promise.all([sidebarCollapsed(), themePreference()]);
  const flash = (await cookies()).get(FLASH_COOKIE)?.value;
  const hasNav = groups.some((g) => g.items.length);
  // Inside a company the company is the root of the trail; elsewhere the trail starts at Home.
  const trail: Crumb[] = sectionBase ? crumbs : [{ href: `/${locale}`, label: t('common.home') }, ...crumbs];
  return (
    <div dir={getDirection(locale)} className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded focus:bg-[var(--color-surface)] focus:p-2"
      >
        {locale === 'ar' ? 'تخطي إلى المحتوى' : 'Skip to content'}
      </a>
      {hasNav ? (
        <DesktopSidebar
          locale={locale}
          groups={groups}
          initialCollapsed={collapsed}
          companyName={currentCompany?.name}
        />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 print:hidden">
          <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--color-border)] bg-[var(--color-surface)]/90 px-4 backdrop-blur-md backdrop-saturate-150 sm:px-7">
            {hasNav ? <MobileNav locale={locale} groups={groups} companyName={currentCompany?.name} /> : null}
            {!hasNav ? (
              <Link href={`/${locale}`} className="flex items-center gap-2 font-bold" dir="ltr">
                <span className="rounded-md bg-[var(--color-primary)] px-2 py-1 text-xs tracking-wide text-[var(--color-on-primary)]">
                  AUTO360
                </span>
              </Link>
            ) : null}
            <Breadcrumbs locale={locale} trail={trail} sectionBase={sectionBase} groups={groups} />
            <div className="min-w-0 flex-1 truncate font-semibold md:hidden">
              <Link href={titleHref}>{title}</Link>
            </div>
            <div className="ms-auto flex items-center gap-1">
              {/* No Suspense here: React sent a boundary this size as a late piece of every page and
                  swapped it in while the page was starting (suspected cause of hydration error #418).
                  Only company pages pass searchHref, and they are rendered on request. */}
              {searchHref ? <HeaderSearch locale={locale} action={searchHref} /> : null}
              {hasNav ? <QuickJump locale={locale} groups={groups} /> : null}
              {user && companies.length > 1 ? (
                <span className="hidden sm:block">
                  <CompanySwitcher
                    locale={locale}
                    current={currentCompany}
                    companies={companies}
                    canCreate={canCreateCompany}
                  />
                </span>
              ) : null}
              <Suspense
                fallback={
                  <Link
                    href={switchHref}
                    hrefLang={other}
                    lang={other}
                    className="inline-flex min-h-10 items-center rounded-[var(--radius-control)] border border-[var(--color-border)] px-3 text-sm font-semibold"
                  >
                    {t('common.switchLanguage')}
                  </Link>
                }
              >
                <LanguageSwitch locale={locale} />
              </Suspense>
              <QuickCreate locale={locale} items={quickCreate} />
              <ThemeSwitcher locale={locale} initial={theme} />
              {notifications ? (
                <NotificationBell
                  locale={locale}
                  inboxHref={notifications.inboxHref}
                  countHref={notifications.countHref}
                />
              ) : null}
              {user ? (
                <>
                  <span aria-hidden className="mx-1.5 hidden h-6 w-px bg-[var(--color-border)] sm:block" />
                  <ProfileMenu
                    locale={locale}
                    name={user.name}
                    email={user.email}
                    newCompanyHref={
                      canCreateCompany && companies.length <= 1 ? `/${locale}/companies/new` : undefined
                    }
                  />
                </>
              ) : null}
            </div>
          </header>
          {user ? <DemoBar locale={locale} companyId={currentCompany?.id} /> : null}
        </div>
        <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {/* On paper the header is hidden, so the company is named here instead. */}
          <p className="mb-2 hidden text-sm font-semibold print:block">{title}</p>
          {children}
        </main>
      </div>
      <Toaster locale={locale} flash={flash} />
      <Suspense fallback={null}>
        <NavigationProgress locale={locale} />
      </Suspense>
    </div>
  );
}
