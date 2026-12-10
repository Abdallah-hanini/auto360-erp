import type { Instrumentation } from 'next';

/**
 * Error tracking for the web server (audit AUD-008). Off unless SENTRY_DSN is set. Only server-side
 * errors are reported (server components, server actions, route handlers), without cookies,
 * headers, bodies or user details. The browser is not instrumented, so the page needs no new
 * script or Content-Security-Policy change.
 */
const enabled = () => !!process.env.SENTRY_DSN && process.env.NEXT_RUNTIME === 'nodejs';

export async function register(): Promise<void> {
  if (!enabled()) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    tracesSampleRate: 0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    beforeSend(event) {
      delete event.request;
      delete event.user;
      return event;
    },
  });
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!enabled()) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.captureRequestError(error, request, context);
};
