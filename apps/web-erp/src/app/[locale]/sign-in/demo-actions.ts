'use server';

import { isLocale, type MessageKey } from '@erp/localization';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { demoConfig, demoSignIn, sessionFromDemo } from '@/lib/demo';
import { writeSession } from '@/lib/session';

export interface DemoState {
  error?: MessageKey;
}

/** Signs in a listed demo account. The API decides who may be entered; this only keeps the session. */
export async function demoLogin(rawLocale: string, _prev: DemoState, form: FormData): Promise<DemoState> {
  const locale = isLocale(rawLocale) ? rawLocale : 'en';
  const c = demoConfig();
  if (!c) return { error: 'demo.unavailable' };
  const userId = String(form.get('userId') ?? '');
  if (!userId) return { error: 'demo.choose' };
  const r = await demoSignIn(c, userId);
  if (!r.ok)
    return {
      error: r.status === 429 ? 'signin.tooMany' : r.status === 403 ? 'demo.notAllowed' : 'demo.unavailable',
    };
  await writeSession(await cookies(), c, sessionFromDemo(r.data));
  // One company: straight to its dashboard (which shows what the person's permissions allow).
  const [only, ...more] = r.data.companyIds;
  redirect(only && !more.length ? `/${locale}/c/${only}` : `/${locale}`);
}
