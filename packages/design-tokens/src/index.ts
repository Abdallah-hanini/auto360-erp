/**
 * AUTO360 themes (docs/DESIGN_SYSTEM.md). `palette` holds the default light and dark pair (Ivory
 * Luxury and Midnight Luxury), which the mobile apps use; the web adds Modern Light and Slate
 * Professional. Semantic text colours are darker (light) or lighter (dark) than the brand semantic
 * colours so text meets WCAG AA on its background; the brand colours are kept for icons, chart
 * series and borders. `accent` is decorative only, never text.
 */
export const palette = {
  light: {
    background: '#f8f7f3',
    surface: '#ffffff',
    surfaceMuted: '#f2f0ea',
    surfaceRaised: '#ffffff',
    text: '#252622',
    textMuted: '#62625a',
    border: '#e8e5de',
    borderStrong: '#d5cfc3',
    primary: '#6f5736',
    primaryHover: '#58452a',
    primarySoft: '#f3ede0',
    onPrimary: '#fffdf8',
    accent: '#c6ad82',
    sidebar: '#fbfaf7',
    sidebarText: '#2d2e29',
    sidebarMuted: '#62625a',
    sidebarActive: '#efe8d8',
    sidebarAccent: '#6f5736',
    sidebarHover: '#f3f0e8',
    sidebarBorder: '#e8e5de',
    success: '#2c6642',
    successBg: '#eaf3e9',
    successBrand: '#3f8f5f',
    danger: '#982c23',
    dangerBg: '#fbecea',
    dangerBrand: '#c4483d',
    warning: '#774603',
    warningBg: '#fbf0da',
    warningBrand: '#bd8118',
    info: '#2d5274',
    infoBg: '#ebf1f5',
  },
  dark: {
    background: '#121311',
    surface: '#1a1b18',
    surfaceMuted: '#232421',
    surfaceRaised: '#20211e',
    text: '#f2eee4',
    textMuted: '#b3aea0',
    border: '#2e2f2a',
    borderStrong: '#43443d',
    primary: '#d4bc90',
    primaryHover: '#e2cfa9',
    primarySoft: '#302b1f',
    onPrimary: '#1f1b12',
    accent: '#c6ad82',
    sidebar: '#0e0f0d',
    sidebarText: '#f2eee4',
    sidebarMuted: '#a6a193',
    sidebarActive: '#2a271d',
    sidebarAccent: '#dcc597',
    sidebarHover: '#1b1c19',
    sidebarBorder: '#262722',
    success: '#8bd5a8',
    successBg: '#12281b',
    successBrand: '#4fb478',
    danger: '#f4aca3',
    dangerBg: '#2f1512',
    dangerBrand: '#e0685c',
    warning: '#ecc476',
    warningBg: '#2c210b',
    warningBrand: '#d9a13f',
    info: '#abcae6',
    infoBg: '#162433',
  },
} as const;

export const themes = {
  ivory: palette.light,
  midnight: palette.dark,
  modern: {
    background: '#f6f7f8',
    surface: '#ffffff',
    surfaceMuted: '#eef0f3',
    surfaceRaised: '#ffffff',
    text: '#16191d',
    textMuted: '#545c66',
    border: '#e3e6ea',
    borderStrong: '#cbd1d8',
    primary: '#1f4e8c',
    primaryHover: '#173d70',
    primarySoft: '#e8f0fa',
    onPrimary: '#ffffff',
    accent: '#4a7fc1',
    sidebar: '#ffffff',
    sidebarText: '#1f2429',
    sidebarMuted: '#545c66',
    sidebarActive: '#e8f0fa',
    sidebarAccent: '#1f4e8c',
    sidebarHover: '#f1f3f6',
    sidebarBorder: '#e3e6ea',
    success: '#2c6642',
    successBg: '#eaf3e9',
    successBrand: '#3f8f5f',
    danger: '#982c23',
    dangerBg: '#fbecea',
    dangerBrand: '#c4483d',
    warning: '#774603',
    warningBg: '#fbf0da',
    warningBrand: '#bd8118',
    info: '#2d5274',
    infoBg: '#ebf1f5',
  },
  slate: {
    background: '#e9edf2',
    surface: '#f8fafc',
    surfaceMuted: '#e8edf3',
    surfaceRaised: '#ffffff',
    text: '#1b2432',
    textMuted: '#4a566a',
    border: '#d6dde7',
    borderStrong: '#bcc7d5',
    primary: '#2c5282',
    primaryHover: '#22416a',
    primarySoft: '#dfe9f6',
    onPrimary: '#ffffff',
    accent: '#5b8fd0',
    sidebar: '#1e2937',
    sidebarText: '#e6ecf4',
    sidebarMuted: '#a8b5c8',
    sidebarActive: '#33445c',
    sidebarAccent: '#a9c8f0',
    sidebarHover: '#29374a',
    sidebarBorder: '#2f3d51',
    success: '#2c6642',
    successBg: '#eaf3e9',
    successBrand: '#3f8f5f',
    danger: '#982c23',
    dangerBg: '#fbecea',
    dangerBrand: '#c4483d',
    warning: '#774603',
    warningBg: '#fbf0da',
    warningBrand: '#bd8118',
    info: '#2d5274',
    infoBg: '#ebf1f5',
  },
} as const;

export type ThemeName = keyof typeof themes;
export type ColorScheme = keyof typeof palette;
export type ColorToken = keyof (typeof palette)['light'];

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const;
/** Type scale (px): labels 12–13, body 14, section 15–16, page titles 24, figures 28. */
export const fontSize = { xs: 12, sm: 13, md: 14, lg: 16, xl: 20, xxl: 24, display: 28 } as const;
export const layout = { sidebarExpanded: 244, sidebarCollapsed: 68, header: 56, contentPadding: 28 } as const;
/** WCAG 2.2 / platform guidance: interactive targets at least 44x44 points. */
export const minTouchTarget = 44;

/** Emits CSS custom properties for the web client: `--color-<token>` etc. */
export function toCssVariables(scheme: ColorScheme): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(palette[scheme])) vars[`--color-${kebab(k)}`] = v;
  for (const [k, v] of Object.entries(spacing)) vars[`--space-${k}`] = `${v}px`;
  for (const [k, v] of Object.entries(radius)) vars[`--radius-${k}`] = `${v}px`;
  return vars;
}

function kebab(s: string): string {
  return s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/** WCAG relative-luminance contrast ratio between two #rrggbb colors. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
