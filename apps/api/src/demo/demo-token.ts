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

/**
 * Demo sessions only read. Every change (postings, payments, stock, users, settings, deletions) is
 * refused, whatever the account's own permissions say.
 */
export function demoAllows(method: string): boolean {
  return method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
}
