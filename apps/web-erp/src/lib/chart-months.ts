/** Month labels for chart axes and tooltips. Months are `YYYY-MM`; digits stay Latin in Arabic. */
const format = (locale: 'en' | 'ar', options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { ...options, timeZone: 'UTC' });

const toDate = (month: string) => new Date(`${month}-01T00:00:00Z`);

/** Short names; the year is added only when the range covers more than one. */
export function axisMonths(months: string[], locale: 'en' | 'ar'): string[] {
  const years = new Set(months.map((m) => m.slice(0, 4)));
  const f = format(locale, { month: 'short', ...(years.size > 1 ? { year: '2-digit' } : {}) });
  return months.map((m) => f.format(toDate(m)));
}

export const longMonth = (month: string, locale: 'en' | 'ar') =>
  format(locale, { month: 'long', year: 'numeric' }).format(toDate(month));
