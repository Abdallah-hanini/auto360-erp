/** The product themes. A browser preference only (cookie), so it is safe to read on both sides. */
export const THEME_CHOICES = ['ivory', 'modern', 'midnight', 'slate', 'system'] as const;
export type ThemePreference = (typeof THEME_CHOICES)[number];

/** Cookie value to preference. "light" and "dark" are the values saved before there were four themes. */
export function parseTheme(value: string | undefined): ThemePreference {
  if (value === 'light') return 'ivory';
  if (value === 'dark') return 'midnight';
  return THEME_CHOICES.find((c) => c === value) ?? 'ivory';
}

/** Attributes of <html>: the scheme (unknown on the server for "system") and the light variant. */
export function themeAttributes(pref: ThemePreference): { scheme?: 'light' | 'dark'; palette?: string } {
  if (pref === 'system') return {};
  if (pref === 'midnight') return { scheme: 'dark' };
  return { scheme: 'light', palette: pref === 'ivory' ? undefined : pref };
}

/**
 * Runs before first paint. For "system" it sets the scheme from the device and keeps it right when
 * the device changes, or when a server refresh drops the attribute.
 */
export const themeScript = `(function(){try{var d=document.documentElement,q=window.matchMedia('(prefers-color-scheme: dark)');var apply=function(){if(d.dataset.themePref!=='system')return;var s=q.matches?'dark':'light';if(d.dataset.theme!==s)d.dataset.theme=s;};apply();q.addEventListener('change',apply);new MutationObserver(apply).observe(d,{attributeFilter:['data-theme','data-theme-pref']});}catch(e){}})();`;
