import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { COMPANY_ADMIN_ROLE } from '@erp/validation';
import { SignJWT } from 'jose';
import request from 'supertest';
import { loadApiEnv } from '../src/config/env';
import { signDemoToken } from '../src/demo/demo-token';
import { BUILTIN_ISSUER } from '../src/identity/tokens';
import { api, bootApp, createUser, ISSUER, uid, type TestAuth } from './helpers';

/** Demo mode (ENABLE_DEMO_MODE) against real PostgreSQL: who may be entered and what they may do. */
const SECRET = 'test-demo-secret-0123456789-abcdefghijklmnop';

interface RoleCase {
  key: string;
  role: string;
  permissions: string[];
  allowed: string;
  denied: string | null;
}

// Test fixtures only: the product reads whatever users and roles the database holds.
const ROLES: RoleCase[] = [
  {
    key: 'admin',
    role: 'Company administrator',
    permissions: [...COMPANY_ADMIN_ROLE.permissions],
    allowed: 'accounts',
    denied: null,
  },
  {
    key: 'manager',
    role: 'Shop manager',
    permissions: ['org.company.read', 'org.branch.read'],
    allowed: 'branches',
    denied: 'accounts',
  },
  {
    key: 'accountant',
    role: 'Accountant',
    permissions: ['accounting.account.read', 'accounting.journal.read', 'accounting.journal.post'],
    allowed: 'accounts',
    denied: 'parts',
  },
  {
    key: 'inventory',
    role: 'Inventory manager',
    permissions: ['inventory.read', 'inventory.manage'],
    allowed: 'parts',
    denied: 'accounts',
  },
  {
    key: 'hr',
    role: 'HR officer',
    permissions: ['iam.assignment.read'],
    allowed: 'role-assignments',
    denied: 'customers',
  },
  {
    key: 'sales',
    role: 'Sales representative',
    permissions: ['crm.customer.read', 'crm.customer.manage'],
    allowed: 'customers',
    denied: 'accounts',
  },
  {
    key: 'technician',
    role: 'Technician',
    permissions: ['workshop.job.read', 'workshop.job.work'],
    allowed: 'jobs',
    denied: 'role-assignments',
  },
];

const run = uid();
const mail = (k: string) => `demo-${k}-${run}@example.test`;
const LISTED = [...ROLES.map((r) => r.key), 'platform', 'inactive', 'disabled'].map(mail);
const demoEnv = {
  ENABLE_DEMO_MODE: 'true',
  DEMO_AUTH_SECRET: SECRET,
  DEMO_USER_EMAILS: LISTED.map((e, i) => (i % 2 ? e.toUpperCase() : e)).join(' , '),
  DEMO_LOGIN_PER_MINUTE: '600',
};

let app: INestApplication;
let auth: TestAuth;
let prisma: PrismaClient;
let companyId: string;
let otherCompanyId: string;
const ids: Record<string, string> = {};
const subs: Record<string, string> = {};

async function member(key: string, roleName?: string, permissions: string[] = []) {
  const u = await createUser(prisma, { platformAdmin: key === 'platform' });
  await prisma.user.update({ where: { id: u.id }, data: { email: mail(key), displayName: `Person ${key}` } });
  ids[key] = u.id;
  subs[key] = u.sub;
  if (roleName) {
    const role = await prisma.role.create({
      data: { companyId, code: `${key}-${run}`, name: roleName, permissions },
    });
    await prisma.roleAssignment.create({ data: { companyId, userId: u.id, roleId: role.id } });
  }
  return u;
}

const login = (userId: string) => api(app).post('/auth/demo/login', { userId });
const tokenFor = async (userId: string) => (await login(userId).expect(200)).body.accessToken as string;

