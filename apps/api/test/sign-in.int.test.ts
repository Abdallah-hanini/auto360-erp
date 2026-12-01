import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { totpAt, totpStep } from '../src/identity/crypto';
import { api, bootApp, uid } from './helpers';

/** Built-in sign-in (AUTH_MODE=builtin) against real PostgreSQL. */
const SECRET = 'test-auth-secret-0123456789-abcdefghijklmnop';
const SETUP = 'setup-token-0123456789abcdef';

let app: INestApplication;
let prisma: PrismaClient;

const post = (url: string, body: object) => api(app).post(url, body);
const strong = () => `Strong-${uid()}-${uid()}`;
const codeNow = (secret: string, offset = 0) => totpAt(secret, totpStep(Date.now()) + offset);

/** Runs setup with no platform administrator present (others are restored afterwards). */
async function setupOwner(): Promise<{ username: string; temporaryPassword: string }> {
  const admins = await prisma.user.findMany({ where: { isPlatformAdmin: true }, select: { id: true } });
  await prisma.user.updateMany({
    where: { id: { in: admins.map((a) => a.id) } },
    data: { isPlatformAdmin: false },
  });
  try {
    const username = `owner.${uid()}`;
    const body = {
      token: SETUP,
      username,
      email: `${username}@shop.invalid`,
      firstName: 'Shop',
      lastName: 'Owner',
    };
    await post('/auth/setup', { ...body, token: 'x'.repeat(SETUP.length) }).expect(403);
    const res = await post('/auth/setup', body).expect(201);
    await post('/auth/setup', { ...body, username: `${username}x` }).expect(403); // only once
    return res.body;
  } finally {
    await prisma.user.updateMany({
      where: { id: { in: admins.map((a) => a.id) } },
      data: { isPlatformAdmin: true },
    });
  }
}

