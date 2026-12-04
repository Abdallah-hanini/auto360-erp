import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type AlertSettings } from '@prisma/client';
import {
  OVERDUE_ALERT_DAYS,
  type AlertKey,
  type LowStockQuery,
  type ReorderLevelInput,
  type SalesTargetInput,
  type TargetsQuery,
} from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { conflict, forbidden, notFound, unprocessable } from '../common/errors';
import { TtlCache } from '../common/ttl-cache';
import { API_ENV, type ApiEnv } from '../config/env';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import { percent, AnalyticsService } from '../reporting/analytics.service';
import { StatementsService } from '../reporting/statements.service';
import type {
  AlertDto,
  AlertsDto,
  LowStockDto,
  ReorderLevelDto,
  SalesTargetDto,
  TargetsReportDto,
} from './planning.dto';
import { daysInMonth, expectedByNow, stockPosition } from './rules';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
const qty = (d: Dec) => d.toFixed(3);
const money = (d: Dec) => d.toFixed(2);
const unique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const inScope = (s: CompanyScope, branchId: string) => s.allBranches || s.branchIds.includes(branchId);

/**
 * R3a planning: reorder points and the low-stock list, owner-set monthly sales targets against
 * actual sales, and alerts computed live from the same reports (docs/REPORTING_PLAN.md). Nothing
 * here changes stock or the ledger; every figure comes from the services the reports use.
 */