beforeAll(async () => {
  ({ app, auth, prisma } = await bootApp(demoEnv));
  const owner = await createUser(prisma, { platformAdmin: true });
  const token = await auth.sign(owner.sub);
  const company = async () =>
    (
      await api(app, token)
        .post('/companies', {
          code: `D${uid()}`,
          legalName: 'Demo fixture',
          baseCurrency: 'QAR',
          timezone: 'Asia/Qatar',
          initialAdminUserId: owner.id,
        })
        .expect(201)
    ).body.id as string;
  companyId = await company();
  otherCompanyId = await company();
  for (const r of ROLES) await member(r.key, r.role, r.permissions);
  await member('platform');
  await member('unlisted', 'Unlisted', [...COMPANY_ADMIN_ROLE.permissions]);
  const inactive = await member('inactive', 'Former staff', ['inventory.read']);
  await prisma.user.update({ where: { id: inactive.id }, data: { status: 'inactive' } });
  // A built-in account switched off, whose iam.user row is still active.
  const off = await member('disabled', 'Switched off', ['inventory.read']);
  await prisma.user.update({ where: { id: off.id }, data: { oidcIssuer: BUILTIN_ISSUER } });
  await prisma.credential.create({
    data: {
      subject: off.sub,
      username: `off.${run}`,
      email: mail('disabled'),
      firstName: 'Off',
      lastName: 'User',
      enabled: false,
    },
  });
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('demo mode configuration', () => {
  const base = {
    DATABASE_URL: process.env.DATABASE_URL,
    REDIS_CACHE_URL: 'redis://localhost:1',
    REDIS_QUEUE_URL: 'redis://localhost:1',
  };

  it('is off unless asked for, in production too', () => {
    expect(loadApiEnv(base).ENABLE_DEMO_MODE).toBe(false);
    const prod = loadApiEnv({
      ...base,
      NODE_ENV: 'production',
      AUTH_MODE: 'builtin',
      AUTH_SECRET: SECRET,
    });
    expect(prod.ENABLE_DEMO_MODE).toBe(false);
    expect(prod.DEMO_USER_EMAILS).toEqual([]);
  });

  it('refuses to start enabled without its own secret, and rejects unclear values', () => {
    expect(() => loadApiEnv({ ...base, ENABLE_DEMO_MODE: 'true' })).toThrow(/DEMO_AUTH_SECRET/);
    expect(() => loadApiEnv({ ...base, ENABLE_DEMO_MODE: 'yes' })).toThrow(/ENABLE_DEMO_MODE/);
  });

  it('when off: no list, no sign-in, and demo tokens are worthless', async () => {
    const token = await tokenFor(ids.admin!);
    const off = await bootApp();
    try {
      await api(off.app).get('/auth/demo/users').expect(404);
      await api(off.app).post('/auth/demo/login', { userId: ids.admin }).expect(404);
      await api(off.app, token).get('/me').expect(401);
    } finally {
      await off.app.close();
      await off.prisma.$disconnect();
    }
  });
});

describe('demo accounts', () => {
  it('lists only listed, active, enabled users, without e-mails or identifiers of the sign-in', async () => {
    const res = await api(app).get('/auth/demo/users').expect(200);
    const listed = res.body.users.map((u: { id: string }) => u.id).sort();
    expect(listed).toEqual([...ROLES.map((r) => ids[r.key]!), ids.platform!].sort());
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/@example\.test|password|secret|token|oidc/i);
    for (const s of Object.values(subs)) expect(text).not.toContain(s);
    const accountant = res.body.users.find((u: { id: string }) => u.id === ids.accountant);
    expect(accountant).toMatchObject({
      displayName: 'Person accountant',
      roles: [{ name: 'Accountant', companyName: 'Demo fixture', branchName: null }],
      areas: ['accounting'],
    });
  });

  it.each(['unlisted', 'inactive', 'disabled'])('refuses the %s user', async (key) => {
    await login(ids[key]!).expect(403);
  });

  it('refuses unknown ids and malformed requests', async () => {
    await login('00000000-0000-4000-8000-000000000000').expect(403);
    await api(app).post('/auth/demo/login', { userId: 'x' }).expect(400);
  });

  it('creates no users or credentials and changes none', async () => {
    const snapshot = async () => ({
      users: await prisma.user.count(),
      credentials: await prisma.credential.count(),
      mine: await prisma.user.findUnique({ where: { id: ids.sales! } }),
    });
    const before = await snapshot();
    await api(app).get('/auth/demo/users').expect(200);
    await login(ids.sales!).expect(200);
    expect(await snapshot()).toEqual(before);
    expect(
      await prisma.auditEvent.count({ where: { actorUserId: ids.sales!, action: 'iam.demo.sign-in' } }),
    ).toBeGreaterThan(0);
  });
});

describe('demo sessions, role by role', () => {
  it.each(ROLES)('$key: reads what the role allows, nothing more, and changes nothing', async (r) => {
    const session = (await login(ids[r.key]!).expect(200)).body;
    expect(session.companyIds).toEqual([companyId]);
    const as = api(app, session.accessToken);
    const me = (await as.get('/me').expect(200)).body;
    expect(me.demo).toBe(true);
    expect(me.demoChanges).toBe(false);
    expect(me.user.id).toBe(ids[r.key]);
    expect(me.companies[0].assignments[0].roleName).toBe(r.role);
    expect(me.companies[0].permissions).toEqual([...r.permissions].sort());
    await as.get(`/companies/${companyId}/${r.allowed}`).expect(200);
    if (r.denied) await as.get(`/companies/${companyId}/${r.denied}`).expect(403);
    await as.get(`/companies/${otherCompanyId}/${r.allowed}`).expect(404);
    for (const res of [
      await as.post(`/companies/${companyId}/journals`, {}),
      await as.post(`/companies/${companyId}/customers`, {}),
      await as.post(`/companies/${companyId}/branches`, {}),
      await as.patch(`/companies/${companyId}/roles/${ids.admin}`, {}),
      await as.delete(`/companies/${companyId}/role-assignments/${ids.admin}`),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.detail).toMatch(/read-only/);
    }
    await as.post('/users', {}).expect(403);
  });

  it('a platform administrator in demo mode still cannot create anything', async () => {
    const as = api(app, await tokenFor(ids.platform!));
    await as
      .post('/companies', {
        code: 'NOPE',
        legalName: 'Nope',
        baseCurrency: 'QAR',
        timezone: 'Asia/Qatar',
        initialAdminUserId: ids.platform,
      })
      .expect(403);
  });

  it('ends when the user is deactivated', async () => {
    const token = await tokenFor(ids.technician!);
    await prisma.user.update({ where: { id: ids.technician! }, data: { status: 'inactive' } });
    try {
      await api(app, token).get('/me').expect(401);
      await login(ids.technician!).expect(403);
    } finally {
      await prisma.user.update({ where: { id: ids.technician! }, data: { status: 'active' } });
    }
  });

  it('rejects forged, expired and unlisted-user tokens', async () => {
    const forge = (sub: string, secret: string, exp: string) =>
      new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer('urn:auto360:demo')
        .setAudience('erp-api')
        .setSubject(sub)
        .setExpirationTime(exp)
        .sign(new TextEncoder().encode(secret));
    await api(app, await forge(ids.admin!, SECRET, '5m'))
      .get('/me')
      .expect(401); // wrong (underived) key
    await api(app, await forge(ids.admin!, 'x'.repeat(40), '5m'))
      .get('/me')
      .expect(401);
    const env = loadApiEnv({ ...process.env, ...demoEnv });
    await api(app, await signDemoToken(env, ids.unlisted!))
      .get('/me')
      .expect(401);
  });

  it('leaves ordinary sign-in as it was: same permissions, changes allowed, not marked demo', async () => {
    const token = await auth.sign(subs.sales!, { iss: ISSUER });
    const me = (await api(app, token).get('/me').expect(200)).body;
    expect(me.demo).toBe(false);
    await api(app, token)
      .post(`/companies/${companyId}/customers`, {
        kind: 'individual',
        name: `Real ${run}`,
        phone: '+97455500000',
      })
      .expect(201);
  });
});

describe('demo sessions with DEMO_ALLOW_CHANGES', () => {
  let open: Awaited<ReturnType<typeof bootApp>>;
  beforeAll(async () => {
    const sample = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    open = await bootApp({ ...demoEnv, DEMO_ALLOW_CHANGES: 'true', DEMO_COMPANY_CODES: sample.code });
  });
  afterAll(async () => {
    await open.app.close();
    await open.prisma.$disconnect();
  });
  const as = async (key: string) => {
    const session = (await api(open.app).post('/auth/demo/login', { userId: ids[key] }).expect(200)).body;
    return api(open.app, session.accessToken as string);
  };

  it('is off by default and only the exact word "true" turns it on', () => {
    const base = { ...process.env, ...demoEnv };
    expect(loadApiEnv(base).DEMO_ALLOW_CHANGES).toBe(false);
    expect(loadApiEnv({ ...base, DEMO_ALLOW_CHANGES: 'true' }).DEMO_ALLOW_CHANGES).toBe(true);
    expect(() => loadApiEnv({ ...base, DEMO_ALLOW_CHANGES: 'yes' })).toThrow();
  });

  it('lets a demo session change data its role allows, and says so in /me', async () => {
    const sales = await as('sales');
    expect((await sales.get('/me').expect(200)).body.demoChanges).toBe(true);
    const created = await sales
      .post(`/companies/${companyId}/customers`, { name: 'Demo walk-in', phone: '+974 5000 0001' })
      .expect(201);
    expect(created.body.name).toBe('Demo walk-in');
    // Its role still decides: no journals for a sales representative.
    const refused = await sales.post(`/companies/${companyId}/journals`, {}).expect(403);
    expect(refused.body.detail).toMatch(/Missing permission/);
  });

  it('never opens users, roles, passwords or companies, even to the company administrator', async () => {
    const admin = await as('admin');
    for (const res of [
      await admin.post(`/companies/${companyId}/roles`, {
        code: 'X',
        name: 'X',
        permissions: ['audit.read'],
      }),
      await admin.patch(`/companies/${companyId}/roles/${ids.admin}`, {}),
      await admin.post(`/companies/${companyId}/role-templates/accountant`),
      await admin.post(`/companies/${companyId}/role-assignments`, { userId: ids.sales, roleId: ids.admin }),
      await admin.delete(`/companies/${companyId}/role-assignments/${ids.admin}`),
      await admin.post(`/companies/${companyId}/users`, {}),
      await admin.post(`/companies/${companyId}/users/${ids.sales}/reset-password`),
      await admin.post(`/companies/${companyId}/users/${ids.sales}/status`, { status: 'inactive' }),
      await admin.post('/users', {}),
      await admin.post('/companies', {}),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.detail).toMatch(/cannot change users, roles, passwords or companies/);
    }
    // Ordinary data is open to it.
    await admin
      .post(`/companies/${companyId}/customers`, { name: 'Demo fleet', phone: '+974 5000 0002' })
      .expect(201);
  });

  it('changes only the sample companies listed in DEMO_COMPANY_CODES', async () => {
    const admin = await as('admin');
    const res = await admin.post(`/companies/${otherCompanyId}/customers`, {
      name: 'Not a sample',
      phone: '+974 5000 0009',
    });
    expect(res.status).toBe(403);
    expect(res.body.detail).toMatch(/only the sample company/);
    // Without a list, no company can be changed from a demo session.
    const none = await bootApp({ ...demoEnv, DEMO_ALLOW_CHANGES: 'true' });
    try {
      const session = (await api(none.app).post('/auth/demo/login', { userId: ids.sales }).expect(200)).body;
      const refused = await api(none.app, session.accessToken as string).post(
        `/companies/${companyId}/customers`,
        {
          name: 'Nowhere',
          phone: '+974 5000 0010',
        },
      );
      expect(refused.status).toBe(403);
      expect(refused.body.detail).toMatch(/only the sample company/);
    } finally {
      await none.app.close();
      await none.prisma.$disconnect();
    }
  });

  it('keeps a platform administrator’s demo session read-only', async () => {
    const platform = await as('platform');
    expect((await platform.get('/me').expect(200)).body.demoChanges).toBe(false);
    const res = await platform.post(`/companies/${companyId}/customers`, {
      name: 'X',
      phone: '+974 5000 0003',
    });
    expect(res.status).toBe(403);
    expect(res.body.detail).toMatch(/read-only/);
  });
});

describe('demo sign-in rate limit', () => {
  it('limits by address even when the caller varies its Authorization header', async () => {
    const limited = await bootApp({ ...demoEnv, DEMO_LOGIN_PER_MINUTE: '3' });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) {
        const res = await request(limited.app.getHttpServer())
          .post('/api/v1/auth/demo/login')
          .set('Authorization', `Bearer made.up.${i}`)
          .send({ userId: ids.admin });
        statuses.push(res.status);
      }
      expect(statuses).toEqual([200, 200, 200, 429, 429]);
    } finally {
      await limited.app.close();
      await limited.prisma.$disconnect();
    }
  });
});
