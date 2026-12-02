import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { signInConfig } from '@/lib/config';
import { builtinLogout } from '@/lib/builtin-auth';
import { oidc, oidcConfiguration } from '@/lib/oidc';
import { clearSessionCookies, readSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/**
 * POST only, from our own pages (Origin check), so other sites cannot sign staff out.
 * Form field `switch=1` ("Switch user"): after both sessions end, open the sign-in form at once
 * (prompt=login) so another person can sign in with their own password and code.
 */
export async function POST(req: NextRequest) {
  const c = signInConfig();
  if (!c) return new NextResponse('Sign-in is not configured on this server.', { status: 503 });
  if (req.headers.get('origin') !== c.publicUrl) return new NextResponse('Forbidden', { status: 403 });
  const form = await req.formData().catch(() => null);
  const switching = form?.get('switch') === '1';
  const locale = form?.get('locale') === 'ar' ? 'ar' : 'en';
  const after = switching
    ? c.mode === 'builtin'
      ? `${c.publicUrl}/${locale}/sign-in?returnTo=${encodeURIComponent(`/${locale}`)}`
      : `${c.publicUrl}/session/login?prompt=login&returnTo=${encodeURIComponent(`/${locale}`)}`
    : `${c.publicUrl}/`;
  const session = await readSession();
  clearSessionCookies(await cookies());
  // A demo session exists only in our cookie: sign out and switch both return to the account chooser.
  if (session?.demo) return NextResponse.redirect(`${c.publicUrl}/${locale}/sign-in`, 303);
  if (c.mode === 'builtin') {
    // End the sign-in at the API too, so its refresh token is useless if it was copied.
    if (session) await builtinLogout(c, session);
    return NextResponse.redirect(after, 303);
  }
  if (!session?.idToken) return NextResponse.redirect(after, 303);
  // Also end the Keycloak session so the next visitor on a shared device must sign in again.
  const url = oidc.buildEndSessionUrl(oidcConfiguration(c), {
    id_token_hint: session.idToken,
    post_logout_redirect_uri: after,
  });
  return NextResponse.redirect(url.href, 303);
}