@Injectable()
export class PlanningService {
  private readonly liveAlerts: TtlCache<AlertsDto>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
    private readonly analytics: AnalyticsService,
    private readonly statements: StatementsService,
    @Inject(API_ENV) env: ApiEnv,
  ) {
    this.liveAlerts = new TtlCache(env.ALERTS_CACHE_SECONDS * 1000);
  }

  private async branchOf(companyId: string, branchId: string) {
    const b = await this.prisma.branch.findUnique({ where: { companyId_id: { companyId, id: branchId } } });
    if (!b) throw notFound('Branch');
    return b;
  }
  private async today(companyId: string) {
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: c.timezone }).format(new Date());
    return { date, currency: c.baseCurrency };
  }

  // ── reorder points ────────────────────────────────────────────────────────

  async setReorderLevel(
    scope: CompanyScope,
    p: Principal,
    partId: string,
    branchId: string,
    input: ReorderLevelInput,
    ctx: AuditContext,
  ): Promise<ReorderLevelDto> {
    const part = await this.prisma.part.findUnique({
      where: { companyId_id: { companyId: scope.companyId, id: partId } },
    });
    if (!part) throw notFound('Part');
    await this.branchOf(scope.companyId, branchId);
    if (!inScope(scope, branchId))
      throw forbidden('You can set reorder points only at branches where you manage stock');
    const data = {
      minQuantity: new D(input.minQuantity),
      reorderQuantity: new D(input.reorderQuantity),
      updatedBy: p.userId,
    };
    const row = await this.prisma.$transaction(async (tx) => {
      let saved;
      if (input.version === undefined) {
        try {
          saved = await tx.reorderLevel.create({
            data: { companyId: scope.companyId, branchId, partId, ...data },
          });
        } catch (e) {
          if (unique(e)) throw conflict('A reorder point is already set here; reload and try again');
          throw e;
        }
      } else {
        const n = await tx.reorderLevel.updateMany({
          where: { companyId: scope.companyId, branchId, partId, version: input.version },
          data: { ...data, version: { increment: 1 } },
        });
        if (n.count === 0) {
          if (!(await tx.reorderLevel.findFirst({ where: { companyId: scope.companyId, branchId, partId } })))
            throw notFound('Reorder point');
          throw conflict('This reorder point was changed by someone else; reload and try again');
        }
        saved = await tx.reorderLevel.findUniqueOrThrow({ where: { branchId_partId: { branchId, partId } } });
      }
      await writeAudit(tx, ctx, {
        action: 'inventory.reorder_level.set',
        entityType: 'part',
        entityId: partId,
        companyId: scope.companyId,
        after: { branchId, minQuantity: input.minQuantity, reorderQuantity: input.reorderQuantity },
      });
      return saved;
    });
    return {
      partId,
      branchId,
      minQuantity: qty(row.minQuantity),
      reorderQuantity: qty(row.reorderQuantity),
      version: row.version,
    };
  }

  async removeReorderLevel(scope: CompanyScope, partId: string, branchId: string, ctx: AuditContext) {
    await this.branchOf(scope.companyId, branchId);
    if (!inScope(scope, branchId))
      throw forbidden('You can remove reorder points only at branches where you manage stock');
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.reorderLevel.deleteMany({ where: { companyId: scope.companyId, branchId, partId } });
      if (n.count === 0) throw notFound('Reorder point');
      await writeAudit(tx, ctx, {
        action: 'inventory.reorder_level.remove',
        entityType: 'part',
        entityId: partId,
        companyId: scope.companyId,
        after: { branchId },
      });
    });
  }

  async lowStock(scope: CompanyScope, q: LowStockQuery): Promise<LowStockDto> {
    if (q.branchId) {
      await this.branchOf(scope.companyId, q.branchId);
      if (!inScope(scope, q.branchId)) throw forbidden('Branch is outside your scope');
    }
    const branchWhere = q.branchId
      ? { branchId: q.branchId }
      : scope.allBranches
        ? {}
        : { branchId: { in: scope.branchIds } };
    const { currency } = await this.today(scope.companyId);
    const r = await this.prisma.$transaction(
      async (tx) => {
        const levels = await tx.reorderLevel.findMany({
          where: { companyId: scope.companyId, ...branchWhere, part: { active: true } },
          include: { part: true, branch: { select: { code: true } } },
        });
        if (levels.length === 0) return { levels, stock: [], reserved: [] };
        // The branches and parts that have levels (extra pairs are never looked up below): one
        // condition per (branch, part) pair does not scale to thousands of reorder points.
        const where = {
          companyId: scope.companyId,
          branchId: { in: [...new Set(levels.map((l) => l.branchId))] },
          partId: { in: [...new Set(levels.map((l) => l.partId))] },
        };
        const [stock, reserved] = await Promise.all([
          tx.stock.findMany({ where }),
          tx.jobPart.groupBy({
            by: ['branchId', 'partId'],
            where: { ...where, status: 'reserved' },
            _sum: { quantity: true },
          }),
        ]);
        return { levels, stock, reserved };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const lines: LowStockDto['lines'] = [];
    let suggestedValue = new D(0);
    const pair = (x: { branchId: string; partId: string }) => `${x.branchId}:${x.partId}`;
    const stockOf = new Map(r.stock.map((x) => [pair(x), x]));
    const reservedOf = new Map(r.reserved.map((x) => [pair(x), x._sum.quantity]));
    for (const l of r.levels) {
      const s = stockOf.get(pair(l));
      const onHand = s?.onHand ?? new D(0);
      const res = reservedOf.get(pair(l)) ?? new D(0);
      const pos = stockPosition(onHand, res, l.minQuantity, l.reorderQuantity);
      if (pos.status === 'ok') continue;
      const avg = s && s.onHand.greaterThan(0) ? s.value.dividedBy(s.onHand) : null;
      const value = avg ? pos.suggested.times(avg).toDecimalPlaces(2, D.ROUND_HALF_UP) : null;
      if (value) suggestedValue = suggestedValue.plus(value);
      lines.push({
        partId: l.partId,
        sku: l.part.sku,
        name: l.part.name,
        nameAr: l.part.nameAr,
        unit: l.part.unit,
        branchId: l.branchId,
        branchCode: l.branch.code,
        onHand: qty(onHand),
        reserved: qty(res),
        available: qty(pos.available),
        minQuantity: qty(l.minQuantity),
        reorderQuantity: qty(l.reorderQuantity),
        status: pos.status,
        suggested: qty(pos.suggested),
        averageCost: avg ? avg.toFixed(4) : null,
        suggestedValue: value ? money(value) : null,
      });
    }
    lines.sort((a, b) =>
      a.status !== b.status
        ? a.status === 'out'
          ? -1
          : 1
        : a.sku.localeCompare(b.sku) || a.branchCode.localeCompare(b.branchCode),
    );
    return {
      branchId: q.branchId ?? null,
      currency,
      levelsSet: r.levels.length,
      outCount: lines.filter((l) => l.status === 'out').length,
      lowCount: lines.filter((l) => l.status === 'low').length,
      suggestedValue: money(suggestedValue),
      lines,
      asOf: new Date().toISOString(),
    };
  }

  // ── sales targets ─────────────────────────────────────────────────────────

  async setTarget(scope: CompanyScope, p: Principal, input: SalesTargetInput, ctx: AuditContext) {
    if (input.branchId) {
      await this.branchOf(scope.companyId, input.branchId);
      if (!inScope(scope, input.branchId)) throw forbidden('Branch is outside your scope');
    } else if (!scope.allBranches) {
      throw forbidden('Only someone who sets targets for the whole company sets the company target');
    }
    const month = new Date(`${input.month}-01T00:00:00Z`);
    const data = { amount: new D(input.amount), updatedBy: p.userId };
    const id = await this.prisma.$transaction(async (tx) => {
      let rowId: string;
      if (input.version === undefined) {
        try {
          rowId = (
            await tx.salesTarget.create({
              data: { companyId: scope.companyId, branchId: input.branchId, month, ...data },
            })
          ).id;
        } catch (e) {
          if (unique(e)) throw conflict('A target is already set for this month; reload and try again');
          throw e;
        }
      } else {
        const where = { companyId: scope.companyId, branchId: input.branchId, month };
        const n = await tx.salesTarget.updateMany({
          where: { ...where, version: input.version },
          data: { ...data, version: { increment: 1 } },
        });
        const row = await tx.salesTarget.findFirst({ where });
        if (!row) throw notFound('Target');
        if (n.count === 0) throw conflict('This target was changed by someone else; reload and try again');
        rowId = row.id;
      }
      await writeAudit(tx, ctx, {
        action: 'reports.target.set',
        entityType: 'sales_target',
        entityId: rowId,
        companyId: scope.companyId,
        after: { month: input.month, branchId: input.branchId, amount: input.amount },
      });
      return rowId;
    });
    return this.targetDto(
      await this.prisma.salesTarget.findUniqueOrThrow({ where: { id }, include: { branch: true } }),
    );
  }

  async removeTarget(scope: CompanyScope, id: string, ctx: AuditContext) {
    const row = await this.prisma.salesTarget.findFirst({ where: { id, companyId: scope.companyId } });
    if (!row || (row.branchId && !inScope(scope, row.branchId)) || (!row.branchId && !scope.allBranches))
      throw notFound('Target');
    await this.prisma.$transaction(async (tx) => {
      await tx.salesTarget.delete({ where: { id } });
      await writeAudit(tx, ctx, {
        action: 'reports.target.remove',
        entityType: 'sales_target',
        entityId: id,
        companyId: scope.companyId,
        before: { month: monthKey(row.month), branchId: row.branchId, amount: money(row.amount) },
      });
    });
  }

  private targetDto(t: {
    id: string;
    month: Date;
    branchId: string | null;
    amount: Dec;
    version: number;
    branch: { code: string } | null;
  }): SalesTargetDto {
    return {
      id: t.id,
      month: monthKey(t.month),
      branchId: t.branchId,
      branchCode: t.branch?.code ?? null,
      amount: money(t.amount),
      version: t.version,
    };
  }

  async targets(scope: CompanyScope, p: Principal | null, q: TargetsQuery): Promise<TargetsReportDto> {
    if (!q.branchId && !scope.allBranches)
      throw unprocessable('Choose one of your branches: company targets cover branches outside your scope');
    const from = `${q.year}-01-01`;
    const to = `${q.year}-12-31`;
    const [byMonth, all, today, manage] = await Promise.all([
      this.analytics.salesByMonth(scope, { from, to, branchId: q.branchId }),
      this.prisma.salesTarget.findMany({
        where: {
          companyId: scope.companyId,
          month: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) },
          ...(scope.allBranches ? {} : { branchId: { in: scope.branchIds } }),
        },
        include: { branch: true },
        orderBy: [{ month: 'asc' }],
      }),
      this.today(scope.companyId),
      p
        ? this.authz
            .grants(p.userId, scope.companyId)
            .then((g) => resolveScope(scope.companyId, 'reports.targets.manage', g))
        : Promise.resolve(null),
    ]);
    const mine = all.filter((t) => t.branchId === (q.branchId ?? null));
    let targetTotal = new D(0);
    let actualOfTargeted = new D(0);
    const months = Array.from({ length: 12 }, (_, i) => {
      const month = `${q.year}-${String(i + 1).padStart(2, '0')}`;
      const target = mine.find((t) => monthKey(t.month) === month)?.amount ?? null;
      const actual = new D(byMonth.find((m) => m.month === month)?.sales ?? 0);
      if (target) {
        targetTotal = targetTotal.plus(target);
        actualOfTargeted = actualOfTargeted.plus(actual);
      }
      return {
        month,
        target: target ? money(target) : null,
        actual: money(actual),
        achievementPct: target ? percent(actual, target) : null,
      };
    });
    const thisMonth = today.date.slice(0, 7);
    const current = months.find((m) => m.month === thisMonth && m.target);
    let pace: TargetsReportDto['pace'] = null;
    if (current) {
      const [y, mo, day] = today.date.split('-').map(Number) as [number, number, number];
      const days = daysInMonth(y, mo);
      const expected = expectedByNow(new D(current.target!), day, days);
      pace = {
        month: thisMonth,
        day,
        days,
        target: current.target!,
        expected: money(expected),
        actual: current.actual,
        behind: new D(current.actual).lessThan(expected),
      };
    }
    return {
      year: q.year,
      branchId: q.branchId ?? null,
      currency: today.currency,
      months,
      targetTotal: money(targetTotal),
      actualOfTargeted: money(actualOfTargeted),
      pace,
      targets: all.map((t) => this.targetDto(t)),
      canManage: !!manage,
      asOf: new Date().toISOString(),
    };
  }

  // ── alerts ────────────────────────────────────────────────────────────────

  /** The company's alert settings, or the defaults when none were saved (version 0). */
  async alertSettings(companyId: string): Promise<SettingsRow> {
    const row = await this.prisma.alertSettings.findUnique({ where: { companyId } });
    return (
      row ?? {
        companyId,
        overdueDays: OVERDUE_ALERT_DAYS,
        stockEnabled: true,
        receivablesEnabled: true,
        payablesEnabled: true,
        reconciliationEnabled: true,
        marginEnabled: true,
        targetEnabled: true,
        version: 0,
        updatedBy: null,
        updatedAt: null,
      }
    );
  }

  /** Stock alerts for a scope, or for one branch of it (branchId set on the drafts). */
  async stockAlerts(scope: CompanyScope, branchId?: string): Promise<AlertDraft[]> {
    const ls = await this.lowStock(scope, branchId ? { branchId } : {});
    const out: AlertDraft[] = [];
    const b = branchId ?? null;
    if (ls.outCount) out.push(draft('stock_out', 'danger', 'reports/low-stock', b, { count: ls.outCount }));
    if (ls.lowCount) out.push(draft('stock_low', 'warning', 'reports/low-stock', b, { count: ls.lowCount }));
    return out;
  }

  /**
   * Financial alerts for a scope as of `date` (company time zone). Target pace is checked for each
   * of `targetBranches` (undefined = the company target).
   */
  async financialAlerts(
    scope: CompanyScope,
    settings: SettingsRow,
    date: string,
    targetBranches: (string | undefined)[],
  ): Promise<AlertDraft[]> {
    const out: AlertDraft[] = [];
    if (settings.receivablesEnabled || settings.payablesEnabled || settings.reconciliationEnabled) {
      const [ar, ap] = await Promise.all([
        this.statements.receivablesAging(scope, { asOf: date }),
        this.statements.payablesAging(scope, { asOf: date }),
      ]);
      const sum = (docs: { balance: string }[]) => money(docs.reduce((s, d) => s.plus(d.balance), new D(0)));
      if (settings.receivablesEnabled) {
        const old = ar.documents.filter((d) => d.days > settings.overdueDays);
        if (old.length)
          out.push(
            draft('receivables_overdue', 'warning', 'reports/receivables', null, {
              count: old.length,
              amount: sum(old),
            }),
          );
      }
      if (settings.payablesEnabled) {
        const due = ap.documents.filter((d) => d.days > 0);
        if (due.length)
          out.push(
            draft('payables_overdue', 'warning', 'reports/payables', null, {
              count: due.length,
              amount: sum(due),
            }),
          );
      }
      if (settings.reconciliationEnabled) {
        if (ar.ledgerBalance !== null && !ar.reconciled)
          out.push(draft('receivables_unreconciled', 'danger', 'reports/receivables', null, {}));
        if (ap.ledgerBalance !== null && !ap.reconciled)
          out.push(draft('payables_unreconciled', 'danger', 'reports/payables', null, {}));
      }
    }
    if (settings.marginEnabled) {
      const pl = await this.statements.profitAndLoss(scope, {
        from: `${date.slice(0, 7)}-01`,
        to: date,
        compare: 'none',
      });
      if (new D(pl.grossProfit.amount).isNegative())
        out.push(
          draft('negative_gross_margin', 'danger', 'reports/profit-and-loss', null, {
            amount: pl.grossProfit.amount,
          }),
        );
    }
    if (settings.targetEnabled) {
      for (const branchId of targetBranches) {
        const t = await this.targets(scope, null, { year: Number(date.slice(0, 4)), branchId });
        if (t.pace?.behind)
          out.push(
            draft(
              'sales_behind_target',
              'warning',
              branchId ? `reports/targets?branch=${branchId}` : 'reports/targets',
              branchId ?? null,
              { amount: t.pace.actual, expected: t.pace.expected },
            ),
          );
      }
    }
    return out;
  }

  /**
   * Alerts the caller may see now, each from the report that explains it (any member may ask).
   * Permissions and settings are read on every request; the figures may be reused for
   * ALERTS_CACHE_SECONDS, and `asOf` says when they were computed.
   */
  async alerts(companyId: string, p: Principal): Promise<AlertsDto> {
    const grants = await this.authz.grants(p.userId, companyId);
    if (grants.length === 0) throw notFound('Company');
    const inv = resolveScope(companyId, 'inventory.read', grants);
    const fin = resolveScope(companyId, 'reports.financial.read', grants);
    const [{ date, currency }, settings] = await Promise.all([
      this.today(companyId),
      this.alertSettings(companyId),
    ]);
    // A changed permission, setting or date makes a new key, so it applies at once.
    const key = JSON.stringify([companyId, p.userId, inv, fin, settings.version, date, currency]);
    return this.liveAlerts.get(key, () => this.computeAlerts(inv, fin, settings, date, currency));
  }

  private async computeAlerts(
    inv: CompanyScope | null | undefined,
    fin: CompanyScope | null | undefined,
    settings: SettingsRow,
    date: string,
    currency: string,
  ): Promise<AlertsDto> {
    const drafts: AlertDraft[] = [];
    if (inv && settings.stockEnabled) drafts.push(...(await this.stockAlerts(inv)));
    if (fin)
      drafts.push(
        ...(await this.financialAlerts(fin, settings, date, fin.allBranches ? [undefined] : fin.branchIds)),
      );
    const alerts: AlertDto[] = drafts.map(({ branchId: _branch, ...a }) => a);
    alerts.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'danger' ? -1 : 1));
    return { currency, alerts, overdueDays: settings.overdueDays, asOf: new Date().toISOString() };
  }

  /** The company's local date and currency. */
  todayOf(companyId: string) {
    return this.today(companyId);
  }
}

export type SettingsRow = Omit<AlertSettings, 'updatedAt'> & { updatedAt: Date | null };

export interface AlertDraft extends AlertDto {
  /** Branch the alert is about; null = the caller's whole scope or the company. */
  branchId: string | null;
}

function draft(
  key: AlertKey,
  severity: 'danger' | 'warning',
  href: string,
  branchId: string | null,
  f: { count?: number; amount?: string; expected?: string },
): AlertDraft {
  return {
    key,
    severity,
    href,
    branchId,
    count: f.count ?? null,
    amount: f.amount ?? null,
    expected: f.expected ?? null,
  };
}
