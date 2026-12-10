import type { PrismaClient } from '@prisma/client';
import type { RateLimitCounter } from './rate-limit';

/**
 * Counts in platform.rate_limit_window (one row per caller and clock minute). The upsert is atomic,
 * so instances racing on the same caller never lose a count. Old windows are removed now and then
 * by whichever request happens to draw the cleanup.
 */
export function databaseCounter(
  prisma: Pick<PrismaClient, '$queryRaw' | '$executeRaw'>,
  opts: { cleanupEvery?: number; random?: () => number } = {},
): RateLimitCounter {
  const every = opts.cleanupEvery ?? 500;
  const random = opts.random ?? Math.random;
  return async (key, windowStart) => {
    const rows = await prisma.$queryRaw<{ hits: number }[]>`
      INSERT INTO platform.rate_limit_window (key, window_start)
      VALUES (${key}, ${new Date(windowStart)})
      ON CONFLICT (key, window_start) DO UPDATE SET hits = platform.rate_limit_window.hits + 1
      RETURNING hits`;
    if (random() * every < 1)
      void prisma.$executeRaw`
        DELETE FROM platform.rate_limit_window WHERE window_start < now() - interval '5 minutes'`.catch(
        () => undefined,
      );
    return Number(rows[0]?.hits ?? 1);
  };
}
