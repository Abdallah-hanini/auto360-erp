// Built-in sign-in (AUTH_MODE=builtin, cloud) in a Playwright page: password, then the first-login
// steps (own password, authenticator enrolment) or the authenticator code, until done(url).
// Same contract as keycloak-login.mjs: returns { newPassword, totpSecret, completed }.
import { randomBytes } from 'node:crypto';
import { totp } from './keycloak-login.mjs';

const nextWindow = () => (30 - (Math.floor(Date.now() / 1000) % 30) + 1) * 1000;

export async function builtinLogin(page, { username, password, done: doneUrl, totpSecret: knownSecret }) {
  // The sign-in page itself lives under /<locale>/, which a caller's done() may also match.
  const done = (u) => !new URL(u).pathname.includes('/sign-in') && doneUrl(u);
  const form = page.locator('form[data-signin-step]');
  const alert = form.locator('[role=alert]');
  await page.waitForSelector('form[data-signin-step="password"]');
  const completed = { password: false, totp: false, otpAttempts: 0, totpAttempts: 0 };
  let newPassword = password;
  let totpSecret = knownSecret;

  /** Submits and waits until the page signed in, moved to another step, or showed an error. */
  const submit = async (button) => {
    const before = await form.getAttribute('data-signin-step');
    const alertBefore = (await alert.count()) ? await alert.innerText() : '';
    await page.getByRole('button', { name: button }).click();
    for (let i = 0; i < 150; i++) {
      await page.waitForTimeout(200);
      if (done(page.url())) return null;
      if (!(await form.count())) continue;
      const step = await form.getAttribute('data-signin-step').catch(() => null);
      const text = (await alert.count()) ? await alert.innerText().catch(() => '') : '';
      if (text && text !== alertBefore) return text;
      if (step && step !== before && !text) return null;
    }
    throw new Error(`sign-in step "${before}" did not finish; at ${page.url()}`);
  };

  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  let error = await submit('Sign in');
  if (error) throw new Error(`sign-in refused: ${error}`);

  for (let round = 0; round < 6 && !done(page.url()); round++) {
    const step = await form.getAttribute('data-signin-step');
    if (step === 'change_password') {
      if (completed.password) throw new Error('new password was rejected');
      newPassword = `Np-${randomBytes(12).toString('base64url')}`;
      await page.getByLabel('New password', { exact: true }).fill(newPassword);
      await page.getByLabel('Repeat the new password').fill(newPassword);
      error = await submit('Save and continue');
      if (error) throw new Error(`new password refused: ${error}`);
      completed.password = true;
    } else if (step === 'enrol_totp') {
      if (completed.totpAttempts >= 2) throw new Error('authenticator code was rejected twice');
      if (completed.totpAttempts === 1) await page.waitForTimeout(nextWindow());
      completed.totpAttempts++;
      totpSecret = (await page.locator('[data-totp-secret]').innerText()).trim();
      await page.getByLabel('Code').fill(totp(totpSecret));
      error = await submit('Verify');
      if (!error) completed.totp = true;
    } else if (step === 'totp') {
      if (!totpSecret) throw new Error('an authenticator code was asked for but no secret is known');
      if (completed.otpAttempts >= 2) throw new Error('authenticator code was rejected twice');
      // A code already used (e.g. at enrolment a moment ago) is refused: use the next window's.
      if (completed.otpAttempts === 1) await page.waitForTimeout(nextWindow());
      completed.otpAttempts++;
      await page.getByLabel('Code').fill(totp(totpSecret));
      error = await submit('Verify');
    } else {
      throw new Error(`unexpected sign-in step "${step}" at ${page.url()}`);
    }
  }
  await page.waitForURL((u) => done(u.toString()), { timeout: 15000 });
  return { newPassword, totpSecret, completed };
}
