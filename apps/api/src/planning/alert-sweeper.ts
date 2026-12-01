import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CompanyScope } from '../auth/principal';
import { API_ENV, type ApiEnv } from '../config/env';
import { PrismaService } from '../infra/prisma.service';
import { enqueueOutbox } from '../platform/outbox';
import { PlanningService, type AlertDraft } from './planning.service';

const D = Prisma.Decimal;
const whole = (companyId: string, permission: string): CompanyScope => ({
  companyId,
  permission,
  allBranches: true,
  branchIds: [],
});
const keyOf = (a: { key: string; branchId: string | null }) => `${a.key}|${a.branchId ?? ''}`;

export interface SweepResult {
  opened: number;
  resolved: number;
  open: number;
}

/**
 * Alert history (R3b1). Every ALERT_SWEEP_MINUTES the company's alerts are evaluated with the same
 * code as the dashboard card, for the whole company: stock per branch, financial alerts for the
 * company and target pace for the company and for each branch with a target this month. A new
 * alert opens an event and an outbox message (the notification rule tells everyone allowed to see
 * it); an alert that is gone is resolved. One sweep per company at a time (advisory lock), and the
 * database allows one open event per alert and branch.
 */
@Injectable()
export class AlertSweeper implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(AlertSweeper.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly planning: PlanningService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  onModuleInit(): void {
    if (this.env.ALERT_SWEEP === 'off') return;
    this.timer = setInterval(() => void this.tick(), this.env.ALERT_SWEEP_MINUTES * 60_000);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.sweepAll();
    } finally {
      this.running = false;
    }
  }

  /**
   * Serverless runtime: check the company's alerts if the last on-demand check is older than
   * `minutes`. The conditional upsert claims the check, so simultaneous requests run it once.
   */
  async sweepIfStale(companyId: string, minutes = 15): Promise<boolean> {
    const claimed = await this.prisma.$queryRaw<{ company_id: string }[]>`
      INSERT INTO reporting.alert_check (company_id, checked_at) VALUES (${companyId}::uuid, now())
      ON CONFLICT (company_id) DO UPDATE SET checked_at = now()
        WHERE reporting.alert_check.checked_at < now() - make_interval(mins => ${minutes}::int)
      RETURNING company_id`;
    if (claimed.length === 0) return false;
    await this.sweep(companyId, null);
    return true;
  }

  /** Every company (the server timer and the serverless daily cron); failures are logged. */
  async sweepAll(): Promise<{ companies: number; failed: number }> {
    const companies = await this.prisma.company.findMany({ select: { id: true } });
    let failed = 0;
    for (const c of companies) {
      try {
        await this.sweep(c.id, null);
      } catch (e) {
        failed++;
        this.logger.error(`alert sweep failed for company ${c.id}: ${String(e)}`);
      }
    }
    return { companies: companies.length, failed };
  }

  /** Current alerts of the whole company, per branch where an alert belongs to one. */
  async evaluate(companyId: string): Promise<AlertDraft[]> {
    const [settings, { date }] = await Promise.all([
      this.planning.alertSettings(companyId),
      this.planning.todayOf(companyId),
    ]);
    const drafts: AlertDraft[] = [];
    if (settings.stockEnabled) {
      const branches = await this.prisma.branch.findMany({
        where: { companyId, status: 'active' },
        select: { id: true },
        orderBy: { code: 'asc' },
      });
      for (const b of branches)
        drafts.push(...(await this.planning.stockAlerts(whole(companyId, 'inventory.read'), b.id)));
    }
    const month = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
    const branchTargets = await this.prisma.salesTarget.findMany({
      where: { companyId, month, branchId: { not: null } },
      select: { branchId: true },
    });
    drafts.push(
      ...(await this.planning.financialAlerts(whole(companyId, 'reports.financial.read'), settings, date, [
        undefined,
        ...branchTargets.map((t) => t.branchId!),
      ])),
    );
    return drafts;
  }

  /** Evaluates and records one company's alerts; `actorUserId` when someone asked ("check now"). */
  async sweep(companyId: string, actorUserId: string | null): Promise<SweepResult> {
    const drafts = await this.evaluate(companyId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`alert-sweep:${companyId}`}))`;
      const open = await tx.alertEvent.findMany({ where: { companyId, status: 'open' } });
      const now = new Date();
      const current = new Map(drafts.map((d) => [keyOf(d), d]));
      let opened = 0;
      let resolved = 0;
      for (const e of open) {
        const d = current.get(keyOf(e));
        if (d) {
          await tx.alertEvent.update({ where: { id: e.id }, data: { ...figures(d), lastSeenAt: now } });
          current.delete(keyOf(e));
        } else {
          await tx.alertEvent.update({ where: { id: e.id }, data: { status: 'resolved', resolvedAt: now } });
          resolved++;
        }
      }
      for (const d of current.values()) {
        const e = await tx.alertEvent.create({
          data: {
            companyId,
            key: d.key,
            branchId: d.branchId,
            ...figures(d),
            openedAt: now,
            lastSeenAt: now,
          },
        });
        await enqueueOutbox(
          tx,
          { actorUserId },
          {
            companyId,
            aggregateType: 'alert_event',
            aggregateId: e.id,
            eventType: 'reporting.alert.opened',
            payload: { alertEventId: e.id },
          },
        );
        opened++;
      }
      return { opened, resolved, open: open.length - resolved + opened };
    });
  }
}

function figures(d: AlertDraft) {
  return {
    count: d.count,
    amount: d.amount === null ? null : new D(d.amount),
    expected: d.expected === null ? null : new D(d.expected),
  };
}
