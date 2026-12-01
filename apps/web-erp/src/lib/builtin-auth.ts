import 'server-only';
import { decodeJwt } from 'jose';
import type { SignInConfig } from './config';
import type { SessionData } from './session-crypto';

/** Built-in sign-in (AUTH_MODE=builtin): the web server talks to the API's /auth endpoints. */

export interface BuiltinTokens {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresIn: number;
}

export interface BuiltinStep {
  status: 'change_password' | 'enrol_totp' | 'totp' | 'done';
  challenge?: string;
  tokens?: BuiltinTokens;
  locale?: 'en' | 'ar';
}

export type AuthCall<T> = { ok: true; data: T } | { ok: false; status: number; detail?: string };

export async function authCall<T>(c: SignInConfig, path: string, body: object): Promise<AuthCall<T>> {
  let res: Response;
  try {
    res = await fetch(`${c.apiUrl}/api/v1/auth/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch (err) {
    console.warn(`sign-in: API unreachable (${path}):`, err instanceof Error ? err.message : err);
    return { ok: false, status: 0 };
  }
  if (res.status === 204) return { ok: true, data: undefined as T };
  const json = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok) return { ok: false, status: res.status, detail: json?.detail };
  return { ok: true, data: json as T };
}

export function sessionFromBuiltin(t: BuiltinTokens): SessionData {
  const now = Math.floor(Date.now() / 1000);
  const sub = decodeJwt(t.accessToken).sub;
  if (!sub) throw new Error('access token without subject');
  return {
    sub,
    accessToken: t.accessToken,
    accessTokenExpiresAt: now + t.expiresIn,
    refreshToken: t.refreshToken,
    refreshTokenExpiresAt: now + t.refreshExpiresIn,
    idToken: '',
  };
}

export async function builtinRefresh(c: SignInConfig, s: SessionData): Promise<SessionData | null> {
  const r = await authCall<BuiltinStep>(c, 'refresh', { refreshToken: s.refreshToken });
  if (!r.ok || !r.data.tokens) {
    if (r.ok || r.status !== 401) console.warn('session refresh failed:', r.ok ? 'no tokens' : r.status);
    return null;
  }
  return sessionFromBuiltin(r.data.tokens);
}

export async function builtinLogout(c: SignInConfig, s: SessionData): Promise<void> {
  await authCall(c, 'logout', { refreshToken: s.refreshToken });
}
