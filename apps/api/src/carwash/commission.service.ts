import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CreateWashCommissionRuleInput, WashCommissionQuery } from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { salesPricing } from '../billing/sales-pricing';
import { forbidden, notFound, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import { isoDate } from '../settings/effective';
import { localTime, zonedInstant } from '../workshop/scheduling';
import type { WashCommissionReportDto, WashCommissionRulesDto } from './carwash.dto';
import { commissionBase, commissionFor, ruleFor, shares } from './commission-math';

type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;
/** Lines listed on screen; the totals always cover the whole period. */
const LISTED = 500;

/**
 * Commissions (docs/CAR_WASH.md, slice 5): worked out and written down once, when a wash is
 * completed, from the rule in force that day. Nothing is posted or paid; the report shows what was
 * earned and why. Rules are only ever added, from today or later, so the past does not change.
 */
@Injectable()
export class WashCommissionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  private async today(companyId: string) {
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    return { company: c, today: localTime(new Date(), c.timezone).date };
  }

  private async rulesOf(db: Tx | PrismaService, companyId: string) {
    const rows = await db.washCommissionRule.findMany({ where: { companyId } });
    return rows.map((r) => ({ ...r, effectiveFrom: isoDate(r.effectiveFrom) }));
  }

  private async canConfigure(p: Principal, companyId: string) {
    const grants = await this.authz.grants(p.userId, companyId);
    return !!resolveScope(companyId, 'carwash.setup.manage', grants)?.allBranches;
  }

  async rules(scope: CompanyScope, p: Principal): Promise<WashCommissionRulesDto> {
    const { today } = await this.today(scope.companyId);
    const [rules, services, canManage] = await Promise.all([
      this.rulesOf(this.prisma, scope.companyId),
      this.prisma.washService.findMany({ where: { companyId: scope.companyId }, orderBy: { name: 'asc' } }),
      this.canConfigure(p, scope.companyId),
    ]);
    const users = await this.names(rules.map((r) => r.createdBy));
    const inForce = new Set(
      [...services.map((s) => s.id), ''].flatMap((id) => ruleFor(rules, id, today)?.id ?? []),
    );
    return {
      canManage,
      today,
      services: services.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name, nameAr: s.nameAr })),
      rules: [...rules]
        .sort(
          (a, b) =>
            b.effectiveFrom.localeCompare(a.effectiveFrom) || b.createdAt.getTime() - a.createdAt.getTime(),
        )
        .map((r) => {
          const s = services.find((x) => x.id === r.serviceId);
          return {
            id: r.id,
            serviceName: s?.name ?? null,
            serviceNameAr: s ? (s.nameAr ?? s.name) : null,
            kind: r.kind,
            value: r.value.toString(),
            effectiveFrom: r.effectiveFrom,
            inForce: inForce.has(r.id),
            createdByName: users.get(r.createdBy) ?? '—',
          };
        }),
    };
  }

  async addRule(scope: CompanyScope, p: Principal, input: CreateWashCommissionRuleInput, ctx: AuditContext) {
    if (!(await this.canConfigure(p, scope.companyId)))
      throw forbidden('Only car wash managers for the whole company set commissions');
    const { today } = await this.today(scope.companyId);
    if (input.effectiveFrom < today) throw unprocessable('A rule starts today or later');
    if (input.serviceId) {
      const s = await this.prisma.washService.findFirst({
        where: { id: input.serviceId, companyId: scope.companyId },
      });
      if (!s) throw unprocessable('serviceId is not a service of this company');
    }
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.washCommissionRule.create({
        data: {
          companyId: scope.companyId,
          serviceId: input.serviceId,
          kind: input.kind,
          value: input.value,
          effectiveFrom: new Date(`${input.effectiveFrom}T00:00:00Z`),
          createdBy: p.userId,
        },
      });
      await writeAudit(tx, ctx, {
        action: 'carwash.commission.rule',
        entityType: 'wash_commission_rule',
        entityId: r.id,
        companyId: scope.companyId,
        after: input,
      });
    });
    return this.rules(scope, p);
  }

  /** Writes what a just-completed order earned, inside the transaction that completed it. */
  async record(tx: Tx, companyId: string, orderId: string) {
    const rules = await this.rulesOf(tx, companyId);
    if (!rules.length) return;
    const o = await tx.washOrder.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        lines: true,
        staff: { orderBy: { userId: 'asc' } },
        discount: true,
        company: { select: { timezone: true } },
      },
    });
    if (!o.staff.length) return;
    const date = localTime(o.closedAt ?? new Date(), o.company.timezone).date;
    const applying = o.lines.flatMap((line) => {
      const rule = ruleFor(rules, line.serviceId, date);
      return rule && !rule.value.isZero() ? [{ line, rule }] : [];
    });
    if (!applying.length) return;
    const pricing = applying.some((a) => a.rule.kind === 'percent')
      ? await salesPricing(tx, companyId, date)
      : null;
    // A discount still waiting for approval never reached an invoice, so it does not count.
    const d = o.discount;
    const allowed = d && (d.approvedBy || pricing?.limit.greaterThanOrEqualTo(d.pct));
    const pct = allowed ? d.pct : new D(0);
    const data = applying.flatMap(({ line, rule }) => {
      const base = commissionBase(line.price, pct, pricing?.taxPct ?? null, !!pricing?.pricesIncludeTax);
      const total = commissionFor(rule, base);
      return shares(total, o.staff.length).map((amount, i) => ({
        companyId,
        branchId: o.branchId,
        orderId,
        lineSeq: line.seq,
        userId: o.staff[i]!.userId,
        ruleId: rule.id,
        base,
        total,
        sharers: o.staff.length,
        amount,
        earnedOn: new Date(`${date}T00:00:00Z`),
      }));
    });
    await tx.washCommissionEntry.createMany({ data });
  }

  private async names(ids: string[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, displayName: true },
    });
    return new Map(users.map((u) => [u.id, u.displayName]));
  }

  async report(
    scope: CompanyScope,
    p: Principal,
    query: WashCommissionQuery,
  ): Promise<WashCommissionReportDto> {
    const { company, today } = await this.today(scope.companyId);
    const to = query.to ?? today;
    const from = query.from ?? `${to.slice(0, 8)}01`;
    if (from > to) throw unprocessable('The first day is after the last');
    if (query.branchId && !scope.allBranches && !scope.branchIds.includes(query.branchId))
      throw notFound('Branch');
    const grants = await this.authz.grants(p.userId, scope.companyId);
    const managed = resolveScope(scope.companyId, 'carwash.setup.manage', grants);
    const manages = !!managed && (managed.allBranches || managed.branchIds.length > 0);
    // Managers see everyone at the branches they manage; anyone else sees their own.
    const branches: Prisma.StringFilter | string | undefined =
      query.branchId ?? (scope.allBranches ? undefined : { in: scope.branchIds });
    const managedBranches =
      manages && !managed.allBranches ? { in: managed.branchIds } : (undefined as undefined);
    const own = manages ? undefined : p.userId;
    const limitTo = [
      ...(branches ? [{ branchId: branches }] : []),
      ...(managedBranches ? [{ branchId: managedBranches }] : []),
    ];
    const entries = await this.prisma.washCommissionEntry.findMany({
      where: {
        companyId: scope.companyId,
        AND: limitTo,
        userId: own,
        earnedOn: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) },
      },
      include: { order: { select: { number: true, lines: true } }, rule: true },
      orderBy: [{ earnedOn: 'desc' }, { createdAt: 'desc' }, { lineSeq: 'asc' }, { userId: 'asc' }],
    });
    const done = await this.prisma.washOrder.findMany({
      where: {
        companyId: scope.companyId,
        AND: limitTo,
        status: 'completed',
        closedAt: {
          gte: zonedInstant(from, 0, company.timezone),
          lt: zonedInstant(to, 24 * 60, company.timezone),
        },
        ...(own ? { staff: { some: { userId: own } } } : {}),
      },
      select: {
        startedAt: true,
        readyAt: true,
        staff: { select: { userId: true } },
        events: { where: { kind: 'qc_failed' }, select: { id: true } },
      },
    });
    const people = new Set([
      ...entries.map((e) => e.userId),
      ...done.flatMap((o) => o.staff.map((s) => s.userId)).filter((id) => !own || id === own),
    ]);
    const names = await this.names([...people]);
    const staff = [...people].map((userId) => {
      const mine = done.filter((o) => o.staff.some((s) => s.userId === userId));
      const timed = mine.filter((o) => o.startedAt && o.readyAt);
      const minutes = timed.reduce((n, o) => n + (o.readyAt!.getTime() - o.startedAt!.getTime()) / 60_000, 0);
      return {
        userId,
        name: names.get(userId) ?? '—',
        washes: mine.length,
        averageMinutes: timed.length ? Math.round(minutes / timed.length) : null,
        sentBack: mine.filter((o) => o.events.length).length,
        amount: entries
          .filter((e) => e.userId === userId)
          .reduce((n, e) => n.plus(e.amount), new D(0))
          .toFixed(2),
      };
    });
    return {
      from,
      to,
      currency: company.baseCurrency,
      everyone: manages,
      total: entries.reduce((n, e) => n.plus(e.amount), new D(0)).toFixed(2),
      staff: staff.sort((a, b) => a.name.localeCompare(b.name)),
      entryCount: entries.length,
      entries: entries.slice(0, LISTED).map((e) => {
        const line = e.order.lines.find((l) => l.seq === e.lineSeq)!;
        return {
          orderId: e.orderId,
          orderNumber: e.order.number,
          date: isoDate(e.earnedOn),
          serviceName: line.name,
          serviceNameAr: line.nameAr ?? line.name,
          staffName: names.get(e.userId) ?? '—',
          ruleKind: e.rule.kind,
          ruleValue: e.rule.value.toString(),
          base: e.base.toFixed(2),
          total: e.total.toFixed(2),
          sharers: e.sharers,
          amount: e.amount.toFixed(2),
        };
      }),
    };
  }
}
