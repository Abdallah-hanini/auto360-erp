import { createTranslator, type MessageKey } from '@erp/localization';
import type { ReactNode } from 'react';

export type WashSheetCompany = {
  name: string;
  nameAr: string | null;
  address: string | null;
  addressAr: string | null;
  phone: string | null;
  logoSrc: string | null;
};

/** Values the system already knows; everything left empty is written by hand. */
export type WashSheetValues = {
  date?: string;
  time?: string;
  name?: string;
  mobile?: string;
  model?: string;
  plate?: string;
};

const en = createTranslator('en');
const ar = createTranslator('ar');

/** The wash table of the paper sheet: a vehicle group and the washes offered for it. */
const ROWS: { type: string; kinds: string[] }[] = [
  { type: 'saloon4x4', kinds: ['auto'] },
  { type: 'saloon', kinds: ['body', 'jack'] },
  { type: 'smallSuv', kinds: ['body', 'jack'] },
  { type: 'bigSuv', kinds: ['body', 'jack'] },
  { type: 'truck', kinds: ['grease', 'noGrease'] },
  { type: 'other', kinds: [''] },
];

export type WashSheetPriced = {
  number: string;
  /** Amounts by table cell ("saloon-body"), see washSheetCell. */
  amounts: Record<string, string[]>;
  /** Services without a line of their own on the paper. */
  other: { name: string; amount: string }[];
  totals: { key: string; value: string }[];
};

const TYPE_OF: Record<string, string> = {
  saloon: 'saloon',
  suv_small: 'smallSuv',
  suv_big: 'bigSuv',
  truck: 'truck',
};

/** Which cell of the paper table a service is written in; null: under "Other services". */
export function washSheetCell(vehicleClass: string, row: string | null): string | null {
  if (row === 'auto') return vehicleClass === 'truck' ? null : 'saloon4x4-auto';
  const type = TYPE_OF[vehicleClass];
  const kind = row === 'no_grease' ? 'noGrease' : row;
  const found = ROWS.find((r) => r.type === type);
  return kind && found?.kinds.includes(kind) ? `${type}-${kind}` : null;
}

const INK = 'border-[#1f2430]';
const FILL = 'bg-[#fbe9df]';
const ORANGE = 'text-[#e8661b]';

const A = ({ k, className = '' }: { k: string; className?: string }) => (
  <span dir="rtl" lang="ar" className={className}>
    {ar(k as MessageKey)}
  </span>
);
const E = ({ k }: { k: string }) => <span>{en(k as MessageKey)}</span>;

/** English at the start, Arabic at the end, as printed on the paper. */
const Both = ({ k }: { k: string }) => (
  <span className="flex items-center justify-between gap-2">
    <E k={k} />
    <A k={k} className="text-end" />
  </span>
);

function Field({ k, value }: { k: string; value?: string }) {
  return (
    <div className="grid grid-cols-[4.9em_1fr_auto] items-end gap-2">
      <E k={k} />
      <span
        data-wash-field={k}
        className={`${FILL} block min-h-[2.1em] px-2 py-1 text-[1.15em] font-semibold break-words`}
      >
        <bdi>{value}</bdi>
      </span>
      <A k={k} className="max-w-[8em] text-end" />
    </div>
  );
}

const Box = () => <span aria-hidden className={`inline-block size-[1.25em] shrink-0 border ${INK}`} />;

/**
 * The car wash sheet, laid out like the company's printed pad: both languages side by side in
 * either interface language (so the layout is fixed left to right), on one A4 page.
 */
