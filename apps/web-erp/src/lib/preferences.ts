import 'server-only';
import { cookies } from 'next/headers';
import { parseTheme, type ThemePreference } from './theme';

export const THEME_COOKIE = 'erp_theme';
export const SIDEBAR_COOKIE = 'erp_sidebar';

/** UI preferences only (not sensitive); read on the server so pages render without a flash. */
export async function themePreference(): Promise<ThemePreference> {
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value);
}

export async function sidebarCollapsed(): Promise<boolean> {
  return (await cookies()).get(SIDEBAR_COOKIE)?.value === 'collapsed';
}
