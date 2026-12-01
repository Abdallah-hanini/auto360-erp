import {
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Logger,
  Module,
  NotFoundException,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Public } from '../auth/decorators';
import { API_ENV, type ApiEnv } from '../config/env';
import { ExportModule } from '../exports/export.module';
import { ExportQueue } from '../exports/export.queue';
import { ExportService } from '../exports/export.service';
import { NotificationModule } from '../notifications/notification.module';
import { AlertSweeper } from '../planning/alert-sweeper';
import { PlanningModule } from '../planning/planning.module';
import { OutboxDispatcher } from './outbox-dispatcher';

const digest = (v: string) => createHash('sha256').update(v).digest();

/**
 * Daily work for the serverless runtime (Vercel Cron, once a day on the free plan): check every
 * company's alerts, expire and finish exports, deliver any notifications left, and clean up.
 * Only Vercel Cron may call it: `Authorization: Bearer <CRON_SECRET>`, compared in constant time.
 * Without CRON_SECRET (or on the server runtime, which has its own timers) it does not exist (404).
 */
@ApiExcludeController()
@Controller({ path: 'cron' })
export class CronController {
  private readonly logger = new Logger(CronController.name);

  constructor(
    private readonly sweeper: AlertSweeper,
    private readonly exports: ExportService,
    private readonly exportQueue: ExportQueue,
    private readonly outbox: OutboxDispatcher,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  @Public()
  @Get('daily')
  @HttpCode(200)
  async daily(@Headers('authorization') authorization?: string) {
    const secret = this.env.CRON_SECRET;
    if (this.env.API_RUNTIME !== 'serverless' || !secret) throw new NotFoundException();
    if (!authorization || !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`)))
      throw new NotFoundException();
    const alerts = await this.sweeper.sweepAll();
    const ex = await this.exports.sweep();
    for (const id of ex.waiting) await this.exportQueue.enqueue(id); // built inline (serverless)
    const delivered = await this.outbox.drain(2000);
    const housekeeping = await this.outbox.housekeeping();
    const summary = {
      alerts,
      exports: { expired: ex.expired, interrupted: ex.interrupted, finished: ex.waiting.length },
      notificationsDelivered: delivered,
      housekeeping,
    };
    this.logger.log(`daily cron: ${JSON.stringify(summary)}`);
    return summary;
  }
}

@Module({ imports: [PlanningModule, ExportModule, NotificationModule], controllers: [CronController] })
export class CronModule {}
