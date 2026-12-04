/**
 * Sidebar choices kept in this browser: closed groups and favourite pages. Keys are paths without
 * the language, so a choice made in English also applies in Arabic.
 */
export const navKey = (href: string) => href.replace(/^\/(en|ar)(?=\/|$)/, '');

export function parseList(raw: string | null): string[] {
  try {
    const v: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 100) : [];
  } catch {
    return [];
  }
}

export const toggled = (list: string[], key: string) =>
  list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
