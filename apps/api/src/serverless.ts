import { errorTracking, flushErrors, reportError } from './instrument';
import type { INestApplication } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './bootstrap';
import { normalizeDatabaseUrl } from './config/database-url';
import { loadApiEnv } from './config/env';

/**
 * Vercel function entry (API_RUNTIME=serverless). The Nest app is created once per function
 * instance and reused while the instance is warm; each request is passed to its Express handler.
 * Background timers are off in this runtime: see InlineOutboxInterceptor, ExportQueue (inline),
 * AlertsService.refreshIfDue and the daily cron.
 */
let ready: Promise<INestApplication> | undefined;

async function boot(): Promise<INestApplication> {
  normalizeDatabaseUrl();
  const env = loadApiEnv({
    ...process.env,
    API_RUNTIME: 'serverless',
    OUTBOX_DISPATCHER: 'off',
    ALERT_SWEEP: 'off',
    EXPORT_WORKER: 'off',
  });
  const app = await createApp(env);
  await app.init();
  return app;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  ready ??= boot().catch(async (e: unknown) => {
    ready = undefined; // a failed start is retried by the next request
    reportError(e);
    await flushErrors();
    throw e;
  });
  const app = await ready;
  if (!errorTracking) {
    app.getHttpAdapter().getInstance()(req, res);
    return;
  }
  // With error tracking on, wait for the response and let reported errors leave before the
  // platform freezes the instance.
  await new Promise<void>((done) => {
    res.once('close', () => done());
    app.getHttpAdapter().getInstance()(req, res);
  });
  await flushErrors();
}

/** Closes the cached app (tests; Vercel freezes instances instead). */
export async function shutdown(): Promise<void> {
  const app = await ready?.catch(() => undefined);
  ready = undefined;
  await app?.close();
}
