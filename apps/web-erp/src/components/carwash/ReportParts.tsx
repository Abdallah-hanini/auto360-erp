import { groupDigits } from '@erp/localization';
import type { ReactNode } from 'react';
import { EmptyState, Table, td, tdNum, th, thNum } from '@/components/ui';

/** A plain figures table: the first column is the name, the rest are figures. */
export function Figures({
  caption,
  columns,
  rows,
  empty,
}: {
  caption: string;
  columns: string[];
  rows: { key: string; cells: ReactNode[] }[];
  empty: string;
}) {
  if (!rows.length) return <EmptyState title={empty} />;
  return (
    <Table caption={caption}>
      <thead>
        <tr>
          {columns.map((c, i) => (
            <th key={c} scope="col" className={i ? thNum : th}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} data-row={r.key}>
            {r.cells.map((c, i) => (
              <td key={i} className={i ? tdNum : td}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export const amount = (v: string | null) => (v === null ? '—' : <bdi dir="ltr">{groupDigits(v)}</bdi>);
