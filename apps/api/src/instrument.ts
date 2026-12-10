import * as Sentry from '@sentry/node';
import { APP_VERSION } from './version';

/**
 * Error tracking (audit AUD-008). Off unless SENTRY_DSN is set. Only unexpected errors (HTTP 500)
 * are sent, without request bodies, cookies, headers or user details: business data stays here.
 * Imported first by both entry points (main.ts, serverless.ts).
 */
export const errorTracking = !!process.env.SENTRY_DSN;

/** Last line of defence: no request or user details in any event, whatever the SDK collected. */
export function scrub<E extends { request?: unknown; user?: unknown }>(event: E): E {
  delete event.request;
  delete event.user;
  return event;
}

if (errorTracking) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    release: APP_VERSION,
    // Nothing about people or requests leaves the server (Sentry 11 collects these by default).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    tracesSampleRate: 0,
    defaultIntegrations: false,
    integrations: [Sentry.onUncaughtExceptionIntegration(), Sentry.onUnhandledRejectionIntegration()],
    beforeSend: scrub,
  });
}

/** Reports an unexpected error with its request id; a no-op when tracking is off. */
export function reportError(err: unknown, requestId?: string): void {
  if (!errorTracking) return;
  Sentry.withScope((scope) => {
    if (requestId) scope.setTag('request_id', requestId);
    Sentry.captureException(err);
  });
}

/** Serverless functions end right after the response: give queued events a moment to leave. */
export async function flushErrors(): Promise<void> {
  if (errorTracking) await Sentry.flush(2000).catch(() => undefined);
}
