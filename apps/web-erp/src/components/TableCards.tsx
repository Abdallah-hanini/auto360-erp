'use client';

import { useEffect, useRef } from 'react';

/**
 * Lets the table beside it read as cards on phones (styles in globals.css): every cell is labelled
 * with its column heading, and table roles are stated because the cards change the display type.
 * Nothing is hidden or copied; without JavaScript the table scrolls sideways as before.
 */
export function TableCards() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const table = ref.current?.parentElement?.querySelector('table');
    if (!table) return;
    const label = () => {
      const head = table.tHead;
      // Two rows of headings do not map onto one label per cell: such a table stays a table.
      if (!head || head.rows.length !== 1) return;
      const names: string[] = [];
      for (const c of head.rows[0]!.cells)
        for (let i = 0; i < c.colSpan; i++) names.push(c.textContent?.trim() ?? '');
      table.setAttribute('role', 'table');
      for (const section of [head, ...table.tBodies, table.tFoot]) {
        if (!section) continue;
        section.setAttribute('role', 'rowgroup');
        for (const row of section.rows) {
          row.setAttribute('role', 'row');
          let at = 0;
          for (const cell of row.cells) {
            if (section === head) cell.setAttribute('role', 'columnheader');
            else {
              cell.setAttribute('role', cell.tagName === 'TH' ? 'rowheader' : 'cell');
              const name = cell.colSpan > 1 ? '' : (names[at] ?? '');
              if (cell.dataset.label !== name) cell.dataset.label = name;
            }
            at += cell.colSpan;
          }
        }
      }
      table.dataset.stacked = '';
    };
    label();
    // Rows change with filtering, sorting and paging.
    const watch = new MutationObserver(label);
    watch.observe(table, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  return <span ref={ref} hidden />;
}
