import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { ROLE_TEMPLATES, findRoleTemplate } from '@erp/validation';
import { api, bootApp, createUser, uid, type TestAuth } from './helpers';

/** Ready-made roles per module: added once, with the same checks as defining any role. */

let app: INestApplication;
let auth: TestAuth;
let prisma: PrismaClient;

type U = Awaited<ReturnType<typeof createUser>>;
let admin: U;
let roleKeeper: U;
let otherAdmin: U;
let companyId: string;
let otherCompanyId: string;
let tokens: { admin: string; keeper: string; other: string };

interface Template {
  code: string;
  module: string;
  name: string;
  nameAr: string;
  permissions: string[];
  roleId: string | null;
  canAdd: boolean;
}

async function makeCompany(platform: string, initialAdmin: U) {
  const res = await api(app, platform)
    .post('/companies', {
      code: `RT${uid()}`,
      legalName: 'Role Templates Test W.L.L.',
      baseCurrency: 'QAR',
      timezone: 'Asia/Qatar',
      initialAdminUserId: initialAdmin.id,
    })
    .expect(201);
  return res.body.id as string;
}

beforeAll(async () => {
  ({ app, auth, prisma } = await bootApp());
  const platform = await auth.sign((await createUser(prisma, { platformAdmin: true })).sub);
  admin = await createUser(prisma);
  roleKeeper = await createUser(prisma);
  otherAdmin = await createUser(prisma);
  companyId = await makeCompany(platform, admin);
  otherCompanyId = await makeCompany(platform, otherAdmin);
  tokens = {
    admin: await auth.sign(admin.sub),
    keeper: await auth.sign(roleKeeper.sub),
    other: await auth.sign(otherAdmin.sub),
  };
  // Someone who may define roles, but holds only car wash viewing among the module permissions.
  const keeperRole = await api(app, tokens.admin)
    .post(`/companies/${companyId}/roles`, {
      code: 'ROLE-KEEPER',
      name: 'Role keeper',
      permissions: [
        'org.company.read',
        'org.branch.read',
        'iam.role.read',
        'iam.role.manage',
        'carwash.read',
      ],
    })
    .expect(201);
  await api(app, tokens.admin)
    .post(`/companies/${companyId}/role-assignments`, { userId: roleKeeper.id, roleId: keeperRole.body.id })
    .expect(201);
});

afterAll(async () => {
  await prisma.$disconnect();
  await app.close();
});

const list = async (token: string) =>
  (await api(app, token).get(`/companies/${companyId}/role-templates`).expect(200)).body as Template[];

describe('ready-made roles', () => {
  it('lists every module’s roles, none added yet, all addable by the administrator', async () => {
    const templates = await list(tokens.admin);
    expect(templates.map((t) => t.code)).toEqual(ROLE_TEMPLATES.map((t) => t.code));
    expect(new Set(templates.map((t) => t.module))).toEqual(
      new Set(['carwash', 'workshop', 'inventory', 'purchasing', 'accounting', 'reporting']),
    );
    expect(templates.every((t) => t.roleId === null && t.canAdd)).toBe(true);
  });

  it('adds one as an ordinary, editable company role with exactly its permissions, and audits it', async () => {
    const res = await api(app, tokens.admin)
      .post(`/companies/${companyId}/role-templates/carwash-crew`)
      .expect(201);
    const template = findRoleTemplate('carwash-crew')!;
    expect(res.body).toMatchObject({
      code: 'carwash-crew',
      name: template.name,
      nameAr: template.nameAr,
      isSystem: false,
      permissions: [...template.permissions].sort(),
    });
    expect((await list(tokens.admin)).find((t) => t.code === 'carwash-crew')!.roleId).toBe(res.body.id);
    expect(
      await prisma.auditEvent.count({
        where: { companyId, action: 'iam.role.create', entityId: res.body.id },
      }),
    ).toBe(1);
    await api(app, tokens.admin)
      .patch(`/companies/${companyId}/roles/${res.body.id}`, {
        name: 'Washers',
        permissions: res.body.permissions,
        version: res.body.version,
      })
      .expect(200);
  });

  it('is added once per company; an unknown one is not found', async () => {
    await api(app, tokens.admin).post(`/companies/${companyId}/role-templates/carwash-crew`).expect(409);
    await api(app, tokens.admin).post(`/companies/${companyId}/role-templates/no-such-role`).expect(404);
  });

  it('cannot hand out permissions the caller does not hold company-wide', async () => {
    const templates = await list(tokens.keeper);
    expect(templates.find((t) => t.code === 'carwash-quality-check')!.canAdd).toBe(false);
    await api(app, tokens.keeper)
      .post(`/companies/${companyId}/role-templates/carwash-quality-check`)
      .expect(403);
    expect(await prisma.role.count({ where: { companyId, code: 'carwash-quality-check' } })).toBe(0);
  });

  it('gives its holder only those permissions', async () => {
    const crew = await createUser(prisma);
    const roleId = (await list(tokens.admin)).find((t) => t.code === 'carwash-crew')!.roleId!;
    await api(app, tokens.admin)
      .post(`/companies/${companyId}/role-assignments`, { userId: crew.id, roleId })
      .expect(201);
    const token = await auth.sign(crew.sub);
    await api(app, token).get(`/companies/${companyId}/role-templates`).expect(403);
    await api(app, token).post(`/companies/${companyId}/role-templates/accountant`).expect(403);
  });

  it('stops a read-only manager at the route before any change is attempted', async () => {
    const viewer = await createUser(prisma);
    const roleId = (
      await api(app, tokens.admin)
        .post(`/companies/${companyId}/role-templates/management-viewer`)
        .expect(201)
    ).body.id as string;
    await api(app, tokens.admin)
      .post(`/companies/${companyId}/role-assignments`, { userId: viewer.id, roleId })
      .expect(201);
    const token = await auth.sign(viewer.sub);
    const someId = '00000000-0000-4000-8000-000000000000';
    for (const res of [
      await api(app, token).post(`/companies/${companyId}/jobs/${someId}/start`, { version: 1 }),
      await api(app, token).post(`/companies/${companyId}/branches/${someId}/wash-orders`, {}),
      await api(app, token).post(`/companies/${companyId}/invoices/${someId}/payments`, {}),
      await api(app, token).put(`/companies/${companyId}/tax/settings`, {}),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.detail).toMatch(/Missing permission: one of /);
    }
    // Reading is still allowed.
    await api(app, token).get(`/companies/${companyId}/jobs`).expect(200);
  });

  it('stays inside the company: another company’s administrator sees nothing', async () => {
    await api(app, tokens.other).get(`/companies/${companyId}/role-templates`).expect(404);
    await api(app, tokens.other).post(`/companies/${companyId}/role-templates/accountant`).expect(404);
    const theirs = (
      await api(app, tokens.other).get(`/companies/${otherCompanyId}/role-templates`).expect(200)
    ).body as Template[];
    expect(theirs.find((t) => t.code === 'carwash-crew')!.roleId).toBeNull();
  });
});
