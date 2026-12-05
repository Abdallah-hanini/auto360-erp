'use client';

import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { createTranslator, type Locale, type MessageKey } from '@erp/localization';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Columns3, Download, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/lib/cn';
import { toCsv, visibleRows, type CellValue } from '@/lib/table';
import { useStoredList } from './shell/useStoredList';
import { buttonSecondary, buttonSm, inputClass, Table, td, tdNum, th, thNum } from './ui';

export interface DataColumn {
  key: string;
  label: string;
  numeric?: boolean;
  /** The column that identifies the row: a row header that cannot be hidden. */
  primary?: boolean;
}

export interface DataRow {
  id: string;
  /** What each cell shows, in column order. */
  cells: ReactNode[];
  /** Plain value of each cell, used to filter, sort and export. */
  values: CellValue[];
  attrs?: Record<`data-${string}`, string>;
}

const PAGE = 25;
/** Fields a phone card shows before "All details". */
const CARD_FIELDS = 4;

/**
 * Table over the rows the server returned: quick filter, sorting, column choice (kept in this
 * browser), pages, row selection and CSV of what is on screen. It never fetches or changes data.
 */
export function DataTable({
  locale,
  tableId,
  caption,
  columns,
  rows,
  exportName,
  footer,
  limit,
  sortable = true,
  pageSize = PAGE,
  note,
}: {
  locale: Locale;
  /** Stable name: remembers hidden columns. */
  tableId: string;
  caption: string;
  columns: DataColumn[];
  rows: DataRow[];
  /** File name (without extension); offers CSV export and row selection when set. */
  exportName?: string;
  footer?: ReactNode;
  /** Most rows the server sends; reaching it is said plainly, as the list may be longer. */
  limit?: number;
  /** Off where the order itself means something (a tree, a statement). */
  sortable?: boolean;
  /** Rows per page; Infinity shows them all (reports, server-paged lists). */
  pageSize?: number;
  /** Said under the table, e.g. that only this page of a longer list is filtered. */
  note?: string;
}) {
  const t = createTranslator(locale);
  const tr = (key: MessageKey, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), t(key));
  const id = useId();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ column: number; descending: boolean } | null>(null);
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [hidden, toggleHidden] = useStoredList(`erp.cols.${tableId}`);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());

  // Paper gets every matching row, not only the page on screen.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  const size = printing ? Infinity : pageSize;

  const values = useMemo(() => rows.map((r) => r.values), [rows]);
  const order = useMemo(() => visibleRows(values, query, sort, locale), [values, query, sort, locale]);
  const pages = Math.max(1, Math.ceil(order.length / size));
  const current = Math.min(page, pages - 1);
  const shown = size === Infinity ? order : order.slice(current * size, (current + 1) * size);
  const cols = columns.map((c, i) => ({ ...c, i })).filter((c) => c.primary || !hidden.includes(c.key));
  const others = cols.filter((c) => !c.primary);
  // One hidden field would not be worth a button.
  const extra = new Set(others.length > CARD_FIELDS + 1 ? others.slice(CARD_FIELDS).map((c) => c.key) : []);
  const selected = order.filter((i) => picked.has(rows[i]!.id));
  const allShown = shown.length > 0 && shown.every((i) => picked.has(rows[i]!.id));

  const pick = (ids: string[], on: boolean) =>
    setPicked((before) => {
      const next = new Set(before);
      ids.forEach((x) => (on ? next.add(x) : next.delete(x)));
      return next;
    });

  const sortBy = (column: number) => {
    setSort((s) => {
      if (s?.column !== column) return { column, descending: false };
      return s.descending ? null : { column, descending: true };
    });
    setPage(0);
  };

  const download = () => {
    const list = selected.length ? selected : order;
    const csv = toCsv([
      cols.map((c) => c.label),
      ...list.map((i) => cols.map((c) => values[i]![c.i] ?? null)),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const small = `${buttonSecondary} ${buttonSm}`;
  return (
    <div data-table={tableId}>
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border)] px-4 py-3 sm:px-6 print:hidden">
        <label htmlFor={`${id}-q`} className="sr-only">
          {t('table.filter')}
        </label>
        <span className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-56 sm:flex-1">
          <Search
            aria-hidden
            size={15}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]"
          />
          <input
            id={`${id}-q`}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder={t('table.filter')}
            className={cn(inputClass, 'min-h-9 ps-9')}
          />
        </span>
        {sortable ? (
          // Phone cards have no headings to press. The label stands beside the list, so the list's
          // name is "Sort by" and not every column name among its choices.
          <div className="flex w-full items-center gap-2 text-[13px] text-[var(--color-text-muted)] md:hidden">
            <label htmlFor={`${id}-sort`} className="shrink-0">
              {t('table.sort')}
            </label>
            <select
              id={`${id}-sort`}
              data-sort
              className={cn(inputClass, 'min-w-0 flex-1')}
              value={sort ? `${sort.column}:${sort.descending ? 'd' : 'a'}` : ''}
              onChange={(e) => {
                const [column, direction] = e.target.value.split(':');
                setSort(e.target.value ? { column: Number(column), descending: direction === 'd' } : null);
                setPage(0);
              }}
            >
              <option value="">{t('table.sortDefault')}</option>
              {cols.flatMap((c) =>
                (['a', 'd'] as const).map((d) => (
                  <option key={`${c.key}:${d}`} value={`${c.i}:${d}`}>
                    {c.label} ({t(d === 'a' ? 'table.ascending' : 'table.descending')})
                  </option>
                )),
              )}
            </select>
          </div>
        ) : null}
        <span className="ms-auto flex flex-wrap items-center gap-2">
          {selected.length ? (
            <button type="button" className={small} onClick={() => setPicked(new Set())}>
              {tr('table.clearSelection', { n: selected.length })}
            </button>
          ) : null}
          <Dropdown.Root dir={locale === 'ar' ? 'rtl' : 'ltr'}>
            <Dropdown.Trigger className={small}>
              <Columns3 aria-hidden size={15} />
              {t('table.columns')}
            </Dropdown.Trigger>
            <Dropdown.Portal>
              <Dropdown.Content
                align="end"
                className="erp-pop z-50 min-w-48 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-1.5 text-[var(--color-text)] shadow-[var(--shadow-raised)]"
              >
                {columns
                  .filter((c) => !c.primary)
                  .map((c) => (
                    <Dropdown.CheckboxItem
                      key={c.key}
                      checked={!hidden.includes(c.key)}
                      onCheckedChange={() => toggleHidden(c.key)}
                      onSelect={(e) => e.preventDefault()}
                      className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm outline-none data-[highlighted]:bg-[var(--color-surface-muted)]"
                    >
                      <span className="flex size-4 items-center justify-center">
                        <Dropdown.ItemIndicator>
                          <Check aria-hidden size={15} />
                        </Dropdown.ItemIndicator>
                      </span>
                      {c.label}
                    </Dropdown.CheckboxItem>
                  ))}
              </Dropdown.Content>
            </Dropdown.Portal>
          </Dropdown.Root>
          {exportName ? (
            <button type="button" className={small} onClick={download} disabled={!order.length}>
              <Download aria-hidden size={15} />
              {selected.length ? tr('table.exportSelected', { n: selected.length }) : t('table.export')}
            </button>
          ) : null}
        </span>
      </div>
      <Table sticky={shown.length > 15} caption={caption}>
        <thead>
          <tr>
            {exportName ? (
              <th scope="col" className={cn(th, 'w-0 pe-0 print:hidden')}>
                <input
                  type="checkbox"
                  className="size-4 align-middle"
                  aria-label={t('table.selectPage')}
                  checked={allShown}
                  onChange={(e) =>
                    pick(
                      shown.map((i) => rows[i]!.id),
                      e.target.checked,
                    )
                  }
                />
              </th>
            ) : null}
            {cols.map((c) => {
              const on = sort?.column === c.i;
              const Icon = !on ? ArrowUpDown : sort.descending ? ArrowDown : ArrowUp;
              return (
                <th
                  key={c.key}
                  scope="col"
                  className={c.numeric ? thNum : th}
                  aria-sort={on ? (sort.descending ? 'descending' : 'ascending') : undefined}
                >
                  {!sortable ? (
                    c.label
                  ) : (
                    <button
                      type="button"
                      onClick={() => sortBy(c.i)}
                      className="group/sort inline-flex min-h-6 items-center gap-1 tracking-[inherit] uppercase hover:text-[var(--color-text)]"
                    >
                      {c.label}
                      <Icon
                        aria-hidden
                        size={12}
                        className={cn(
                          !on && 'opacity-0 group-hover/sort:opacity-60 group-focus-visible/sort:opacity-60',
                        )}
                      />
                    </button>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((i) => {
            const row = rows[i]!;
            return (
              <tr key={row.id} {...row.attrs} data-open={opened.has(row.id) || undefined}>
                {exportName ? (
                  <td data-select className={cn(td, 'w-0 pe-0 print:hidden')}>
                    <input
                      type="checkbox"
                      className="size-4"
                      aria-label={tr('table.selectRow', { name: String(row.values[0] ?? row.id) })}
                      checked={picked.has(row.id)}
                      onChange={(e) => pick([row.id], e.target.checked)}
                    />
                  </td>
                ) : null}
                {cols.map((c) =>
                  c.primary ? (
                    <th key={c.key} scope="row" className={cn(td, 'text-start font-medium')}>
                      {row.cells[c.i]}
                    </th>
                  ) : (
                    <td
                      key={c.key}
                      className={c.numeric ? tdNum : td}
                      // On phones the first fields show; the others open with the card's button.
                      data-extra={extra.has(c.key) || undefined}
                    >
                      {row.cells[c.i]}
                    </td>
                  ),
                )}
                {extra.size ? (
                  <td data-toggle className="hidden print:hidden">
                    <button
                      type="button"
                      aria-expanded={opened.has(row.id)}
                      className={cn(small, 'w-full')}
                      onClick={() =>
                        setOpened((before) => {
                          const next = new Set(before);
                          if (!next.delete(row.id)) next.add(row.id);
                          return next;
                        })
                      }
                    >
                      {t(opened.has(row.id) ? 'table.less' : 'table.more')}
                    </button>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
        {footer && !query ? <tfoot>{footer}</tfoot> : null}
      </Table>
      {!order.length ? (
        <p className="px-6 py-10 text-center text-sm text-[var(--color-text-muted)]">{t('table.noMatch')}</p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] px-4 py-3 text-[13px] text-[var(--color-text-muted)] sm:px-6 print:hidden">
        <p aria-live="polite">
          {tr('table.showing', { n: order.length, total: rows.length })}
          {limit && rows.length >= limit ? ` · ${tr('table.capped', { n: limit })}` : ''}
          {note ? ` · ${note}` : ''}
        </p>
        {pages > 1 ? (
          <span className="flex items-center gap-2">
            <button
              type="button"
              className={small}
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              {t('table.previous')}
            </button>
            <span>{tr('table.page', { n: current + 1, total: pages })}</span>
            <button
              type="button"
              className={small}
              disabled={current === pages - 1}
              onClick={() => setPage(current + 1)}
            >
              {t('common.next')}
            </button>
          </span>
        ) : null}
      </div>
    </div>
  );
}
