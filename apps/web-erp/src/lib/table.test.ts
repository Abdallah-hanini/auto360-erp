import { toCsv, visibleRows } from './table';

const rows = [
  ['B-10', 'Brake pad', '9.50'],
  ['B-2', 'Oil filter', '120.00'],
  ['A-1', 'Air filter', null],
];

describe('table helpers', () => {
  it('keeps the server order until a column is chosen', () => {
    expect(visibleRows(rows, '', null, 'en')).toEqual([0, 1, 2]);
  });

  it('filters on every word, ignoring case', () => {
    expect(visibleRows(rows, 'FILTER oil', null, 'en')).toEqual([1]);
    expect(visibleRows(rows, 'nothing', null, 'en')).toEqual([]);
  });

  it('orders decimals by size and codes naturally, with empty values last either way', () => {
    expect(visibleRows(rows, '', { column: 2, descending: false }, 'en')).toEqual([0, 1, 2]);
    expect(visibleRows(rows, '', { column: 2, descending: true }, 'en')).toEqual([1, 0, 2]);
    expect(visibleRows(rows, '', { column: 0, descending: false }, 'en')).toEqual([2, 1, 0]);
  });

  it('quotes CSV cells and disarms formulas but not negative amounts', () => {
    expect(toCsv([['a "b"', '=1+1', '-5.00', null]])).toBe('\uFEFF"a ""b""","\'=1+1","-5.00",""\r\n');
  });
});
