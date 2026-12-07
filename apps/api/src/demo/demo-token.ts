import type { User } from '@prisma/client';
import { jwtVerify, SignJWT } from 'jose';
import { hkdfSync } from 'node:crypto';
import type { ApiEnv } from '../config/env';
import { ACCESS_AUDIENCE } from '../identity/tokens';

/** Issuer of demo access tokens. No iam.user row carries it: the subject is the user's own id. */
export const DEMO_ISSUER = 'urn:auto360:demo';

function demoKey(env: ApiEnv): Uint8Array {
  if (!env.ENABLE_DEMO_MODE || !env.DEMO_AUTH_SECRET) throw new Error('demo mode is not enabled');
  return new Uint8Array(hkdfSync('sha256', env.DEMO_AUTH_SECRET, 'erp-api', 'erp demo access v1', 32));
}

export function signDemoToken(env: ApiEnv, userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(DEMO_ISSUER)
    .setAudience(ACCESS_AUDIENCE)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${env.DEMO_SESSION_MINUTES}m`)
    .sign(demoKey(env));
}

/** The user id of a valid demo token, otherwise null. */
export async function verifyDemoToken(env: ApiEnv, token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, demoKey(env), {
      issuer: DEMO_ISSUER,
      audience: ACCESS_AUDIENCE,
      algorithms: ['HS256'],
      requiredClaims: ['sub', 'exp'],
    });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

/** Whether this user may be used in demo mode right now. */
export function isDemoAccount(env: ApiEnv, user: Pick<User, 'email' | 'status'>): boolean {
  return (
    env.ENABLE_DEMO_MODE &&
    user.status === 'active' &&
    env.DEMO_USER_EMAILS.includes(user.email.toLowerCase())
  );
}

/** Access administration and identity: never changed from a demo session. */
const CLOSED_TO_DEMO = [
  /^\/api\/v1\/companies\/?$/,
  /^\/api\/v1\/users(\/|$)/,
  /^\/api\/v1\/auth(\/|$)/,
  /^\/api\/v1\/companies\/[^/]+\/(users|roles|role-assignments|role-templates)(\/|$)/,
];

const reading = (method: string) => method === 'GET' || method === 'HEAD' || method === 'OPTIONS';

/**
 * Demo sessions read. With DEMO_ALLOW_CHANGES they may also change data within their roles (the
 * permission checks still apply), but never users, roles, passwords or companies, and never as a
 * platform administrator.
 */
export function demoAllows(
  method: string,
  path: string,
  opts: { allowChanges: boolean; platformAdmin: boolean },
): boolean {
  if (reading(method)) return true;
  if (!opts.allowChanges || opts.platformAdmin) return false;
  const p = path.split('?')[0]!.replace(/\/+$/, '') || '/';
  return !CLOSED_TO_DEMO.some((re) => re.test(p));
}

/** Whether demo sessions of this account may change data at all. */
export function demoMayChange(env: ApiEnv, user: Pick<User, 'isPlatformAdmin'>): boolean {
  return env.DEMO_ALLOW_CHANGES && !user.isPlatformAdmin;
}
