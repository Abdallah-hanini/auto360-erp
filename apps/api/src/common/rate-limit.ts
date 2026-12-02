import { createHash } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RateLimitOptions {
  /** Requests per minute for one signed-in caller (one bearer token). */
  perToken: number;
  /** Requests per minute for one address without a token. */
  perAddress: number;
  /** Paths never limited (health checks for the proxy and monitoring). */
  exempt: (path: string) => boolean;
  /** Count every caller by address, whatever headers it sends (sign-in endpoints). */
  byAddressOnly?: boolean;
  now?: () => number;
  /** Called once per window when a caller first goes over the limit (for the logs). */
  onLimited?: (info: { key: string; path: string; limit: number }) => void;
}

/**
 * Fixed one-minute windows in memory (one API process per shop PC, so no shared store is needed).
 * Signed-in callers are counted per token: the web server calls the API on behalf of every user,
 * so counting per address would put the whole shop in one bucket. Calls without a token are
 * counted per address. Over the limit: 429 with Retry-After and a problem+json body.
 */
export function rateLimit(opts: RateLimitOptions) {
  const now = opts.now ?? Date.now;
  const windows = new Map<string, { start: number; count: number }>();
  let lastSweep = now();
  return (req: Request, res: Response, next: NextFunction): void => {
    if (opts.exempt(req.path)) return next();
    const t = now();
    if (t - lastSweep > 60_000) {
      for (const [k, w] of windows) if (t - w.start >= 60_000) windows.delete(k);
      lastSweep = t;
    }
    const auth = opts.byAddressOnly ? undefined : req.headers.authorization;
    const key = auth
      ? `t:${createHash('sha256').update(auth).digest('base64url').slice(0, 22)}`
      : `a:${req.ip ?? 'unknown'}`;
    const limit = auth ? opts.perToken : opts.perAddress;
    let w = windows.get(key);
    if (!w || t - w.start >= 60_000) {
      w = { start: t, count: 0 };
      windows.set(key, w);
    }
    w.count++;
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - w.count)));
    if (w.count <= limit) return next();
    if (w.count === limit + 1) opts.onLimited?.({ key: key.slice(0, 10), path: req.path, limit });
    const retry = Math.max(1, Math.ceil((w.start + 60_000 - t) / 1000));
    res.setHeader('Retry-After', String(retry));
    res
      .status(429)
      .type('application/problem+json')
      .send(
        JSON.stringify({
          type: 'about:blank',
          title: 'Too many requests',
          status: 429,
          detail: `More than ${limit} requests in a minute; try again in ${retry} s.`,
        }),
      );
  };
}
