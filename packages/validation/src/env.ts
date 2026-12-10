import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);

const postgresUrl = z
  .string()
  .url()
  .refine((v) => v.startsWith('postgres://') || v.startsWith('postgresql://'), 'must be a postgres:// URL');

const redisUrl = z
  .string()
  .url()
  .refine((v) => v.startsWith('redis://') || v.startsWith('rediss://'), 'must be a redis:// URL');

const nodeEnv = z.enum(['development', 'test', 'production']).default('development');

/** A real secret: no spaces or < > (catches example text pasted in place of a value). */
const secret = (min: number) =>
  z
    .string()
    .min(min, `must be at least ${min} characters`)
    .refine((v) => !/[\s<>]/.test(v), 'looks like example text: use a random value without spaces or < >');

/** Only the exact word "true" turns demo mode on; other words than "false" are rejected. */
const demoFlag = z
  .enum(['true', 'false', ''])
  .default('false')
  .transform((v) => v === 'true');

export const apiEnvSchema = z
  .object({
    NODE_ENV: nodeEnv,
    API_PORT: port.default(4000),
    API_CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    DATABASE_URL: postgresUrl,
    /** Required for the long-running server; not used by the serverless runtime (Vercel). */
    REDIS_CACHE_URL: z.preprocess((v) => (v === '' ? undefined : v), redisUrl.optional()),
    REDIS_QUEUE_URL: z.preprocess((v) => (v === '' ? undefined : v), redisUrl.optional()),
    /**
     * server: long-running process with background timers and the Redis export queue (shop PC).
     * serverless: one request at a time (Vercel) — notifications are delivered and exports built
     * inside the request, alerts are checked on demand and by a daily cron; no Redis.
     */
    API_RUNTIME: z.enum(['server', 'serverless']).default('server'),
    /**
     * oidc: an external identity provider (Keycloak on the shop PC). builtin: the API signs staff
     * in itself (cloud: Vercel cannot run Keycloak) — passwords, authenticator codes, sessions.
     */
    AUTH_MODE: z.enum(['oidc', 'builtin']).default('oidc'),
    /** builtin: at least 32 random characters; token-signing and secret-encryption keys derive from it. */
    AUTH_SECRET: secret(32).optional(),
    /** builtin: one-time token for creating the first owner (POST /api/v1/auth/setup); remove after use. */
    AUTH_SETUP_TOKEN: secret(24).optional(),
    /**
     * Demo mode (product demonstrations): the sign-in screen offers the accounts listed in
     * DEMO_USER_EMAILS without a password. Off unless set to "true", in every environment.
     * Demo sessions are read-only and still pass every permission check.
     */
    ENABLE_DEMO_MODE: demoFlag,
    /**
     * Demo mode only: "true" lets demo sessions add and change data (orders, invoices, payments,
     * stock…) within their roles. Users, roles, passwords and companies stay closed to them, and a
     * platform administrator's account stays read-only. For a demonstration installation only:
     * anyone who opens the sign-in page can then change that data.
     */
    DEMO_ALLOW_CHANGES: demoFlag,
    /**
     * With DEMO_ALLOW_CHANGES: the codes of the sample companies demo sessions may change (comma
     * separated). Any other company stays read-only to them; empty means no changes anywhere.
     */
    DEMO_COMPANY_CODES: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    /** Comma-separated e-mail addresses of existing users who may be entered in demo mode. */
    DEMO_USER_EMAILS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      ),
    /** Signs demo sessions only: at least 32 random characters. Required in demo mode. */
    DEMO_AUTH_SECRET: z.preprocess((v) => (v === '' ? undefined : v), secret(32).optional()),
    DEMO_SESSION_MINUTES: z.coerce.number().int().min(5).max(240).default(60),
    /** Demo sign-ins per minute per calling address (separate from the general limit). */
    DEMO_LOGIN_PER_MINUTE: z.coerce.number().int().min(1).max(600).default(20),
    /** Shared secret Vercel Cron sends (Authorization: Bearer …) to /api/v1/cron/daily. */
    CRON_SECRET: secret(16).optional(),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    /**
     * OIDC resource-server settings. Any standards-compliant provider works (decision D-03 pending).
     * When unset outside production, protected endpoints answer 401 "authentication not configured".
     */
    OIDC_ISSUER: z.string().url().optional(),
    OIDC_AUDIENCE: z.string().min(1).optional(),
    OIDC_JWKS_URL: z.string().url().optional(),
    /**
     * Keycloak Admin API access for staff onboarding (service client limited to user management
     * in the realm). Base URL without the realm, e.g. http://keycloak:8080/auth. Unset = off.
     */
    KEYCLOAK_ADMIN_BASE_URL: z.string().url().optional(),
    KEYCLOAK_REALM: z.string().min(1).default('erp'),
    KEYCLOAK_ADMIN_CLIENT_ID: z.string().min(1).default('erp-api-admin'),
    KEYCLOAK_ADMIN_CLIENT_SECRET: z.string().min(1).optional(),
    /** Process export jobs in this API instance (off in tests that drive jobs directly). */
    EXPORT_WORKER: z.enum(['on', 'off']).default('on'),
    /** Deliver outbox events (notifications) from this API instance (off in tests that drive it). */
    OUTBOX_DISPATCHER: z.enum(['on', 'off']).default('on'),
    OUTBOX_POLL_MS: z.coerce.number().int().min(200).max(60_000).default(2000),
    /** Requests per minute per signed-in caller, and per address without a token (0 = no limit). */
    // 3000/min: one fast session in the browser tests went over 600 (every page view makes several
    // API calls through the web server); 50/s per person still stops runaway scripts and abuse.
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(0).default(3000),
    RATE_LIMIT_ANON_PER_MINUTE: z.coerce.number().int().min(0).default(120),
    /**
     * Where rate-limit counts are kept: "memory" (one long-running process) or "database" (shared by
     * every instance; required for the serverless runtime). Default: database when serverless.
     */
    RATE_LIMIT_STORE: z.enum(['memory', 'database']).optional(),
    /** Check every company's alerts in the background (off in tests that drive the sweep). */
    ALERT_SWEEP: z.enum(['on', 'off']).default('on'),
    ALERT_SWEEP_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    /** How long a caller's live alerts are reused before they are computed again (0 = never). */
    ALERTS_CACHE_SECONDS: z.coerce.number().int().min(0).max(300).default(30),
    EXPORT_RETENTION_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    /** Largest file kept in the database; bigger exports fail with "narrow the range". */
    EXPORT_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(100 * 1024 * 1024)
      .default(25 * 1024 * 1024),
  })
  .superRefine((env, ctx) => {
    if (env.ENABLE_DEMO_MODE && !env.DEMO_AUTH_SECRET)
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_AUTH_SECRET'],
        message: 'DEMO_AUTH_SECRET is required when ENABLE_DEMO_MODE=true',
      });
    if (env.AUTH_MODE === 'builtin' && !env.AUTH_SECRET)
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SECRET'],
        message: 'AUTH_SECRET is required for AUTH_MODE=builtin',
      });
    if (env.API_RUNTIME === 'server')
      for (const k of ['REDIS_CACHE_URL', 'REDIS_QUEUE_URL'] as const)
        if (!env[k])
          ctx.addIssue({ code: 'custom', path: [k], message: `${k} is required for API_RUNTIME=server` });
    const set = [env.OIDC_ISSUER, env.OIDC_AUDIENCE, env.OIDC_JWKS_URL].filter(Boolean).length;
    if (set !== 0 && set !== 3) {
      ctx.addIssue({
        code: 'custom',
        path: ['OIDC_ISSUER'],
        message: 'OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URL must be set together',
      });
    }
    if (env.NODE_ENV === 'production' && env.AUTH_MODE === 'oidc' && set !== 3) {
      ctx.addIssue({
        code: 'custom',
        path: ['OIDC_ISSUER'],
        message: 'OIDC settings are required in production',
      });
    }
    if (env.NODE_ENV === 'production' && env.OIDC_JWKS_URL && !isSecureJwksUrl(env.OIDC_JWKS_URL)) {
      ctx.addIssue({
        code: 'custom',
        path: ['OIDC_JWKS_URL'],
        message:
          'must use https in production (plain http is allowed only for an internal service name such as http://keycloak:8080)',
      });
    }
    if (Boolean(env.KEYCLOAK_ADMIN_BASE_URL) !== Boolean(env.KEYCLOAK_ADMIN_CLIENT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['KEYCLOAK_ADMIN_BASE_URL'],
        message: 'KEYCLOAK_ADMIN_BASE_URL and KEYCLOAK_ADMIN_CLIENT_SECRET must be set together',
      });
    }
    if (
      env.NODE_ENV === 'production' &&
      env.KEYCLOAK_ADMIN_BASE_URL &&
      !isSecureJwksUrl(env.KEYCLOAK_ADMIN_BASE_URL)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['KEYCLOAK_ADMIN_BASE_URL'],
        message: 'must use https or an internal service name',
      });
    }
  });
