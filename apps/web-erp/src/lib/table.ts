/** Pure helpers behind the data table: filtering, ordering and CSV text of rows already loaded. */
export type CellValue = string | number | null;

const DECIMAL = /^-?\d+(\.\d+)?$/;

/** Empty values last; numbers (including decimal strings) by size; text by locale. */
export function compareValues(a: CellValue, b: CellValue, collator: Intl.Collator): number {
  const empty = (v: CellValue) => v === null || v === '';
  if (empty(a) || empty(b)) return empty(a) === empty(b) ? 0 : empty(a) ? 1 : -1;
  const x = String(a).replace(/,/g, '');
  const y = String(b).replace(/,/g, '');
  // Ordering only: displayed amounts remain the server's exact decimal strings.
  if (DECIMAL.test(x) && DECIMAL.test(y)) return Number(x) - Number(y);
  return collator.compare(String(a), String(b));
}

/** Indexes of the rows to show, in order. Every word of the query must appear in the row. */
export function visibleRows(
  rows: CellValue[][],
  query: string,
  sort: { column: number; descending: boolean } | null,
  locale: string,
): number[] {
  const words = query.toLocaleLowerCase(locale).split(/\s+/).filter(Boolean);
  const found = rows
    .map((_, i) => i)
    .filter((i) => {
      if (!words.length) return true;
      const text = rows[i]!.join(' ').toLocaleLowerCase(locale);
      return words.every((w) => text.includes(w));
    });
  if (!sort) return found;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return found.sort((i, j) => {
    const a = rows[i]![sort.column] ?? null;
    const b = rows[j]![sort.column] ?? null;
    const d = compareValues(a, b, collator);
    const blank = a === null || a === '' || b === null || b === '';
    return (sort.descending && !blank ? -d : d) || i - j;
  });
}

/** CSV for spreadsheets: BOM for Arabic, quoted cells, and no text that would run as a formula. */
export function toCsv(rows: CellValue[][]): string {
  const cell = (v: CellValue) => {
    let s = v === null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !DECIMAL.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
