import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { buildOpenApi, createApp } from '../src/bootstrap';
import { loadApiEnv } from '../src/config/env';

// Real PostgreSQL + Redis, as the other integration tests. The document itself needs neither.
const env = loadApiEnv({ ...process.env, LOG_LEVEL: 'error' });

const VERBS = ['get', 'post', 'put', 'patch', 'delete'] as const;

describe('API contract standard (integration)', () => {
  let app: INestApplication;
  let doc: OpenAPIObject;
  beforeAll(async () => {
    app = await createApp(env, { bufferLogs: false });
    await app.init();
    doc = buildOpenApi(app);
  });
  afterAll(async () => app.close());

  const operations = () =>
    Object.entries(doc.paths).flatMap(([path, item]) =>
      VERBS.flatMap((verb) => (item[verb] ? [{ path, verb, op: item[verb]! }] : [])),
    );

  it('every operation has a unique operationId and a success response', () => {
    const ops = operations();
    expect(ops.length).toBeGreaterThan(200);
    const ids = ops.map((o) => o.op.operationId);
    expect(ids.filter((id) => !id)).toEqual([]);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    expect(
      ops
        .filter((o) => !Object.keys(o.op.responses ?? {}).some((c) => /^2/.test(c)))
        .map((o) => `${o.verb} ${o.path}`),
    ).toEqual([]);
  });

  it('every operation lists its error responses as problem+json', () => {
    const missing: string[] = [];
    for (const { path, verb, op } of operations()) {
      const secured = !!op.security?.length;
      const want = [
        ...(secured ? ['401'] : []),
        ...(path.includes('{') ? ['404'] : []),
        ...(verb !== 'get' ? ['409'] : []),
        '429',
        '500',
      ];
      for (const code of want) {
        const r = (op.responses ?? {})[code] as { content?: Record<string, unknown> } | undefined;
        if (!r?.content?.['application/problem+json']) missing.push(`${verb} ${path} ${code}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('a create answers 201, so a client can tell a new record from a repeat', () => {
    const creates = operations().filter(
      ({ verb, op }) => verb === 'post' && /^create[A-Z]/.test(op.operationId ?? ''),
    );
    expect(creates.length).toBeGreaterThan(10);
    const wrong = creates
      .filter(({ op }) => !('201' in (op.responses ?? {})))
      .map(({ path, op }) => `${op.operationId} ${path}`);
    expect(wrong).toEqual([]);
  });
});
