import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { WashReportQuery } from '@erp/validation';
import { OPEN_WASH_STATUSES } from './lifecycle';
import type { CompanyScope } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { notFound, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { localTime, zonedInstant } from '../workshop/scheduling';
import type { WashReportDto } from './carwash.dto';
import { shares } from './commission-math';
import { apportion, averageMinutes } from './report-math';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
const money = (d: Dec) => d.toFixed(2);
const sum = (list: Dec[]) => list.reduce((n, x) => n.plus(x), new D(0));
const MAX_DAYS = 366;
const TOP = 10;
const LIVE_LISTED = 200;

const orderInclude = {
  lines: { orderBy: { seq: 'asc' }, include: { service: { select: { name: true, nameAr: true } } } },
  staff: { orderBy: { userId: 'asc' } },
} satisfies Prisma.WashOrderInclude;

interface Doc {
  kind: string;
  wash_order_id: string;
  customer_id: string;
  date: string;
  net: Dec;
  tax: Dec;
  discount: Dec;
  total: Dec;
  account: Dec;
}

const days = (from: string, to: string) => {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000)
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};

/**
 * Car wash figures (docs/CAR_WASH.md, slice 6). Operations come from wash orders on the company's
 * clock; money comes from posted wash invoices and credit notes by posting date, and is checked
 * against the wash revenue account. One definition serves the dashboard, the report and the file.
 */
@Injectable()
export class WashReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  async report(scope: CompanyScope, userId: string, query: WashReportQuery): Promise<WashReportDto> {
    const companyId = scope.companyId;
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const tz = company.timezone;
    const now = new Date();
    const today = localTime(now, tz).date;
    const to = query.to ?? today;
    const from = query.from ?? `${to.slice(0, 8)}01`;
    if (from > to) throw unprocessable('The first day is after the last');
    const period = days(from, to);
    if (period.length > MAX_DAYS) throw unprocessable('Choose at most a year');
    if (query.branchId && !scope.allBranches && !scope.branchIds.includes(query.branchId))
      throw notFound('Branch');

    const branches = await this.prisma.branch.findMany({
      where: {
        companyId,
        ...(query.branchId
          ? { id: query.branchId }
          : scope.allBranches
            ? {}
            : { id: { in: scope.branchIds } }),
      },
      orderBy: { code: 'asc' },
    });
    if (query.branchId && !branches.length) throw notFound('Branch');
    const branchIds = branches.map((b) => b.id);
    const wholeCompany = !query.branchId && scope.allBranches;

    const grants = await this.authz.grants(userId, companyId);
    const covers = (permission: string) => {
      const s = resolveScope(companyId, permission, grants);
      if (!s) return false;
      return s.allBranches || (!wholeCompany && branchIds.every((id) => s.branchIds.includes(id)));
    };
    const seesMoney = covers('reports.financial.read');
    const manages = covers('carwash.setup.manage');

    const inBranches = { companyId, branchId: { in: branchIds } };
    const filter: Prisma.WashOrderWhereInput = {
      ...(query.serviceId ? { lines: { some: { serviceId: query.serviceId } } } : {}),
      ...(query.staffId ? { staff: { some: { userId: query.staffId } } } : {}),
    };
    const filtered = !!(query.serviceId || query.staffId);
    const start = zonedInstant(from, 0, tz);
    const end = zonedInstant(to, 24 * 60, tz);
    const within = { gte: start, lt: end };
    const dayOf = (at: Date) => localTime(at, tz).date;

