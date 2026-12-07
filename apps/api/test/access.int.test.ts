import type { INestApplication } from '@nestjs/common';
import { ModulesContainer, Reflector } from '@nestjs/core';
import {
  IS_PUBLIC,
  PLATFORM_ADMIN_ONLY,
  REQUIRED_PERMISSION,
  SELF_SERVICE,
  SERVICE_CHECKED,
} from '../src/auth/decorators';
import { createApp } from '../src/bootstrap';
import { loadApiEnv } from '../src/config/env';

// Real PostgreSQL + Redis, as the other integration tests.
const env = loadApiEnv({ ...process.env, LOG_LEVEL: 'error' });

/** Nest records a route's HTTP verb under this key on the handler. */
const METHOD = 'method';

describe('access inventory: every route says how it is protected (integration)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp(env, { bufferLogs: false });
    await app.init();
  });
  afterAll(async () => app.close());

  it('no route is left without an access rule', () => {
    const reflector = app.get(Reflector);
    const kinds = [REQUIRED_PERMISSION, IS_PUBLIC, PLATFORM_ADMIN_ONLY, SELF_SERVICE, SERVICE_CHECKED];
    const open: string[] = [];
    let routes = 0;
    const controllers = [...app.get(ModulesContainer).values()].flatMap((m) => [...m.controllers.values()]);
    for (const w of controllers) {
      const proto = w.metatype?.prototype as Record<string, unknown> | undefined;
      if (!proto || !w.metatype) continue;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (typeof handler !== 'function' || Reflect.getMetadata(METHOD, handler) === undefined) continue;
        routes++;
        const declared = kinds.some((k) => !!reflector.getAllAndOverride(k, [handler, w.metatype!]));
        if (!declared) open.push(`${w.metatype.name}.${name}`);
      }
    }
    expect(routes).toBeGreaterThan(200);
    expect(open).toEqual([]);
  });
});
