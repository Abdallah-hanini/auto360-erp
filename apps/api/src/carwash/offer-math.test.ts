import { Prisma } from '@prisma/client';
import { quoteTotals } from '../quotes/quote-math';
import { offerPct, pointsFor } from './offer-math';

const d = (v: string | number) => new Prisma.Decimal(v);
const lines = [
  { serviceId: 'BODY', price: d(30) },
  { serviceId: 'VAC', price: d(10) },
  { serviceId: 'FREE', price: d(0) },
];
const discount = (pct: Prisma.Decimal, prices: number[]) =>
  quoteTotals(
    prices.map((p) => ({ hours: d(1), rate: d(p), override: null })),
    pct,
    null,
    false,
  ).discount.toFixed(2);

describe('what an offer takes off', () => {
  it('is the whole order or exactly one service’s share of it, to the cent', () => {
    expect(offerPct(d(15), null, lines)!.toString()).toBe('15');
    expect(discount(offerPct(d(100), 'VAC', lines)!, [30, 10])).toBe('10.00');
    expect(discount(offerPct(d(50), 'BODY', lines)!, [30, 10])).toBe('15.00');
    const awkward = [
      { serviceId: 'A', price: d('333.33') },
      { serviceId: 'B', price: d('666.66') },
    ];
    expect(discount(offerPct(d(100), 'A', awkward)!, [333.33, 666.66])).toBe('333.33');
  });
  it('is nothing when the service is not on the order or has no price', () => {
    expect(offerPct(d(100), 'WAX', lines)).toBeNull();
    expect(offerPct(d(100), 'FREE', lines)).toBeNull();
  });
});

describe('points', () => {
  it('are whole', () => {
    expect(pointsFor(d('27.99'), d(1))).toBe(27);
    expect(pointsFor(d('30'), d('0.1'))).toBe(3);
    expect(pointsFor(d(0), d(5))).toBe(0);
  });
});
