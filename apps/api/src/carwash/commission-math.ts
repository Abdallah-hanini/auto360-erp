import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const round = (d: Dec) => d.toDecimalPlaces(2, D.ROUND_HALF_UP);

export interface CommissionRule {
  id: string;
  serviceId: string | null;
  kind: string;
  value: Dec;
  /** YYYY-MM-DD */
  effectiveFrom: string;
  createdAt: Date;
}

/**
 * The rule for a service on a day (docs/CAR_WASH.md, slice 5): the service's own rule comes before
 * the rule for every service; among those, the latest start date, then the latest entered.
 */
export function ruleFor(rules: CommissionRule[], serviceId: string, date: string): CommissionRule | null {
  const inForce = rules.filter((r) => r.effectiveFrom <= date);
  const own = inForce.filter((r) => r.serviceId === serviceId);
  const pool = own.length ? own : inForce.filter((r) => r.serviceId === null);
  return (
    [...pool].sort(
      (a, b) =>
        b.effectiveFrom.localeCompare(a.effectiveFrom) || b.createdAt.getTime() - a.createdAt.getTime(),
    )[0] ?? null
  );
}

/** The price a percentage is taken from: after the order's discount, before tax. */
export function commissionBase(
  price: Dec,
  discountPct: Dec,
  taxPct: Dec | null,
  pricesIncludeTax: boolean,
): Dec {
  const sold = price.times(new D(100).minus(discountPct)).dividedBy(100);
  return round(pricesIncludeTax && taxPct ? sold.times(100).dividedBy(taxPct.plus(100)) : sold);
}

export const commissionFor = (rule: Pick<CommissionRule, 'kind' | 'value'>, base: Dec): Dec =>
  rule.kind === 'fixed' ? round(rule.value) : round(base.times(rule.value).dividedBy(100));

/** Equal shares to the cent; the cents that do not divide go to the first people. They add up. */
export function shares(amount: Dec, people: number): Dec[] {
  const cents = amount.times(100).toNumber();
  const each = Math.floor(cents / people);
  const extra = cents - each * people;
  return Array.from({ length: people }, (_, i) => new D(each + (i < extra ? 1 : 0)).dividedBy(100));
}
