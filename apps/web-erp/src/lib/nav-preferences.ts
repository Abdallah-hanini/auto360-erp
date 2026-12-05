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

const VISITS = 60;
/** The page just opened goes first; the log is short, so old habits fade. */
export const visited = (log: string[], key: string) =>
  log[0] === key ? log : [key, ...log].slice(0, VISITS);

/** Newest distinct pages, and the pages opened most often (at least twice) that are not among them. */
export function recentAndFrequent(log: string[], count = 3) {
  const recent = [...new Set(log)].slice(0, count);
  const times = new Map<string, number>();
  for (const k of log) times.set(k, (times.get(k) ?? 0) + 1);
  const frequent = [...times]
    .filter(([k, n]) => n > 1 && !recent.includes(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([k]) => k);
  return { recent, frequent };
}
