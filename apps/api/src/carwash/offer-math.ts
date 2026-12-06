import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

/**
 * The order discount (as the percentage the invoice uses) that takes `percent` off one service,
 * or off the whole order. Null when there is nothing priced for it to come off.
 */
export function offerPct(
  percent: Dec,
  targetServiceId: string | null,
  lines: { serviceId: string; price: Dec }[],
): Dec | null {
  const total = lines.reduce((n, l) => n.plus(l.price), new D(0));
  const target = targetServiceId
    ? lines.filter((l) => l.serviceId === targetServiceId).reduce((n, l) => n.plus(l.price), new D(0))
    : total;
  if (target.isZero() || percent.lessThanOrEqualTo(0)) return null;
  if (target.equals(total)) return percent;
  const off = target.times(percent).dividedBy(100).toDecimalPlaces(2, D.ROUND_HALF_UP);
  return off.times(100).dividedBy(total).toDecimalPlaces(4, D.ROUND_HALF_UP);
}

/** Whole points for money spent; part points are not given. */
export const pointsFor = (spent: Dec, perUnit: Dec): number => spent.times(perUnit).floor().toNumber();