    const snapshot = await this.prisma.$transaction(
      async (tx) => {
        const orders = await tx.washOrder.findMany({
          where: {
            ...inBranches,
            ...filter,
            OR: [{ createdAt: within }, { closedAt: within }, { startedAt: within }],
          },
          include: orderInclude,
          orderBy: { createdAt: 'asc' },
        });
        const live = await tx.washOrder.findMany({
          where: { ...inBranches, ...filter, status: { in: [...OPEN_WASH_STATUSES] } },
          include: {
            vehicle: { select: { plate: true } },
            branch: { select: { code: true } },
          },
          orderBy: { createdAt: 'asc' },
        });
        const settings = await tx.postingSettings.findUnique({ where: { companyId } });
        const account = settings?.washRevenueAccountId ?? null;
        const docs = seesMoney
          ? await tx.$queryRaw<Doc[]>`
              SELECT i.kind, i.wash_order_id, i.customer_id, to_char(j.posting_date, 'YYYY-MM-DD') AS date,
                     i.total - i.tax_amount AS net, i.tax_amount AS tax, i.discount_amount AS discount, i.total,
                     coalesce((SELECT sum(jl.credit - jl.debit) FROM accounting.journal_line jl
                                WHERE jl.journal_id = i.journal_id AND jl.account_id = ${account}::uuid), 0) AS account
                FROM workshop.invoice i JOIN accounting.journal j ON j.id = i.journal_id
               WHERE i.company_id = ${companyId}::uuid AND i.wash_order_id IS NOT NULL
                 AND i.branch_id = ANY(${branchIds}::uuid[])
                 AND j.posting_date BETWEEN ${from}::date AND ${to}::date
               ORDER BY j.posting_date, i.number`
          : [];
        const billed = docs.length
          ? await tx.washOrder.findMany({
              where: { id: { in: docs.map((x) => x.wash_order_id) }, ...filter },
              include: orderInclude,
            })
          : [];
        const [used] =
          seesMoney && !filtered
            ? await tx.$queryRaw<{ cost: Dec }[]>`
                SELECT coalesce(sum(CASE WHEN m.kind = 'return' THEN -abs(m.value) ELSE abs(m.value) END), 0) AS cost
                  FROM inventory.stock_movement m JOIN accounting.journal j ON j.id = m.journal_id
                 WHERE m.company_id = ${companyId}::uuid AND m.wash_order_id IS NOT NULL
                   AND m.branch_id = ANY(${branchIds}::uuid[])
                   AND j.posting_date BETWEEN ${from}::date AND ${to}::date`
            : [{ cost: new D(0) }];
        const [ledger] =
          seesMoney && account && wholeCompany && !filtered
            ? await tx.$queryRaw<{ revenue: Dec }[]>`
                SELECT coalesce(sum(l.credit - l.debit), 0) AS revenue FROM reporting.ledger_line l
                 WHERE l.company_id = ${companyId}::uuid AND l.account_id = ${account}::uuid
                   AND l.posting_date BETWEEN ${from}::date AND ${to}::date`
            : [undefined];
        const earned = await tx.washCommissionEntry.findMany({
          where: {
            ...inBranches,
            earnedOn: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) },
            ...(manages ? {} : { userId }),
            ...(query.staffId ? { AND: [{ userId: query.staffId }] } : {}),
            ...(filtered ? { order: filter } : {}),
          },
          include: { order: { select: { lines: { select: { seq: true, serviceId: true } } } } },
        });
        return { orders, live, docs, billed, cost: used!.cost, ledger, earned };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    const { orders, docs, billed } = snapshot;
    // A car with people and a station given but not yet being washed is still waiting.
    const live = snapshot.live.map((o) => (o.status === 'assigned' ? { ...o, status: 'waiting' } : o));
    const inPeriod = (at: Date | null) => !!at && at >= start && at < end;
    const taken = orders.filter((o) => inPeriod(o.createdAt));
    const completed = orders.filter((o) => o.status === 'completed' && inPeriod(o.closedAt));
    const cancelled = orders.filter((o) => o.status === 'cancelled' && inPeriod(o.closedAt));
    const kept = taken.filter((o) => o.status !== 'cancelled');

    // Services sold, on orders taken in the period and not cancelled.
    const sold = new Map<string, { name: string; nameAr: string; kind: string; quantity: number }>();
    for (const o of kept)
      for (const l of o.lines) {
        if (query.serviceId && l.serviceId !== query.serviceId) continue;
        const s = sold.get(l.serviceId) ?? {
          name: l.service.name,
          nameAr: l.service.nameAr ?? l.service.name,
          kind: l.kind,
          quantity: 0,
        };
        s.quantity += 1;
        sold.set(l.serviceId, s);
      }

