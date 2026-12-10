import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { api, bootApp, createUser, type TestAuth } from './helpers';

// Release hardening: the API limits requests per signed-in person (and per address without a
// token); health checks stay unlimited for the proxy and monitoring.

let app: INestApplication;
let auth: TestAuth;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, auth, prisma } = await bootApp({ RATE_LIMIT_PER_MINUTE: '3', RATE_LIMIT_ANON_PER_MINUTE: '2' }));
});
afterAll(async () => {
  await prisma.$disconnect();
  await app.close();
});

it('a person over the limit gets 429 with Retry-After; others and health checks are not affected', async () => {
  const one = await auth.sign((await createUser(prisma)).sub);
  const two = await auth.sign((await createUser(prisma)).sub);
  for (let i = 0; i < 3; i++) await api(app, one).get('/me').expect(200);
  const over = await api(app, one).get('/me').expect(429);
  expect(over.headers['retry-after']).toMatch(/^\d+$/);
  expect(over.headers['content-type']).toContain('application/problem+json');
  expect(over.body).toMatchObject({ status: 429 });
  await api(app, two).get('/me').expect(200);
  for (let i = 0; i < 5; i++) await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
});

it('calls without a token are limited per address', async () => {
  await api(app).get('/me').expect(401);
  await api(app).get('/me').expect(401);
  await api(app).get('/me').expect(429);
});

it('serverless instances share one count in the database', async () => {
  const env = {
    RATE_LIMIT_PER_MINUTE: '3',
    RATE_LIMIT_ANON_PER_MINUTE: '1000',
    RATE_LIMIT_STORE: 'database',
  };
  const a = await bootApp(env);
  const b = await bootApp(env);
  try {
    const token = await a.auth.sign((await createUser(prisma)).sub);
    // The test keys are signed per app; the same bearer string is what is counted.
    await api(a.app, token).get('/health/live').expect(200);
    const statuses: number[] = [];
    for (const target of [a.app, b.app, a.app, b.app]) {
      statuses.push(
        (await request(target.getHttpServer()).get('/api/v1/me').set('Authorization', `Bearer ${token}`))
          .status,
      );
    }
    // Two instances, one allowance of 3: the fourth call is refused wherever it lands.
    expect(statuses.slice(0, 3).every((s) => s !== 429)).toBe(true);
    expect(statuses[3]).toBe(429);
  } finally {
    await a.app.close();
    await b.app.close();
    await a.prisma.$disconnect();
    await b.prisma.$disconnect();
  }
});
