import { Injectable } from '@nestjs/common';
import { Prisma, type WashOffer } from '@prisma/client';
import type {
  ApplyWashOfferInput,
  CreateWashOfferInput,
  WashLoyaltyAdjustInput,
  WashOfferActionInput,
} from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { salesPricing } from '../billing/sales-pricing';
import { conflict, forbidden, notFound, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import { isoDate } from '../settings/effective';
import { localTime } from '../workshop/scheduling';
import type { WashOffersDto, WashOrderOffersDto } from './carwash.dto';
import { commissionBase } from './commission-math';
import { offerPct, pointsFor } from './offer-math';

type Tx = Prisma.TransactionClient;
const day = (d: string) => new Date(`${d}T00:00:00Z`);
const BALANCES = 200;

const runs = (o: WashOffer, date: string) =>
  !!o.approvedBy && !o.endedAt && isoDate(o.startsOn) <= date && (!o.endsOn || date <= isoDate(o.endsOn));

const statusOf = (o: WashOffer) => (o.endedAt ? 'ended' : o.approvedBy ? 'approved' : 'proposed');

/**
 * Promotions, visit rewards and points (docs/CAR_WASH.md, slice 7). An offer works only after
 * someone with pricing permission, other than its author, approves it; applying it then gives the
 * order's discount with that approval. Rewards are earned and spent in an append-only ledger. No
 * money is held for customers and nothing is posted for unspent rewards.
 */
@Injectable()
export class WashOfferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  private async rights(userId: string, companyId: string) {
    const grants = await this.authz.grants(userId, companyId);
    const wide = (permission: string) => !!resolveScope(companyId, permission, grants)?.allBranches;
    return { setup: wide('carwash.setup.manage'), pricing: wide('workshop.pricing.manage') };
  }

  private async today(db: Tx | PrismaService, companyId: string) {
    const c = await db.company.findUniqueOrThrow({ where: { id: companyId } });
    return { company: c, today: localTime(new Date(), c.timezone).date };
  }

  private async balance(db: Tx | PrismaService, offerId: string, customerId: string) {
    const r = await db.washLoyaltyEntry.aggregate({ where: { offerId, customerId }, _sum: { units: true } });
    return r._sum.units ?? 0;
  }

  /** One person at a time spends or corrects a customer's rewards. */
  private async lock(tx: Tx, offerId: string, customerId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${offerId}:${customerId}`}, 0))`;
  }

  async list(scope: CompanyScope, p: Principal): Promise<WashOffersDto> {
    const companyId = scope.companyId;
    const { today } = await this.today(this.prisma, companyId);
    const [offers, services, rights, balances] = await Promise.all([
      this.prisma.washOffer.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.washService.findMany({ where: { companyId }, orderBy: { name: 'asc' } }),
      this.rights(p.userId, companyId),
      this.prisma.washLoyaltyEntry.groupBy({
        by: ['offerId', 'customerId'],
        where: { companyId },
        _sum: { units: true },
        orderBy: [{ offerId: 'asc' }, { customerId: 'asc' }],
        take: BALANCES,
      }),
    ]);
    const [users, customers] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: offers.flatMap((o) => [o.createdBy, ...(o.approvedBy ? [o.approvedBy] : [])]) } },
        select: { id: true, displayName: true },
      }),
      // Customer names are for those who run the programme.
      rights.setup
        ? this.prisma.customer.findMany({
            where: { companyId, id: { in: balances.map((b) => b.customerId) } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);
    const who = (id: string | null) => (id ? (users.find((u) => u.id === id)?.displayName ?? '—') : null);
    const service = (id: string | null) => {
      const s = services.find((x) => x.id === id);
      return s ? { id: s.id, name: s.name, nameAr: s.nameAr } : null;
    };
    return {
      today,
      canCreate: rights.setup,
      services: services.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name, nameAr: s.nameAr })),
      offers: offers.map((o) => ({
        id: o.id,
        kind: o.kind,
        name: o.name,
        nameAr: o.nameAr,
        percent: o.percent.toString(),
        service: service(o.serviceId),
        earnService: service(o.earnServiceId),
        threshold: o.threshold,
        pointsPerUnit: o.pointsPerUnit?.toString() ?? null,
        startsOn: isoDate(o.startsOn),
        endsOn: o.endsOn ? isoDate(o.endsOn) : null,
        status: statusOf(o),
        running: runs(o, today),
        createdByName: who(o.createdBy)!,
        approvedByName: who(o.approvedBy),
        canApprove: statusOf(o) === 'proposed' && rights.pricing && o.createdBy !== p.userId,
        canEnd: statusOf(o) !== 'ended' && (rights.setup || rights.pricing),
      })),
      balances: balances
        .flatMap((b) => {
          const c = customers.find((x) => x.id === b.customerId);
          const o = offers.find((x) => x.id === b.offerId)!;
          return c
            ? [
                {
                  offerId: o.id,
                  offerName: o.name,
                  offerNameAr: o.nameAr,
                  customerId: c.id,
                  customerName: c.name,
                  units: b._sum.units ?? 0,
                },
              ]
            : [];
        })
        .sort((a, b) => a.customerName.localeCompare(b.customerName)),
    };
  }

  async create(scope: CompanyScope, p: Principal, input: CreateWashOfferInput, ctx: AuditContext) {
    if (!(await this.rights(p.userId, scope.companyId)).setup)
      throw forbidden('Only car wash managers for the whole company make offers');
    const { today } = await this.today(this.prisma, scope.companyId);
    if (input.startsOn < today) throw unprocessable('An offer starts today or later');
    for (const id of [input.serviceId, input.earnServiceId]) {
      if (!id) continue;
      if (!(await this.prisma.washService.findFirst({ where: { id, companyId: scope.companyId } })))
        throw unprocessable('That is not a service of this company');
    }
    await this.prisma.$transaction(async (tx) => {
      const o = await tx.washOffer.create({
        data: {
          companyId: scope.companyId,
          kind: input.kind,
          name: input.name,
          nameAr: input.nameAr ?? null,
          percent: input.percent,
          serviceId: input.serviceId,
          earnServiceId: input.kind === 'visits' ? input.earnServiceId : null,
          threshold: input.kind === 'promotion' ? null : input.threshold!,
          pointsPerUnit: input.kind === 'points' ? input.pointsPerUnit! : null,
          startsOn: day(input.startsOn),
          endsOn: input.endsOn ? day(input.endsOn) : null,
          createdBy: p.userId,
        },
      });
      await writeAudit(tx, ctx, {
        action: 'carwash.offer.create',
        entityType: 'wash_offer',
        entityId: o.id,
        companyId: scope.companyId,
        after: input,
      });
    });
    return this.list(scope, p);
  }

  async act(
    scope: CompanyScope,
    p: Principal,
    offerId: string,
    input: WashOfferActionInput,
    ctx: AuditContext,
  ) {
    const rights = await this.rights(p.userId, scope.companyId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM carwash.offer WHERE id = ${offerId}::uuid FOR UPDATE`;
      const o = await tx.washOffer.findFirst({ where: { id: offerId, companyId: scope.companyId } });
      if (!o) throw notFound('Offer');
      if (o.endedAt) throw conflict('This offer has ended');
      if (input.action === 'approve') {
        if (!rights.pricing) throw forbidden('Approving an offer needs pricing permission for the company');
        if (o.createdBy === p.userId) throw forbidden('You made this offer; another person must approve it');
        if (o.approvedBy) throw conflict('This offer is already approved');
        await tx.washOffer.update({
          where: { id: offerId },
          data: { approvedBy: p.userId, approvedAt: new Date() },
        });
      } else {
        if (!rights.setup && !rights.pricing) throw forbidden('You cannot end offers');
        await tx.washOffer.update({
          where: { id: offerId },
          data: { endedBy: p.userId, endedAt: new Date() },
        });
      }
      await writeAudit(tx, ctx, {
        action: `carwash.offer.${input.action}`,
        entityType: 'wash_offer',
        entityId: offerId,
        companyId: scope.companyId,
      });
    });
    return this.list(scope, p);
  }

  /** A correction by hand, with its reason. A repeated request changes nothing. */
  async adjust(
    scope: CompanyScope,
    p: Principal,
    offerId: string,
    input: WashLoyaltyAdjustInput,
    ctx: AuditContext,
  ) {
    if (!(await this.rights(p.userId, scope.companyId)).setup)
      throw forbidden('Only car wash managers for the whole company correct rewards');
    await this.prisma.$transaction(async (tx) => {
      const o = await tx.washOffer.findFirst({ where: { id: offerId, companyId: scope.companyId } });
      if (!o || o.kind === 'promotion') throw notFound('Reward programme');
      if (!(await tx.customer.findFirst({ where: { id: input.customerId, companyId: scope.companyId } })))
        throw notFound('Customer');
      await this.lock(tx, offerId, input.customerId);
      const done = await tx.washLoyaltyEntry.findFirst({
        where: { companyId: scope.companyId, idempotencyKey: input.idempotencyKey },
      });
      if (done) {
        if (done.offerId !== offerId || done.customerId !== input.customerId || done.units !== input.units)
          throw conflict('This request key was used for something else');
        return;
      }
      const have = await this.balance(tx, offerId, input.customerId);
      if (have + input.units < 0) throw unprocessable(`The customer has only ${have}`);
      const e = await tx.washLoyaltyEntry.create({
        data: {
          companyId: scope.companyId,
          offerId,
          customerId: input.customerId,
          kind: 'adjust',
          units: input.units,
          reason: input.reason,
          idempotencyKey: input.idempotencyKey,
          createdBy: p.userId,
        },
      });
      await writeAudit(tx, ctx, {
        action: 'carwash.loyalty.adjust',
        entityType: 'wash_loyalty_entry',
        entityId: e.id,
        companyId: scope.companyId,
        reason: input.reason,
        after: { customerId: input.customerId, units: input.units },
      });
    });
    return this.list(scope, p);
  }

  private async order(db: Tx | PrismaService, scope: CompanyScope, orderId: string) {
    const o = await db.washOrder.findFirst({
      where: { id: orderId, companyId: scope.companyId },
      include: { lines: true, discount: true },
    });
    if (!o || (!scope.allBranches && !scope.branchIds.includes(o.branchId))) throw notFound('Wash order');
    return o;
  }

  private async canApply(userId: string, companyId: string, branchId: string) {
    const grants = await this.authz.grants(userId, companyId);
    return ['carwash.order.manage', 'billing.invoice.manage'].some((permission) => {
      const s = resolveScope(companyId, permission, grants);
      return !!s && (s.allBranches || s.branchIds.includes(branchId));
    });
  }

  private async changeable(
    db: Tx | PrismaService,
    o: { id: string; status: string; collectedBy: string | null },
  ) {
    if (o.status === 'cancelled' || o.collectedBy) return false;
    return !(await db.invoice.findFirst({ where: { washOrderId: o.id, kind: 'invoice', credited: false } }));
  }

  async forOrder(scope: CompanyScope, p: Principal, orderId: string): Promise<WashOrderOffersDto> {
    const o = await this.order(this.prisma, scope, orderId);
    const { today } = await this.today(this.prisma, scope.companyId);
    const offers = await this.prisma.washOffer.findMany({
      where: { companyId: scope.companyId },
      orderBy: { name: 'asc' },
    });
    const applied = o.discount?.offerId ?? null;
    const open =
      (await this.changeable(this.prisma, o)) && (await this.canApply(p.userId, scope.companyId, o.branchId));
    const rows = await Promise.all(
      offers
        .filter((x) => runs(x, today) || x.id === applied)
        .map(async (x) => {
          const balance = x.threshold ? await this.balance(this.prisma, x.id, o.customerId) : null;
          const blocked =
            x.id === applied
              ? null
              : !offerPct(x.percent, x.serviceId, o.lines)
                ? 'service'
                : x.threshold && balance! < x.threshold
                  ? 'balance'
                  : null;
          return {
            id: x.id,
            kind: x.kind,
            name: x.name,
            nameAr: x.nameAr,
            percent: x.percent.toString(),
            balance,
            threshold: x.threshold,
            applied: x.id === applied,
            blocked,
            canApply: open && x.id !== applied && blocked === null,
          };
        }),
    );
    return { discountVersion: o.discount?.version ?? 0, offers: rows };
  }

  async apply(
    scope: CompanyScope,
    p: Principal,
    orderId: string,
    input: ApplyWashOfferInput,
    ctx: AuditContext,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM carwash.wash_order WHERE id = ${orderId}::uuid FOR UPDATE`;
      const o = await this.order(tx, scope, orderId);
      if (!(await this.canApply(p.userId, scope.companyId, o.branchId)))
        throw forbidden('You cannot give a discount on this order');
      if (!(await this.changeable(tx, o))) throw conflict('The money of this order can no longer change');
      if ((o.discount?.version ?? 0) !== input.version)
        throw conflict('The discount was changed by someone else; reload and try again');
      const { today } = await this.today(tx, scope.companyId);
      const offer = await tx.washOffer.findFirst({
        where: { id: input.offerId, companyId: scope.companyId },
      });
      if (!offer || !runs(offer, today)) throw unprocessable('This offer is not running today');
      if (o.discount?.offerId === offer.id) throw conflict('This offer is already on the order');
      const pct = offerPct(offer.percent, offer.serviceId, o.lines);
      if (!pct) throw unprocessable('The order does not include what this offer takes money off');
      await this.giveBack(tx, o, p.userId);
      if (offer.threshold) {
        await this.lock(tx, offer.id, o.customerId);
        const have = await this.balance(tx, offer.id, o.customerId);
        if (have < offer.threshold)
          throw unprocessable(`The customer has ${have} of the ${offer.threshold} needed`);
        await tx.washLoyaltyEntry.create({
          data: {
            companyId: scope.companyId,
            offerId: offer.id,
            customerId: o.customerId,
            orderId,
            kind: 'redeem',
            units: -offer.threshold,
            createdBy: p.userId,
          },
        });
      }
      // The approval travels with the offer; the audit and the event keep who applied it.
      const data = {
        pct,
        reason: offer.name,
        offerId: offer.id,
        setBy: offer.createdBy,
        approvedBy: offer.approvedBy,
        approvedAt: offer.approvedAt,
      };
      if (o.discount)
        await tx.washDiscount.update({ where: { orderId }, data: { ...data, version: { increment: 1 } } });
      else await tx.washDiscount.create({ data: { orderId, companyId: scope.companyId, ...data } });
      await tx.washOrderEvent.create({
        data: {
          companyId: scope.companyId,
          orderId,
          kind: 'discount_set',
          fromStatus: o.status,
          toStatus: o.status,
          note: `${offer.name} · ${pct.toFixed(2)} %`,
          actorId: p.userId,
          createdAt: new Date(),
        },
      });
      if (o.status !== 'completed')
        await tx.washOrder.update({ where: { id: orderId }, data: { version: { increment: 1 } } });
      await writeAudit(tx, ctx, {
        action: 'carwash.offer.apply',
        entityType: 'wash_order',
        entityId: orderId,
        companyId: scope.companyId,
        branchId: o.branchId,
        after: { offerId: offer.id, discountPct: pct.toFixed(4) },
      });
    });
    return this.forOrder(scope, p, orderId);
  }

  /**
   * Returns what an order spent, when its offer comes off or the order is cancelled. Does nothing
   * when nothing is owed back.
   */
  async giveBack(tx: Tx, o: { id: string; companyId: string; customerId: string }, actorId: string) {
    const spent = await tx.washLoyaltyEntry.groupBy({
      by: ['offerId'],
      where: { orderId: o.id, kind: { in: ['redeem', 'return'] } },
      _sum: { units: true },
    });
    for (const s of spent) {
      const owed = -(s._sum.units ?? 0);
      if (owed <= 0) continue;
      await this.lock(tx, s.offerId, o.customerId);
      await tx.washLoyaltyEntry.create({
        data: {
          companyId: o.companyId,
          offerId: s.offerId,
          customerId: o.customerId,
          orderId: o.id,
          kind: 'return',
          units: owed,
          createdBy: actorId,
        },
      });
    }
  }

  /** What a wash handed over paid earns, inside the transaction that handed it over. */
  async earn(tx: Tx, companyId: string, orderId: string, actorId: string) {
    const { today } = await this.today(tx, companyId);
    const programmes = (
      await tx.washOffer.findMany({ where: { companyId, kind: { in: ['visits', 'points'] } } })
    ).filter((x) => runs(x, today));
    if (!programmes.length) return;
    const o = await tx.washOrder.findUniqueOrThrow({
      where: { id: orderId },
      include: { lines: true, discount: true },
    });
    const pricing = programmes.some((x) => x.kind === 'points')
      ? await salesPricing(tx, companyId, today)
      : null;
    const d = o.discount;
    const allowed = d && (d.approvedBy || pricing?.limit.greaterThanOrEqualTo(d.pct));
    for (const x of programmes) {
      // A wash paid for by this programme's reward does not count towards the next.
      if (d?.offerId === x.id) continue;
      const units =
        x.kind === 'visits'
          ? !x.earnServiceId || o.lines.some((l) => l.serviceId === x.earnServiceId)
            ? 1
            : 0
          : pointsFor(
              commissionBase(
                o.total,
                allowed ? d.pct : new Prisma.Decimal(0),
                pricing!.taxPct,
                pricing!.pricesIncludeTax,
              ),
              x.pointsPerUnit!,
            );
      if (units <= 0) continue;
      await tx.washLoyaltyEntry.create({
        data: {
          companyId,
          offerId: x.id,
          customerId: o.customerId,
          orderId,
          kind: 'earn',
          units,
          createdBy: actorId,
        },
      });
    }
  }
}
