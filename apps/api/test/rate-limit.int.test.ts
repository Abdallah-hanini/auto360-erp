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
