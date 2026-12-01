import { jwtVerify, SignJWT } from 'jose';

/** Issuer of built-in access tokens; iam.user rows of built-in accounts carry it as oidc_issuer. */
export const BUILTIN_ISSUER = 'urn:auto360:builtin';
export const ACCESS_AUDIENCE = 'erp-api';
const CHALLENGE_AUDIENCE = 'urn:auto360:sign-in-challenge';

export const ACCESS_TTL_S = 10 * 60;
export const REFRESH_TTL_S = 12 * 60 * 60;
const CHALLENGE_TTL_S = 10 * 60;

export type NextStep = 'change_password' | 'enrol_totp' | 'totp';

export function signAccessToken(key: Uint8Array, subject: string, sessionFamily: string): Promise<string> {
  return new SignJWT({ sid: sessionFamily })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(BUILTIN_ISSUER)
    .setAudience(ACCESS_AUDIENCE)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_S}s`)
    .sign(key);
}

/**
 * A short-lived proof that the password was right, carrying the step still owed. `ver` is the
 * account version: any change to the account (password set, code enrolled) voids older challenges.
 */
export function signChallenge(
  key: Uint8Array,
  subject: string,
  next: NextStep,
  ver: number,
): Promise<string> {
  return new SignJWT({ next, ver })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(BUILTIN_ISSUER)
    .setAudience(CHALLENGE_AUDIENCE)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(`${CHALLENGE_TTL_S}s`)
    .sign(key);
}

export async function verifyChallenge(
  key: Uint8Array,
  token: string,
): Promise<{ subject: string; next: NextStep; ver: number } | null> {
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer: BUILTIN_ISSUER,
      audience: CHALLENGE_AUDIENCE,
      algorithms: ['HS256'],
      requiredClaims: ['sub', 'exp'],
    });
    const next = payload.next;
    if (next !== 'change_password' && next !== 'enrol_totp' && next !== 'totp') return null;
    if (typeof payload.ver !== 'number' || !payload.sub) return null;
    return { subject: payload.sub, next, ver: payload.ver };
  } catch {
    return null;
  }
}
