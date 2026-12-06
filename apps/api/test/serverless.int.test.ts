import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { OutboxDispatcher } from '../src/platform/outbox-dispatcher';
import { api, bootApp, createUser, uid, type TestAuth } from './helpers';

// Serverless runtime (Vercel): no Redis and no background timers. Exports are built inside the
// request, notifications are delivered before the response, alerts are checked on demand at most
// every 15 minutes, and the daily cron needs its secret.

const CRON_SECRET = 'test-cron-secret-0123456789';
let app: INestApplication;
let auth: TestAuth;
let prisma: PrismaClient;
let token: string;
let companyId: string;

beforeAll(async () => {
  ({ app, auth, prisma } = await bootApp({
    API_RUNTIME: 'serverless',
    REDIS_CACHE_URL: '',
    REDIS_QUEUE_URL: '',
    CRON_SECRET,
  }));
  // The suites share one database and delivery is oldest first, a limited batch per request:
  // clear what earlier suites left waiting, so this one sees its own events delivered.
  await app.get(OutboxDispatcher).drain(100_000);
  const admin = await createUser(prisma, { platformAdmin: true });
  token = await auth.sign(admin.sub);
  companyId = (
    await api(app, token)
      .post('/companies', {
        code: `S${uid()}`,
        legalName: 'Serverless fixture',
        baseCurrency: 'QAR',
        timezone: 'Asia/Qatar',
        initialAdminUserId: admin.id,
      })
      .expect(201)
  ).body.id;
});
afterAll(async () => {
  await prisma.$disconnect();
  await app.close();
});

it('health checks only the database (no Redis in this runtime)', async () => {
  const r = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
  expect(r.body.checks.map((c: { name: string }) => c.name)).toEqual(['database']);
  expect(r.body.status).toBe('up');
});

it('an export is built in the request and its notification is delivered before the response', async () => {
  const job = (
    await api(app, token)
      .post(`/companies/${companyId}/exports`, {
        kind: 'trial_balance',
        format: 'csv',
        params: { from: '2026-01-01', to: '2026-12-31' },
      })
      .expect(202)
  ).body;
  expect(job.status).toBe('succeeded');
  const notes = (await api(app, token).get(`/companies/${companyId}/notifications`).expect(200)).body.items;
  expect(notes.map((n: { kind: string }) => n.kind)).toContain('export_ready');
  expect(await prisma.outboxEvent.count({ where: { companyId, publishedAt: null } })).toBe(0);
});

it('alerts are checked on demand, at most once per 15 minutes', async () => {
  await api(app, token).get(`/companies/${companyId}/alerts`).expect(200);
  const first = await prisma.alertCheck.findUniqueOrThrow({ where: { companyId } });
  await api(app, token).get(`/companies/${companyId}/alerts/history`).expect(200);
  const second = await prisma.alertCheck.findUniqueOrThrow({ where: { companyId } });
  expect(second.checkedAt.getTime()).toBe(first.checkedAt.getTime());
  // Outsiders do not trigger a check.
  const outsider = await auth.sign((await createUser(prisma)).sub);
  await api(app, outsider).get(`/companies/${companyId}/alerts/history`).expect(404);
});

it('the daily cron does not exist without its secret and runs with it', async () => {
  await request(app.getHttpServer()).get('/api/v1/cron/daily').expect(404);
  await request(app.getHttpServer())
    .get('/api/v1/cron/daily')
    .set('Authorization', 'Bearer wrong-secret-0123456789')
    .expect(404);
  const r = await request(app.getHttpServer())
    .get('/api/v1/cron/daily')
    .set('Authorization', `Bearer ${CRON_SECRET}`)
    .expect(200);
  expect(r.body.alerts.failed).toBe(0);
  expect(r.body.alerts.companies).toBeGreaterThanOrEqual(1);
});

it('the Vercel entry point boots the app once and answers requests', async () => {
  const saved = { ...process.env };
  Object.assign(process.env, { REDIS_CACHE_URL: '', REDIS_QUEUE_URL: '', LOG_LEVEL: 'error' });
  try {
    const { default: handler, shutdown } = await import('../src/serverless');
    const live = await request(handler).get('/api/v1/health/live').expect(200);
    expect(live.body.status).toBe('up');
    const ready = await request(handler).get('/api/v1/health/ready').expect(200);
    expect(ready.body.checks.map((c: { name: string }) => c.name)).toEqual(['database']);
    await request(handler).get('/api/v1/me').expect(401); // protected as usual
    await shutdown();
  } finally {
    process.env = saved;
  }
});