export function WashSheet({
  company,
  values,
  priced,
}: {
  company: WashSheetCompany;
  values: WashSheetValues;
  /** An invoice's number and amounts; without it they are left for the pen. */
  priced?: WashSheetPriced;
}) {
  return (
    <article
      dir="ltr"
      aria-label={en('wash.print')}
      data-sheet="wash"
      className="mx-auto flex max-w-[210mm] min-w-0 flex-col [overflow-wrap:anywhere] gap-[1.1em] print:gap-[0.8em] bg-white p-3 text-[10px] leading-snug text-[#1f2430] shadow-[var(--shadow-card)] [print-color-adjust:exact] sm:p-8 sm:text-[13px] print:max-w-none print:p-0 print:text-[10.5px] print:shadow-none"
    >
      <header className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        <div>
          <p className={`${ORANGE} text-[1.7em] leading-tight font-extrabold uppercase`}>{company.name}</p>
          {company.address ? <p className="whitespace-pre-line">{company.address}</p> : null}
          {company.phone ? <p>Tel.: {company.phone}</p> : null}
        </div>
        {company.logoSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by our own route with the session
          <img src={company.logoSrc} alt="" className="max-h-[7em] max-w-[8em] object-contain" />
        ) : (
          <span />
        )}
        <div dir="rtl" lang="ar">
          <p className="text-[1.8em] leading-tight font-extrabold">{company.nameAr ?? ''}</p>
          {company.addressAr ? <p className="whitespace-pre-line">{company.addressAr}</p> : null}
          {company.phone ? (
            <p>
              {ar('cust.phone')}: <bdi dir="ltr">{company.phone}</bdi>
            </p>
          ) : null}
        </div>
      </header>

      <div className="flex items-end justify-between gap-4">
        <p className="flex items-end gap-3 text-[1.15em] font-bold">
          <E k="wash.invoiceNo" />
          <span
            data-wash-number
            className={`inline-block min-w-[10em] border-b text-center text-[#c0261c] ${INK}`}
          >
            {priced?.number}
          </span>
        </p>
        <A k="wash.invoiceNo" className="text-[1.15em] font-bold" />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-5 gap-y-2">
        <Field k="wash.date" value={values.date} />
        <Field k="wash.model" value={values.model} />
        <Field k="wash.name" value={values.name} />
        <Field k="wash.plate" value={values.plate} />
        <Field k="wash.mobile" value={values.mobile} />
        <Field k="wash.time" value={values.time} />
      </div>

      <table className={`w-full table-fixed border-collapse border ${INK}`}>
        <colgroup>
          <col className="w-[41%]" />
          <col className="w-[39%]" />
          <col className="w-[20%]" />
        </colgroup>
        <thead>
          <tr>
            {['wash.vehicleType', 'wash.washType', 'wash.amount'].map((k) => (
              <th key={k} scope="col" className={`border ${INK} px-2 py-1.5 font-semibold`}>
                <Both k={k} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) =>
            row.kinds.map((kind, i) => (
              <tr key={`${row.type}-${kind}`} data-wash-row={row.type}>
                {i === 0 ? (
                  <th
                    scope="rowgroup"
                    rowSpan={row.kinds.length}
                    className={`border ${INK} ${FILL} px-2 py-1.5 text-start font-normal`}
                  >
                    <Both k={`wash.type.${row.type}`} />
                  </th>
                ) : null}
                <td className={`h-[2.5em] print:h-[2.25em] border ${INK} ${kind ? FILL : ''} px-2 py-1.5`}>
                  {kind ? <Both k={`wash.kind.${kind}`} /> : null}
                  {row.type === 'other' ? <bdi>{priced?.other.map((x) => x.name).join('، ')}</bdi> : null}
                </td>
                <td className={`border ${INK} px-2 text-end text-[1.15em] font-semibold`}>
                  <bdi dir="ltr">
                    {row.type === 'other'
                      ? priced?.other.map((x) => x.amount).join(' + ')
                      : priced?.amounts[`${row.type}-${kind}`]?.join(' + ')}
                  </bdi>
                </td>
              </tr>
            )),
          )}
        </tbody>
        {priced ? (
          <tfoot>
            {priced.totals.map((x) => (
              <tr key={x.key} data-wash-sum={x.key}>
                <th scope="row" colSpan={2} className={`border ${INK} px-2 py-0.5 font-semibold`}>
                  <Both k={x.key} />
                </th>
                <td className={`border ${INK} px-2 py-0.5 text-end font-semibold`}>
                  <bdi dir="ltr">{x.value}</bdi>
                </td>
              </tr>
            ))}
          </tfoot>
        ) : null}
      </table>

      <div className="grid grid-cols-[1fr_1fr] gap-5">
        <div className="flex flex-col items-center gap-1 text-center">
          <p>
            <E k="wash.damage" />
          </p>
          <CarDiagram />
          <p className="flex items-center gap-2">
            <E k="wash.noDamage" />
            <Box />
          </p>
          <p className="flex items-center gap-2">
            <Box />
            <Both k="wash.dust" />
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <Field k="wash.vehicleNo" />
          <ul className="flex flex-col gap-2">
            {['body', 'full', 'engine', 'vacuum'].map((s) => (
              <li key={s} className="flex items-center gap-2">
                <Box />
                <span className="flex-1">
                  <Both k={`wash.tick.${s}`} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <footer className={`border-t-4 border-[#fbe9df] pt-2`}>
        <div className="grid grid-cols-2 gap-5 text-[0.92em]">
          <Terms heading={<E k="wash.thanks" />}>
            {[1, 2, 3].map((n) => (
              <p key={n}>
                <E k={`wash.term${n}`} />
              </p>
            ))}
          </Terms>
          <div dir="rtl" lang="ar">
            <Terms heading={ar('wash.thanks')}>
              {[1, 2, 3].map((n) => (
                <p key={n}>{ar(`wash.term${n}` as MessageKey)}</p>
              ))}
            </Terms>
          </div>
        </div>
        <div className="mt-[3.5em] print:mt-[2.6em] flex justify-between gap-8">
          {['wash.operatorSignature', 'wash.customerSignature'].map((k) => (
            <p key={k} className="w-[16em] border-t border-dotted border-[#1f2430] pt-1 text-center">
              <A k={k} className="block" />
              <E k={k} />
            </p>
          ))}
        </div>
      </footer>
    </article>
  );
}

function Terms({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return (
    <div>
      <p className="text-[1.15em] font-bold">{heading}</p>
      {children}
    </div>
  );
}

/** One side of a saloon, drawn facing left; mirrored top to bottom for the other side. */
function Side() {
  return (
    <>
      <path d="M4 38 L6 24 Q22 20 44 19 Q60 4 84 3 L112 4 Q128 8 142 19 L170 22 Q176 26 175 38 L156 39 A14 14 0 0 0 128 39 L56 39 A14 14 0 0 0 28 39 Z" />
      <path d="M52 19 Q64 8 84 8 L90 8 L90 19 Z M96 8 L111 9 Q122 12 132 19 L96 19 Z" />
      <path d="M92 19 L92 36 M70 24 h8 M112 24 h8" />
      {[42, 142].map((x) => (
        <g key={x}>
          <circle cx={x} cy={39} r={11} />
          <circle cx={x} cy={39} r={5} />
        </g>
      ))}
    </>
  );
}

/** Right side, front, top, rear and left side of a car, for circling damage by pen. */
function CarDiagram() {
  const label = (x: number, y: number, k: string, turn: number) => (
    <text
      x={x}
      y={y}
      fontSize={8}
      textAnchor="middle"
      stroke="none"
      fill="currentColor"
      transform={`rotate(${turn} ${x} ${y})`}
    >
      {en(k as MessageKey)}
    </text>
  );
  return (
    <svg
      viewBox="0 0 260 196"
      role="img"
      aria-label={en('wash.damage')}
      className="w-full max-w-[27em] print:max-w-[23em]"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
    >
      <g transform="translate(40 55) scale(1 -1)">
        <Side />
      </g>
      <g transform="translate(40 142)">
        <Side />
      </g>
      {/* Front */}
      <path d="M22 70 q-8 2 -8 12 v34 q0 10 8 12 h10 v-58 Z M18 80 v8 M18 110 v8 M26 88 v22" />
      {/* Top */}
      <path d="M50 74 q-8 4 -8 25 q0 21 8 25 h150 q10 -4 10 -25 q0 -21 -10 -25 Z M84 77 l16 6 v32 l-16 6 q-6 -22 0 -44 Z M158 83 l18 -6 q6 22 0 44 l-18 -6 Z M100 83 h58 M100 115 h58 M52 80 l28 4 v30 l-28 4 M120 92 h14 v14 h-14 Z" />
      {/* Rear */}
      <path d="M222 70 h12 q8 2 8 12 v34 q0 10 -8 12 h-12 Z M226 76 h12 v14 h-12 Z M226 108 h12 v14 h-12 Z" />
      {label(10, 40, 'wash.right', -90)}
      {label(250, 40, 'wash.right', 90)}
      {label(7, 99, 'wash.front', -90)}
      {label(253, 99, 'wash.rear', 90)}
      {label(10, 162, 'wash.left', -90)}
      {label(250, 162, 'wash.left', 90)}
    </svg>
  );
}
