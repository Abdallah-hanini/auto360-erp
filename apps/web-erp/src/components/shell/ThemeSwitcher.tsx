'use client';

import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { themes } from '@erp/design-tokens';
import { createTranslator, type Locale } from '@erp/localization';
import { Check, Monitor, Palette } from 'lucide-react';
import { useState } from 'react';
import { THEME_CHOICES, themeAttributes, type ThemePreference } from '@/lib/theme';

/** Header theme picker. Saves the choice in a cookie and applies it at once, without a reload. */
export function ThemeSwitcher({ locale, initial }: { locale: Locale; initial: ThemePreference }) {
  const t = createTranslator(locale);
  const [theme, setTheme] = useState(initial);
  const choose = (value: string) => {
    const next = value as ThemePreference;
    setTheme(next);
    document.cookie = `erp_theme=${next}; path=/; max-age=31536000; samesite=lax`;
    const root = document.documentElement;
    const { scheme, palette } = themeAttributes(next);
    if (palette) root.dataset.palette = palette;
    else delete root.dataset.palette;
    root.dataset.theme =
      scheme ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    root.dataset.themePref = next;
  };
  return (
    <Dropdown.Root dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <Dropdown.Trigger
        aria-label={t('theme.label')}
        title={t('theme.label')}
        className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)]"
      >
        <Palette aria-hidden size={18} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          sideOffset={6}
          className="erp-pop z-50 min-w-60 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-1.5 text-[var(--color-text)] shadow-[var(--shadow-raised)]"
        >
          <Dropdown.Label className="px-2 py-1 text-xs font-semibold text-[var(--color-text-muted)]">
            {t('theme.label')}
          </Dropdown.Label>
          <Dropdown.RadioGroup value={theme} onValueChange={choose}>
            {THEME_CHOICES.map((name) => (
              <Dropdown.RadioItem
                key={name}
                value={name}
                data-theme-choice={name}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 text-sm outline-none data-[highlighted]:bg-[var(--color-surface-muted)] data-[state=checked]:font-semibold"
              >
                {name === 'system' ? (
                  <span className="flex w-12 justify-center">
                    <Monitor aria-hidden size={18} />
                  </span>
                ) : (
                  // A preview of that theme's own page, surface and accent colours.
                  <span
                    aria-hidden
                    className="flex h-6 w-12 overflow-hidden rounded-md border border-[var(--color-border-strong)]"
                  >
                    {[themes[name].background, themes[name].surface, themes[name].primary].map((c, i) => (
                      <span key={i} className="flex-1" style={{ background: c }} />
                    ))}
                  </span>
                )}
                <span className="flex-1">{t(`theme.${name}`)}</span>
                <Dropdown.ItemIndicator>
                  <Check aria-hidden size={16} className="text-[var(--color-primary)]" />
                </Dropdown.ItemIndicator>
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