export type ApiEnv = z.infer<typeof apiEnvSchema>;

/**
 * Web ERP server settings. Sign-in is disabled (with a visible notice) when the OIDC values are
 * absent; production requires them.
 */
export const webEnvSchema = z
  .object({
    NODE_ENV: nodeEnv,
    API_INTERNAL_URL: z.string().url().default('http://localhost:4000'),
    /** Address staff type in the browser, e.g. https://192.168.1.50 (no trailing slash). */
    WEB_PUBLIC_URL: z
      .string()
      .url()
      .transform((v) => v.replace(/\/$/, ''))
      .optional(),
    /** Public issuer, e.g. https://192.168.1.50/auth/realms/erp. */
    OIDC_ISSUER: z.string().url().optional(),
    /** Server-to-server base URL of the same realm, e.g. http://keycloak:8080/auth/realms/erp. */
    OIDC_INTERNAL_BASE_URL: z.string().url().optional(),
    OIDC_CLIENT_ID: z.string().min(1).default('erp-web'),
    OIDC_CLIENT_SECRET: z.string().min(1).optional(),
    /** Key material for the encrypted session cookie: at least 32 characters of random data. */
    WEB_SESSION_SECRET: secret(32).optional(),
    /** Shows "Quick Demo Access" on the sign-in page. The API must have demo mode on as well. */
    ENABLE_DEMO_MODE: demoFlag,
    /** oidc: Keycloak (shop PC). builtin: the API's own sign-in (cloud), pages under /<locale>/sign-in. */
    AUTH_MODE: z.enum(['oidc', 'builtin']).default('oidc'),
  })
  .superRefine((env, ctx) => {
    const required =
      env.AUTH_MODE === 'builtin'
        ? (['WEB_PUBLIC_URL', 'WEB_SESSION_SECRET'] as const)
        : (['WEB_PUBLIC_URL', 'OIDC_ISSUER', 'OIDC_CLIENT_SECRET', 'WEB_SESSION_SECRET'] as const);
    const set = required.filter((k) => env[k]).length;
    if (set !== 0 && set !== required.length) {
      ctx.addIssue({
        code: 'custom',
        path: [required[1]],
        message: `${required.join(', ')} must be set together`,
      });
    }
    if (env.NODE_ENV === 'production' && set !== required.length) {
      ctx.addIssue({
        code: 'custom',
        path: [required[1]],
        message: 'web sign-in settings are required in production',
      });
    }
    if (
      env.NODE_ENV === 'production' &&
      env.OIDC_INTERNAL_BASE_URL &&
      !isSecureJwksUrl(env.OIDC_INTERNAL_BASE_URL)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['OIDC_INTERNAL_BASE_URL'],
        message: 'must use https or an internal service name',
      });
    }
  });
export type WebEnv = z.infer<typeof webEnvSchema>;

/**
 * https anywhere, or http to a single-label host (a Docker service name on the private network,
 * e.g. http://keycloak:8080). Public and LAN hostnames or IP addresses must use https.
 */
export function isSecureJwksUrl(raw: string): boolean {
  const url = new URL(raw);
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && /^[a-z][a-z0-9-]*$/i.test(url.hostname) && url.hostname !== 'localhost';
}

export const workerEnvSchema = z.object({
  NODE_ENV: nodeEnv,
  WORKER_HEALTH_PORT: port.default(4100),
  WORKER_HEARTBEAT_MS: z.coerce.number().int().min(1000).default(30000),
  REDIS_QUEUE_URL: redisUrl,
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});
export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration:\n  - ${issues.join('\n  - ')}`);
    this.name = 'EnvValidationError';
  }
}

/**
 * Parses an environment object and fails fast. Error messages name the variable and the rule,
 * never the received value, so secrets cannot leak into logs.
 */
export function parseEnv<S extends z.ZodTypeAny>(
  schema: S,
  source: Record<string, string | undefined>,
): z.infer<S> {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }
  return result.data;
}