    // Money: each invoice spread over its services and the people who washed.
    const byService = new Map<string, Dec>();
    const byStaff = new Map<string, Dec>();
    const byCustomer = new Map<string, Dec>();
    const byDay = new Map<string, Dec>(period.map((d) => [d, new D(0)]));
    const counted: Doc[] = [];
    let unassigned = new D(0);
    const names = new Map<string, { name: string; nameAr: string; kind: string }>();
    for (const doc of docs) {
      const o = billed.find((x) => x.id === doc.wash_order_id);
      if (!o) continue;
      counted.push(doc);
      const sign = doc.kind === 'credit_note' ? -1 : 1;
      const lines = o.lines.filter((l) => l.price.greaterThan(0));
      const parts = apportion(
        new D(doc.net),
        lines.map((l) => l.price),
      );
      let amount = new D(0);
      lines.forEach((l, i) => {
        if (query.serviceId && l.serviceId !== query.serviceId) return;
        amount = amount.plus(parts[i]!);
        names.set(l.serviceId, {
          name: l.service.name,
          nameAr: l.service.nameAr ?? l.service.name,
          kind: l.kind,
        });
        byService.set(l.serviceId, (byService.get(l.serviceId) ?? new D(0)).plus(parts[i]!.times(sign)));
      });
      if (o.staff.length) {
        const each = shares(amount, o.staff.length);
        let mine = new D(0);
        o.staff.forEach((s, i) => {
          if (query.staffId && s.userId !== query.staffId) return;
          mine = mine.plus(each[i]!);
          byStaff.set(s.userId, (byStaff.get(s.userId) ?? new D(0)).plus(each[i]!.times(sign)));
        });
        if (query.staffId) amount = mine;
      } else unassigned = unassigned.plus(amount.times(sign));
      const signed = amount.times(sign);
      byDay.set(doc.date, (byDay.get(doc.date) ?? new D(0)).plus(signed));
      byCustomer.set(doc.customer_id, (byCustomer.get(doc.customer_id) ?? new D(0)).plus(signed));
    }
    const sales = sum([...byDay.values()]);
    const invoices = counted.filter((x) => x.kind === 'invoice');
    const credits = counted.filter((x) => x.kind === 'credit_note');
    const signedSum = (key: 'tax' | 'discount' | 'account') =>
      sum(counted.map((x) => new D(x[key]).times(x.kind === 'credit_note' ? -1 : 1)));
    // The account column is already signed: a credit note debits revenue.
    const fromDocs = sum(counted.map((x) => new D(x.account)));
    const standing = invoices.length - credits.length;
    const ledger = snapshot.ledger ? new D(snapshot.ledger.revenue) : null;

    // Customers served: those with an order taken in the period.
    const visits = new Map<string, number>();
    for (const o of kept) visits.set(o.customerId, (visits.get(o.customerId) ?? 0) + 1);
    const before = visits.size
      ? await this.prisma.washOrder.findMany({
          where: {
            companyId,
            customerId: { in: [...visits.keys()] },
            status: { not: 'cancelled' },
            createdAt: { lt: start },
          },
          distinct: ['customerId'],
          select: { customerId: true },
        })
      : [];
    const topIds = [...visits.entries()]
      .sort(
        (a, b) =>
          b[1] - a[1] ||
          (byCustomer.get(b[0])?.comparedTo(byCustomer.get(a[0]) ?? 0) ?? 0) ||
          a[0].localeCompare(b[0]),
      )
      .slice(0, TOP)
      .map(([id]) => id);
    const customers = await this.prisma.customer.findMany({
      where: { companyId, id: { in: topIds } },
      select: { id: true, name: true },
    });
    const lifetime =
      seesMoney && topIds.length
        ? await this.prisma.$queryRaw<{ customer_id: string; net: Dec }[]>`
            SELECT i.customer_id,
                   sum(CASE WHEN i.kind = 'credit_note' THEN -1 ELSE 1 END * (i.total - i.tax_amount)) AS net
              FROM workshop.invoice i
             WHERE i.company_id = ${companyId}::uuid AND i.wash_order_id IS NOT NULL
               AND i.branch_id = ANY(${branchIds}::uuid[]) AND i.customer_id = ANY(${topIds}::uuid[])
             GROUP BY i.customer_id`
        : [];

