import { Prisma } from '@prisma/client';
import { apportion, averageMinutes } from './report-math';

const d = (v: string | number) => new Prisma.Decimal(v);
const text = (list: Prisma.Decimal[]) => list.map((x) => x.toFixed(2));

describe('spreading an invoice over its services', () => {
  it('follows the prices and adds up to the cent', () => {
    expect(text(apportion(d(100), [d(1), d(1), d(1)]))).toEqual(['33.34', '33.33', '33.33']);
    expect(text(apportion(d('27.00'), [d(20), d(10)]))).toEqual(['18.00', '9.00']);
    expect(text(apportion(d('0.01'), [d(1), d(3)]))).toEqual(['0.00', '0.01']);
    expect(text(apportion(d(50), [d(0), d(5)]))).toEqual(['0.00', '50.00']);
    expect(text(apportion(d(50), [d(0)]))).toEqual(['0.00']);
  });
});

describe('average durations', () => {
  it('ignores what never finished', () => {
    const at = (m: number) => new Date(m * 60_000);
    expect(
      averageMinutes([
        [at(0), at(10)],
        [at(0), at(21)],
        [at(0), null],
      ]),
    ).toBe(16);
    expect(averageMinutes([[null, at(1)]])).toBeNull();
  });
});
