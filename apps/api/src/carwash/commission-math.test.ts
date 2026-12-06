import { Prisma } from '@prisma/client';
import { commissionBase, commissionFor, ruleFor, shares, type CommissionRule } from './commission-math';

const d = (v: string | number) => new Prisma.Decimal(v);
const rule = (id: string, serviceId: string | null, effectiveFrom: string, at = 0): CommissionRule => ({
  id,
  serviceId,
  kind: 'fixed',
  value: d(1),
  effectiveFrom,
  createdAt: new Date(at),
});

describe('which rule applies', () => {
  const rules = [
    rule('all-old', null, '2026-01-01'),
    rule('all-new', null, '2026-03-01'),
    rule('body', 'BODY', '2026-02-01'),
    rule('body-fixed-later-same-day', 'BODY', '2026-02-01', 5),
  ];
  it('prefers the service’s own rule, then the latest start, then the latest entered', () => {
    expect(ruleFor(rules, 'BODY', '2026-04-01')!.id).toBe('body-fixed-later-same-day');
    expect(ruleFor(rules, 'VAC', '2026-04-01')!.id).toBe('all-new');
    expect(ruleFor(rules, 'BODY', '2026-01-15')!.id).toBe('all-old');
    expect(ruleFor(rules, 'BODY', '2025-12-31')).toBeNull();
  });
});

describe('amounts', () => {
  it('takes a percentage after discount and before tax', () => {
    expect(commissionBase(d(30), d(0), d(5), false).toFixed(2)).toBe('30.00');
    expect(commissionBase(d(30), d(10), d(5), false).toFixed(2)).toBe('27.00');
    expect(commissionBase(d('31.50'), d(0), d(5), true).toFixed(2)).toBe('30.00');
    expect(commissionBase(d(30), d(100), null, false).toFixed(2)).toBe('0.00');
    expect(commissionFor({ kind: 'percent', value: d('12.5') }, d(27)).toFixed(2)).toBe('3.38');
    expect(commissionFor({ kind: 'fixed', value: d(4) }, d(0)).toFixed(2)).toBe('4.00');
  });
  it('shares to the cent without losing or inventing any', () => {
    expect(shares(d('10.00'), 3).map((x) => x.toFixed(2))).toEqual(['3.34', '3.33', '3.33']);
    expect(shares(d('0.01'), 2).map((x) => x.toFixed(2))).toEqual(['0.01', '0.00']);
    expect(shares(d(0), 2).map((x) => x.toFixed(2))).toEqual(['0.00', '0.00']);
  });
});
