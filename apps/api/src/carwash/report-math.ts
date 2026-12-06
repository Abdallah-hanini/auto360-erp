import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

/**
 * An invoice's amount spread over what was sold, in proportion to the prices, to the cent: the
 * parts always add up to the amount.
 */
export function apportion(amount: Dec, weights: Dec[]): Dec[] {
  const total = weights.reduce((n, w) => n.plus(w), new D(0));
  if (total.isZero()) return weights.map(() => new D(0));
  const cents = amount.times(100).toDecimalPlaces(0, D.ROUND_HALF_UP);
  const exact = weights.map((w) => cents.times(w).dividedBy(total));
  const out = exact.map((x) => x.floor());
  let rest = cents.minus(out.reduce((n, x) => n.plus(x), new D(0))).toNumber();
  // The cents left over go to the largest remainders, earlier lines first.
  const order = exact
    .map((x, i) => ({ i, r: x.minus(out[i]!) }))
    .sort((a, b) => b.r.comparedTo(a.r) || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    out[i] = out[i]!.plus(1);
    rest -= 1;
  }
  return out.map((x) => x.dividedBy(100));
}

/** Whole minutes on average, or null with nothing to average. */
export function averageMinutes(spans: [Date | null, Date | null][]): number | null {
  const done = spans.flatMap(([a, b]) => (a && b ? [(b.getTime() - a.getTime()) / 60_000] : []));
  return done.length ? Math.round(done.reduce((n, x) => n + x, 0) / done.length) : null;
}
