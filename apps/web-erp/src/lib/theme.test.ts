import { parseTheme, themeAttributes, themeScript } from './theme';

describe('themes', () => {
  it('defaults to Ivory Luxury and keeps choices saved earlier', () => {
    expect(parseTheme(undefined)).toBe('ivory');
    expect(parseTheme('nonsense')).toBe('ivory');
    expect(parseTheme('light')).toBe('ivory');
    expect(parseTheme('dark')).toBe('midnight');
    expect(parseTheme('slate')).toBe('slate');
  });

  it('maps a preference to the page attributes', () => {
    expect(themeAttributes('ivory')).toEqual({ scheme: 'light', palette: undefined });
    expect(themeAttributes('modern')).toEqual({ scheme: 'light', palette: 'modern' });
    expect(themeAttributes('midnight')).toEqual({ scheme: 'dark' });
    expect(themeAttributes('system')).toEqual({});
  });

  it('the first-paint script follows the device only for "system"', () => {
    const run = (themePref: string) => {
      const dataset: Record<string, string> = { themePref };
      const fake = {
        document: { documentElement: { dataset } },
        window: { matchMedia: () => ({ matches: true, addEventListener: () => {} }) },
        MutationObserver: class {
          observe() {}
        },
      };
      new Function('document', 'window', 'MutationObserver', themeScript)(
        fake.document,
        fake.window,
        fake.MutationObserver,
      );
      return dataset.theme;
    };
    expect(run('system')).toBe('dark');
    expect(run('ivory')).toBeUndefined();
  });
});
