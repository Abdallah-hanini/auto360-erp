'use server';

import type { MessageKey } from '@erp/localization';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { authCall, sessionFromBuiltin, type BuiltinStep } from '@/lib/builtin-auth';
import { signInConfig } from '@/lib/config';
import { safeReturnTo } from '@/lib/session-crypto';
import { writeSession } from '@/lib/session';

export interface SignInState {
  step: 'password' | 'change_password' | 'enrol_totp' | 'totp';
  challenge?: string;
  enrol?: { secret: string; otpauthUrl: string; qrSvg: string };
  error?: MessageKey;
  username?: string;
}

const failure = (status: number, fallback: MessageKey): MessageKey =>
  status === 0 || status >= 500 ? 'signin.unavailable' : status === 429 ? 'signin.tooMany' : fallback;

/**
 * One server action for every step of the built-in sign-in. The API checks each step; this only
 * carries the short-lived challenge between them and stores the session cookie at the end.
 */
export async function signInStep(
  locale: string,
  rawReturnTo: string,
  prev: SignInState,
  form: FormData,
): Promise<SignInState> {
  const c = signInConfig();
  if (!c || c.mode !== 'builtin') return { step: 'password', error: 'signin.unavailable' };
  const returnTo = safeReturnTo(rawReturnTo, `/${locale}`);
  const field = (k: string) => String(form.get(k) ?? '');
  const startOver = (error: MessageKey): SignInState => ({
    step: 'password',
    error,
    username: prev.username,
  });

  let r;
  if (prev.step === 'password') {
    const username = field('username').trim();
    r = await authCall<BuiltinStep>(c, 'login', { username, password: field('password') });
    if (!r.ok) return { step: 'password', username, error: failure(r.status, 'signin.invalid') };
    prev = { ...prev, username };
  } else if (prev.step === 'change_password') {
    if (field('newPassword') !== field('confirmPassword')) return { ...prev, error: 'signin.mismatch' };
    r = await authCall<BuiltinStep>(c, 'password', {
      challenge: prev.challenge ?? '',
      newPassword: field('newPassword'),
    });
    if (!r.ok)
      return r.status === 422 || r.status === 400
        ? { ...prev, error: 'signin.weakPassword' }
        : r.status === 401
          ? startOver('signin.expired')
          : { ...prev, error: failure(r.status, 'signin.expired') };
  } else {
    r = await authCall<BuiltinStep>(c, 'totp', {
      challenge: prev.challenge ?? '',
      code: field('code').trim(),
    });
    if (!r.ok) {
      if (r.status === 401 && r.detail?.includes('expired')) return startOver('signin.expired');
      return { ...prev, error: failure(r.status, 'signin.wrongCode') };
    }
  }

  const step = r.data;
  if (step.status === 'done' && step.tokens) {
    await writeSession(await cookies(), c, sessionFromBuiltin(step.tokens));
    redirect(returnTo);
  }
  if (step.status === 'enrol_totp') {
    const setup = await authCall<{ secret: string; otpauthUrl: string; challenge: string }>(c, 'totp/setup', {
      challenge: step.challenge ?? '',
    });
    if (!setup.ok) return startOver(failure(setup.status, 'signin.expired'));
    const qrSvg = await QRCode.toString(setup.data.otpauthUrl, { type: 'svg', margin: 1, width: 200 });
    return {
      step: 'enrol_totp',
      challenge: setup.data.challenge,
      enrol: { secret: setup.data.secret, otpauthUrl: setup.data.otpauthUrl, qrSvg },
      username: prev.username,
    };
  }
  if (step.status === 'done') return startOver('signin.unavailable');
  return { step: step.status, challenge: step.challenge, username: prev.username };
}
