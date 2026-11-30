/**
 * Month-over-month change of decimal amounts, exactly (integer cents with BigInt), as a
 * percentage with one decimal, half away from zero; null when the base is zero (KPI_DICTIONARY:
 * "Change").
 */
export function cents(amount: string): bigint {
  const neg = amount.trim().startsWith('-');
  const [i = '0', f = ''] = amount.trim().replace(/^[-+]/, '').split('.');
  const v = BigInt(i || '0') * 100n + BigInt((f + '00').slice(0, 2));
  return neg ? -v : v;
}

export function changePct(current: string, previous: string): string | null {
  const c = cents(current);
  const p = cents(previous);
  if (p === 0n) return null;
  const base = p < 0n ? -p : p;
  // Tenths of a percent, rounded half away from zero.
  const num = (c - p) * 1000n;
  const q = num / base;
  const r = num % base;
  const tenths = 2n * (r < 0n ? -r : r) >= base ? q + (num < 0n ? -1n : 1n) : q;
  const sign = tenths < 0n ? '-' : '';
  const abs = tenths < 0n ? -tenths : tenths;
  return `${sign}${abs / 10n}.${abs % 10n}`;
}

/** Exact difference of two decimal amounts, as a 2-decimal string. */
export function minus(a: string, b: string): string {
  const v = cents(a) - cents(b);
  const abs = v < 0n ? -v : v;
  return `${v < 0n ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
}