/** Full first sign-in: temporary password → own password → authenticator → tokens. */
async function firstSignIn(username: string, temporaryPassword: string) {
  const s1 = await post('/auth/login', { username, password: temporaryPassword }).expect(200);
  expect(s1.body.status).toBe('change_password');
  const password = strong();
  const s2 = await post('/auth/password', { challenge: s1.body.challenge, newPassword: password }).expect(
    200,
  );
  expect(s2.body.status).toBe('enrol_totp');
  const setup = await post('/auth/totp/setup', { challenge: s2.body.challenge }).expect(200);
  expect(setup.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
  const s3 = await post('/auth/totp', {
    challenge: setup.body.challenge,
    code: codeNow(setup.body.secret),
  }).expect(200);
  expect(s3.body.status).toBe('done');
  return { password, secret: setup.body.secret as string, tokens: s3.body.tokens };
}

beforeAll(async () => {
  ({ app, prisma } = await bootApp({ AUTH_MODE: 'builtin', AUTH_SECRET: SECRET, AUTH_SETUP_TOKEN: SETUP }));
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('built-in sign-in', () => {
  let owner: { username: string; temporaryPassword: string };
  let ownerPassword: string;
  let ownerSecret: string;
  let ownerAccess: string;
  let ownerRefresh: string;

  it('setup creates the first owner once; first sign-in sets a password and an authenticator', async () => {
    owner = await setupOwner();
    const { username, temporaryPassword } = owner;
    const s1 = await post('/auth/login', { username, password: temporaryPassword }).expect(200);
    // Password rules: length, not the username, not the current (temporary) password.
    await post('/auth/password', { challenge: s1.body.challenge, newPassword: 'short' }).expect(422);
    await post('/auth/password', {
      challenge: s1.body.challenge,
      newPassword: `xx${username}xx-long`,
    }).expect(422);
    await post('/auth/password', { challenge: s1.body.challenge, newPassword: temporaryPassword }).expect(
      422,
    );
    // The access-token guard never accepts a challenge.
    await api(app, s1.body.challenge).get('/me').expect(401);

    const r = await firstSignIn(username, temporaryPassword);
    ownerPassword = r.password;
    ownerSecret = r.secret;
    ownerAccess = r.tokens.accessToken;
    ownerRefresh = r.tokens.refreshToken;
    const me = await api(app, ownerAccess).get('/me').expect(200);
    expect(me.body.user.isPlatformAdmin).toBe(true);
  });

  it('a used code is refused; the next one works; challenges die with the step', async () => {
    const s = await post('/auth/login', { username: owner.username, password: ownerPassword }).expect(200);
    expect(s.body.status).toBe('totp');
    await post('/auth/totp', { challenge: s.body.challenge, code: codeNow(ownerSecret) }).expect(401); // replay
    const ok = await post('/auth/totp', {
      challenge: s.body.challenge,
      code: codeNow(ownerSecret, 1),
    }).expect(200);
    expect(ok.body.status).toBe('done');
    await post('/auth/totp', { challenge: s.body.challenge, code: codeNow(ownerSecret, 1) }).expect(401);
    // The temporary password no longer works.
    await post('/auth/login', { username: owner.username, password: owner.temporaryPassword }).expect(401);
  });

  it('unknown users and wrong passwords get the same answer; 5 failures lock for 15 minutes', async () => {
    const unknown = await post('/auth/login', {
      username: `nobody.${uid()}`,
      password: 'whatever-123',
    }).expect(401);
    const wrong = await post('/auth/login', {
      username: owner.username,
      password: 'wrong-password-1',
    }).expect(401);
    expect(unknown.body.detail).toBe(wrong.body.detail);
    for (let i = 0; i < 4; i++)
      await post('/auth/login', { username: owner.username, password: 'wrong-password-1' }).expect(401);
    const locked = await post('/auth/login', { username: owner.username, password: ownerPassword }).expect(
      401,
    );
    expect(locked.body.detail).toBe(wrong.body.detail);
    const cred = await prisma.credential.findUniqueOrThrow({ where: { username: owner.username } });
    expect(cred.lockedUntil!.getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    await prisma.credential.update({
      where: { subject: cred.subject },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });
    await post('/auth/login', { username: owner.username, password: ownerPassword }).expect(200);
  });

  it('refresh rotates; an old token after the grace window ends every session; logout ends the sign-in', async () => {
    const r1 = await post('/auth/refresh', { refreshToken: ownerRefresh }).expect(200);
    const next = r1.body.tokens.refreshToken as string;
    expect(next).not.toBe(ownerRefresh);
    await api(app, r1.body.tokens.accessToken).get('/me').expect(200);
    // A second use inside the grace window (two tabs) is refused without ending the sign-in.
    await post('/auth/refresh', { refreshToken: ownerRefresh }).expect(401);
    const r2 = await post('/auth/refresh', { refreshToken: next }).expect(200);
    // Later reuse of an old token is treated as theft.
    await prisma.authSession.updateMany({
      where: { rotatedAt: { not: null } },
      data: { rotatedAt: new Date(Date.now() - 60_000) },
    });
    await post('/auth/refresh', { refreshToken: ownerRefresh }).expect(401);
    await post('/auth/refresh', { refreshToken: r2.body.tokens.refreshToken }).expect(401);

    // Time passes: the last used code is a minute old.
    await prisma.credential.update({
      where: { username: owner.username },
      data: { totpLastStep: BigInt(totpStep(Date.now()) - 2) },
    });
    const s = await post('/auth/login', { username: owner.username, password: ownerPassword }).expect(200);
    const done = await post('/auth/totp', { challenge: s.body.challenge, code: codeNow(ownerSecret) });
    expect(done.status).toBe(200);
    await post('/auth/logout', { refreshToken: done.body.tokens.refreshToken }).expect(204);
    await post('/auth/refresh', { refreshToken: done.body.tokens.refreshToken }).expect(401);
    ownerAccess = done.body.tokens.accessToken;
  });

  it('staff accounts: onboarding, temporary password reset, deactivation', async () => {
    const c = api(app, ownerAccess);
    const companyId = (
      await c
        .post('/companies', {
          code: `B${uid()}`,
          legalName: 'Built-in sign-in fixture',
          baseCurrency: 'QAR',
          timezone: 'Asia/Qatar',
          initialAdminUserId: (await c.get('/me').expect(200)).body.user.id,
        })
        .expect(201)
    ).body.id as string;
    const roleId = (
      await c
        .post(`/companies/${companyId}/roles`, {
          code: 'clerk',
          name: 'Clerk',
          permissions: ['accounting.journal.read'],
        })
        .expect(201)
    ).body.id as string;
    const username = `staff.${uid()}`;
    const created = await c
      .post(`/companies/${companyId}/users`, {
        username,
        email: `${username}@shop.invalid`,
        firstName: 'Staff',
        lastName: 'Member',
        roleId,
        requireOtp: false,
      })
      .expect(201);
    const userId = created.body.user?.id ?? created.body.id;
    // Same username again: conflict, nothing half-created.
    await c
      .post(`/companies/${companyId}/users`, {
        username,
        email: `other.${username}@shop.invalid`,
        firstName: 'Staff',
        lastName: 'Twin',
        roleId,
        requireOtp: false,
      })
      .expect(409);

    const s1 = await post('/auth/login', { username, password: created.body.temporaryPassword }).expect(200);
    expect(s1.body.status).toBe('change_password');
    const pw = strong();
    const s2 = await post('/auth/password', { challenge: s1.body.challenge, newPassword: pw }).expect(200);
    expect(s2.body.status).toBe('done'); // no authenticator required for this account
    await api(app, s2.body.tokens.accessToken).get('/me').expect(200);

    const reset = await c.post(`/companies/${companyId}/users/${userId}/reset-password`, {}).expect(200);
    await post('/auth/refresh', { refreshToken: s2.body.tokens.refreshToken }).expect(401); // sessions ended
    await post('/auth/login', { username, password: pw }).expect(401);
    const s3 = await post('/auth/login', { username, password: reset.body.temporaryPassword }).expect(200);
    expect(s3.body.status).toBe('change_password');

    await c
      .post(`/companies/${companyId}/users/${userId}/status`, { status: 'inactive', reason: 'Left the shop' })
      .expect(200);
    await post('/auth/login', { username, password: reset.body.temporaryPassword }).expect(401);
  });
});

describe('oidc mode', () => {
  it('has no built-in sign-in', async () => {
    const { app: oidc, prisma: p } = await bootApp();
    await api(oidc).post('/auth/login', { username: 'a', password: 'b' }).expect(404);
    await oidc.close();
    await p.$disconnect();
  });
});
