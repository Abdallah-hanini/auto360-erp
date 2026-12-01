import { Inject, Injectable } from '@nestjs/common';
import {
  ALERT_PERMISSION,
  type AlertHistoryQuery,
  type AlertKey,
  type AlertSettingsInput,
} from '@erp/validation';
import type { Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { conflict, forbidden, notFound } from '../common/errors';
import { API_ENV, type ApiEnv } from '../config/env';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import { InlineOutboxInterceptor } from '../platform/inline-outbox.interceptor';
import { AlertSweeper, type SweepResult } from './alert-sweeper';
import type { AlertHistoryDto, AlertSettingsDto } from './planning.dto';
import { PlanningService } from './planning.service';

const SEVERITY: Record<AlertKey, 'danger' | 'warning'> = {
  stock_out: 'danger',
  stock_low: 'warning',
  receivables_overdue: 'warning',
  payables_overdue: 'warning',
  receivables_unreconciled: 'danger',
  payables_unreconciled: 'danger',
  sales_behind_target: 'warning',
  negative_gross_margin: 'danger',
};
const HREF: Record<AlertKey, string> = {
  stock_out: 'reports/low-stock',
  stock_low: 'reports/low-stock',
  receivables_overdue: 'reports/receivables',
  payables_overdue: 'reports/payables',
  receivables_unreconciled: 'reports/receivables',
  payables_unreconciled: 'reports/payables',
  sales_behind_target: 'reports/targets',
  negative_gross_margin: 'reports/profit-and-loss',
};

/**
 * Alert settings, history and "check now" (R3b1). Reading: any member who may see at least one
 * kind of alert (inventory or financial reports); each event only with its report's permission
 * and branch scope. Changing settings and checking now: reports.alerts.manage for the whole company.
 */
@Injectable()
export class AlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
    private readonly planning: PlanningService,
    private readonly sweeper: AlertSweeper,
    private readonly outbox: InlineOutboxInterceptor,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  /**
   * Serverless runtime (no timers): when a member looks at alerts, check them if the last check is
   * over 15 minutes old and deliver the notifications of new ones. No-op on the server runtime.
   */
  async refreshIfDue(companyId: string, p: Principal): Promise<void> {
    if (this.env.API_RUNTIME !== 'serverless') return;
    await this.access(companyId, p); // members only (404 otherwise)
    if (await this.sweeper.sweepIfStale(companyId)) await this.outbox.deliver();
  }

  private async access(companyId: string, p: Principal) {
    const grants = await this.authz.grants(p.userId, companyId);
    if (grants.length === 0) throw notFound('Company');
    const scope = (perm: string) => resolveScope(companyId, perm, grants);
    const manage = scope('reports.alerts.manage');
    return {
      scope,
      canRead: !!scope('inventory.read') || !!scope('reports.financial.read'),
      canManage: !!manage?.allBranches,
    };
  }

  async settings(companyId: string, p: Principal): Promise<AlertSettingsDto> {
    const a = await this.access(companyId, p);
    if (!a.canRead && !a.canManage) throw forbidden('You cannot see alerts in this company');
    const s = await this.planning.alertSettings(companyId);
    return {
      version: s.version,
      overdueDays: s.overdueDays,
      stockEnabled: s.stockEnabled,
      receivablesEnabled: s.receivablesEnabled,
      payablesEnabled: s.payablesEnabled,
      reconciliationEnabled: s.reconciliationEnabled,
      marginEnabled: s.marginEnabled,
      targetEnabled: s.targetEnabled,
      updatedAt: s.updatedAt?.toISOString() ?? null,
      canManage: a.canManage,
      sweepMinutes: this.env.ALERT_SWEEP_MINUTES,
    };
  }

  async saveSettings(companyId: string, p: Principal, input: AlertSettingsInput, ctx: AuditContext) {
    const a = await this.access(companyId, p);
    if (!a.canManage) throw forbidden('Only someone who manages alerts for the whole company changes them');
    const { version, ...data } = input;
    await this.prisma.$transaction(async (tx) => {
      if (version === 0) {
        const exists = await tx.alertSettings.findUnique({ where: { companyId } });
        if (exists) throw conflict('Alert settings were saved by someone else; reload and try again');
        await tx.alertSettings.create({ data: { companyId, ...data, updatedBy: p.userId } });
      } else {
        const n = await tx.alertSettings.updateMany({
          where: { companyId, version },
          data: { ...data, updatedBy: p.userId, version: { increment: 1 } },
        });
        if (n.count === 0)
          throw conflict('Alert settings were changed by someone else; reload and try again');
      }
      await writeAudit(tx, ctx, {
        action: 'reports.alert_settings.update',
        entityType: 'company',
        entityId: companyId,
        companyId,
        after: data,
      });
    });
    return this.settings(companyId, p);
  }

  async history(companyId: string, p: Principal, q: AlertHistoryQuery): Promise<AlertHistoryDto> {
    const a = await this.access(companyId, p);
    if (!a.canRead) throw forbidden('You cannot see alerts in this company');
    const [rows, { currency }] = await Promise.all([
      this.prisma.alertEvent.findMany({
        where: { companyId, ...(q.status === 'open' ? { status: 'open' } : {}) },
        include: { branch: { select: { code: true } } },
        orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
        take: 500,
      }),
      this.planning.todayOf(companyId),
    ]);
    const visible = rows.filter((r) => {
      const s = a.scope(ALERT_PERMISSION[r.key as AlertKey]);
      return !!s && (s.allBranches || (r.branchId !== null && s.branchIds.includes(r.branchId)));
    });
    return {
      currency,
      events: visible.slice(0, 200).map((r) => {
        const key = r.key as AlertKey;
        return {
          id: r.id,
          key,
          severity: SEVERITY[key],
          branchId: r.branchId,
          branchCode: r.branch?.code ?? null,
          status: r.status,
          count: r.count,
          amount: r.amount?.toFixed(2) ?? null,
          expected: r.expected?.toFixed(2) ?? null,
          openedAt: r.openedAt.toISOString(),
          lastSeenAt: r.lastSeenAt.toISOString(),
          resolvedAt: r.resolvedAt?.toISOString() ?? null,
          href: key === 'sales_behind_target' && r.branchId ? `${HREF[key]}?branch=${r.branchId}` : HREF[key],
        };
      }),
    };
  }

  async checkNow(companyId: string, p: Principal): Promise<SweepResult> {
    const a = await this.access(companyId, p);
    if (!a.canManage) throw forbidden('Only someone who manages alerts for the whole company runs a check');
    return this.sweeper.sweep(companyId, p.userId);
  }
}
