import { Prisma } from '@prisma/client';
import { unprocessable } from '../common/errors';
import { effectiveOn, isoDate } from '../settings/effective';

/**
 * The sales tax and the discount limit in force on `date`, as the accountant and the owner set
 * them. Quotes and car wash invoices are priced with the same rules.
 */
export async function salesPricing(db: Prisma.TransactionClient, companyId: string, date: string) {
  const [tax, settings] = await Promise.all([
    db.taxSettings.findUnique({
      where: { companyId },
      include: { defaultTaxCode: { include: { rates: true } } },
    }),
    db.pricingSettings.findUnique({ where: { companyId } }),
  ]);
  const code = tax?.defaultTaxCode ?? null;
  const rate = code
    ? effectiveOn(
        code.rates.map((r) => ({ ...r, effectiveFrom: isoDate(r.effectiveFrom) })),
        date,
      )
    : null;
  if (code && !rate)
    throw unprocessable(`Tax ${code.code} has no rate on ${date}; the accountant must add one`);
  return {
    taxCodeId: code?.id ?? null,
    taxCode: code?.code ?? null,
    taxPct: rate?.ratePct ?? null,
    pricesIncludeTax: tax?.pricesIncludeTax ?? false,
    limit: settings?.managerDiscountLimitPct ?? new Prisma.Decimal(0),
  };
}
