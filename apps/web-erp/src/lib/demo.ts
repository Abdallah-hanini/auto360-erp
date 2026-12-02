import 'server-only';
import { createApiClient, type DemoSession, type DemoUser } from '@erp/api-client';
import { signInConfig, webConfig, type SignInConfig } from './config';
import type { SessionData } from './session-crypto';

export type { DemoSession, DemoUser };

/** The sign-in configuration when this web server offers demo mode, otherwise null. */
export function demoConfig(): SignInConfig | null {
  const c = signInConfig();
  return c && webConfig().ENABLE_DEMO_MODE ? c : null;
}

const client = (c: SignInConfig) =>
  createApiClient({
    baseUrl: c.apiUrl,
    fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
  });

export type DemoResult<T> = { ok: true; data: T } | { ok: false; status: number };

export async function listDemoUsers(c: SignInConfig): Promise<DemoResult<DemoUser[]>> {
  try {
    const { data, response } = await client(c).raw.GET('/api/v1/auth/demo/users');
    if (data) return { ok: true, data: data.users };
    console.warn(`demo accounts unavailable: API answered ${response.status}`);
    return { ok: false, status: response.status };
  } catch (err) {
    console.warn('demo accounts unavailable:', err instanceof Error ? err.message : err);
    return { ok: false, status: 0 };
  }
}

export async function demoSignIn(c: SignInConfig, userId: string): Promise<DemoResult<DemoSession>> {
  try {
    const { data, response } = await client(c).raw.POST('/api/v1/auth/demo/login', { body: { userId } });
    return data ? { ok: true, data } : { ok: false, status: response.status };
  } catch (err) {
    console.warn('demo sign-in failed:', err instanceof Error ? err.message : err);
    return { ok: false, status: 0 };
  }
}

/** Demo sessions carry no refresh token: they end when the access token does. */
export function sessionFromDemo(s: DemoSession): SessionData {
  const expiresAt = Math.floor(Date.now() / 1000) + s.expiresIn;
  return {
    sub: s.subject,
    accessToken: s.accessToken,
    accessTokenExpiresAt: expiresAt,
    refreshToken: '',
    refreshTokenExpiresAt: expiresAt,
    idToken: '',
    demo: true,
  };
}