    // People.
    const seesStaff = (id: string) =>
      (manages || seesMoney || id === userId) && (!query.staffId || id === query.staffId);
    const staffIds = [
      ...new Set([
        ...completed.flatMap((o) => o.staff.map((s) => s.userId)),
        ...byStaff.keys(),
        ...snapshot.earned.map((e) => e.userId),
      ]),
    ].filter(seesStaff);
    const [people, services, everyone] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: staffIds } }, select: { id: true, displayName: true } }),
      this.prisma.washService.findMany({ where: { companyId }, orderBy: { name: 'asc' } }),
      manages || seesMoney
        ? this.prisma.washOrderStaff.findMany({
            where: { companyId, order: { branchId: { in: branchIds } } },
            distinct: ['userId'],
            select: { userId: true },
          })
        : Promise.resolve([{ userId }]),
    ]);
    const choices = await this.prisma.user.findMany({
      where: { id: { in: everyone.map((x) => x.userId) } },
      select: { id: true, displayName: true },
      orderBy: { displayName: 'asc' },
    });
    const earnedBy = (id: string) =>
      sum(
        snapshot.earned
          .filter(
            (e) =>
              e.userId === id &&
              (!query.serviceId ||
                e.order.lines.some((l) => l.seq === e.lineSeq && l.serviceId === query.serviceId)),
          )
          .map((e) => e.amount),
      );

    // Stations: minutes washing against the minutes the branch was open.
    const [stations, hours] = await Promise.all([
      this.prisma.bay.findMany({
        where: { companyId, branchId: { in: branchIds }, kind: 'wash' },
        orderBy: [{ branchId: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.washBranchSetting.findMany({ where: { companyId, branchId: { in: branchIds } } }),
    ]);
    const elapsed = period.filter((d) => d <= today);
    const openMinutes = (branchId: string) => {
      const h = hours.find((x) => x.branchId === branchId);
      if (h?.opensMinute == null || h.closesMinute == null) return null;
      const open = elapsed.filter(
        (d) => !h.closedDays.includes(localTime(zonedInstant(d, 720, tz), tz).weekday),
      );
      return open.length * (h.closesMinute - h.opensMinute);
    };

    const service = (id: string) => names.get(id)!;
    return {
      from,
      to,
      currency: company.baseCurrency,
      asOf: now.toISOString(),
      now: {
        waiting: live.filter((o) => o.status === 'waiting').length,
        washing: live.filter((o) => o.status === 'washing').length,
        quality: live.filter((o) => o.status === 'quality_check').length,
        ready: live.filter((o) => o.status === 'ready').length,
        vehicles: live.slice(0, LIVE_LISTED).map((o) => ({
          orderId: o.id,
          orderNumber: o.number,
          plate: o.vehicle.plate,
          status: o.status,
          branchCode: o.branch.code,
          since: o.createdAt.toISOString(),
        })),
      },
      operations: {
        taken: taken.length,
        completed: completed.length,
        cancelled: cancelled.length,
        servicesCompleted: completed.reduce(
          (n, o) => n + o.lines.filter((l) => !query.serviceId || l.serviceId === query.serviceId).length,
          0,
        ),
        averageWaitMinutes: averageMinutes(
          orders.filter((o) => inPeriod(o.startedAt)).map((o) => [o.createdAt, o.startedAt]),
        ),
        averageServiceMinutes: averageMinutes(completed.map((o) => [o.startedAt, o.readyAt])),
        byDay: period.map((date) => ({
          date,
          taken: taken.filter((o) => dayOf(o.createdAt) === date).length,
          completed: completed.filter((o) => dayOf(o.closedAt!) === date).length,
          cancelled: cancelled.filter((o) => dayOf(o.closedAt!) === date).length,
        })),
        byHour: Array.from({ length: 24 }, (_, hour) => ({
          hour,
          orders: kept.filter((o) => Math.floor(localTime(o.createdAt, tz).minute / 60) === hour).length,
        })).filter((h) => h.orders),
        stations: stations.map((s) => {
          const mine = orders.filter((o) => o.stationId === s.id && inPeriod(o.readyAt) && o.startedAt);
          const busy = Math.round(
            mine.reduce((n, o) => n + (o.readyAt!.getTime() - o.startedAt!.getTime()) / 60_000, 0),
          );
          const open = openMinutes(s.branchId);
          return {
            code: s.code,
            name: s.name,
            branchCode: branches.find((b) => b.id === s.branchId)!.code,
            washes: mine.length,
            busyMinutes: busy,
            utilisationPct: open ? ((busy / open) * 100).toFixed(1) : null,
          };
        }),
      },
      services: [...sold.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)),
      customers: {
        served: visits.size,
        returning: before.length,
        new: visits.size - before.length,
        repeat: [...visits.values()].filter((n) => n > 1).length,
        averageVisits: visits.size ? (kept.length / visits.size).toFixed(2) : null,
        averageSpend:
          seesMoney && byCustomer.size ? money(sales.dividedBy(byCustomer.size).toDecimalPlaces(2)) : null,
        top: topIds.map((id) => ({
          name: customers.find((c) => c.id === id)!.name,
          visits: visits.get(id)!,
          spent: seesMoney ? money(byCustomer.get(id) ?? new D(0)) : null,
          lifetime: seesMoney ? money(new D(lifetime.find((l) => l.customer_id === id)?.net ?? 0)) : null,
        })),
      },
      money: seesMoney
        ? {
            sales: money(sales),
            invoices: invoices.length,
            creditNotes: credits.length,
            refunds: money(sum(credits.map((x) => new D(x.net)))),
            averageOrderValue:
              standing > 0 ? money(sales.dividedBy(standing).toDecimalPlaces(2, D.ROUND_HALF_UP)) : null,
            discounts: filtered ? null : money(signedSum('discount')),
            tax: filtered ? null : money(signedSum('tax')),
            consumables: filtered ? null : money(new D(snapshot.cost)),
            margin: filtered ? null : money(sales.minus(snapshot.cost)),
            accountRevenue: filtered ? null : money(fromDocs),
            reconciled: filtered ? null : fromDocs.equals(sales),
            ledgerRevenue: ledger ? money(ledger) : null,
            otherEntries: ledger ? money(ledger.minus(fromDocs)) : null,
            byDay: period.map((date) => ({ date, sales: money(byDay.get(date)!) })),
            byMonth: [...new Set(period.map((d) => d.slice(0, 7)))].map((month) => ({
              month,
              sales: money(sum(period.filter((d) => d.startsWith(month)).map((d) => byDay.get(d)!))),
            })),
            byService: [...byService.entries()]
              .sort((a, b) => b[1].comparedTo(a[1]) || service(a[0]).name.localeCompare(service(b[0]).name))
              .map(([id, amount]) => ({ ...service(id), amount: money(amount) })),
            unassigned: money(unassigned),
          }
        : null,
      staff: staffIds
        .map((id) => {
          const mine = completed.filter((o) => o.staff.some((s) => s.userId === id));
          return {
            userId: id,
            name: people.find((u) => u.id === id)?.displayName ?? '—',
            washes: mine.length,
            averageMinutes: averageMinutes(mine.map((o) => [o.startedAt, o.readyAt])),
            revenue: seesMoney ? money(byStaff.get(id) ?? new D(0)) : null,
            commission: manages || id === userId ? money(earnedBy(id)) : null,
          };
        })
        .sort((a, b) => b.washes - a.washes || a.name.localeCompare(b.name)),
      options: {
        services: services.map((s) => ({ id: s.id, name: s.name, nameAr: s.nameAr })),
        staff: choices.map((u) => ({ id: u.id, name: u.displayName })),
      },
    };
  }
}
