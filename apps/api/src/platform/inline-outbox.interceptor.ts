import {
  Inject,
  Injectable,
  Logger,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { mergeMap, type Observable } from 'rxjs';
import { API_ENV, type ApiEnv } from '../config/env';
import { OutboxDispatcher } from './outbox-dispatcher';

/**
 * Serverless runtime only (no background timers): after a request that may have changed data
 * succeeds, deliver the outbox events it created (notifications) before the response is sent.
 * Delivery keeps the dispatcher's guarantees (each event in its own transaction, retries and dead
 * letters); a delivery error is logged and never fails the user's request — the daily cron and
 * the next request retry it.
 */
@Injectable()
export class InlineOutboxInterceptor implements NestInterceptor {
  private readonly logger = new Logger(InlineOutboxInterceptor.name);

  constructor(
    private readonly dispatcher: OutboxDispatcher,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (this.env.API_RUNTIME !== 'serverless' || req.method === 'GET' || req.method === 'HEAD')
      return next.handle();
    return next.handle().pipe(
      mergeMap(async (value) => {
        await this.deliver();
        return value;
      }),
    );
  }

  async deliver(): Promise<void> {
    try {
      await this.dispatcher.drain(100);
    } catch (e) {
      this.logger.error(`inline outbox delivery failed (retried later): ${String(e)}`);
    }
  }
}
