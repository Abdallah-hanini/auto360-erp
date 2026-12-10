import { INestApplication, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import helmet from 'helmet';
import type { JWTVerifyGetKey } from 'jose';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { rateLimit, sharedRateLimit } from './common/rate-limit';
import { databaseCounter } from './common/rate-limit-store';
import { PrismaService } from './infra/prisma.service';
import type { ApiEnv } from './config/env';
import type { IdentityProvisioner } from './iam/identity-provisioner';
import { ProblemDetailsDto } from './health/health.dto';
import { APP_VERSION } from './version';

export async function createApp(
  env: ApiEnv,
  opts: { bufferLogs?: boolean; keyResolver?: JWTVerifyGetKey; provisioner?: IdentityProvisioner } = {},
): Promise<INestApplication> {
  const app = await NestFactory.create(
    AppModule.register(env, { keyResolver: opts.keyResolver, provisioner: opts.provisioner }),
    {
      bufferLogs: opts.bufferLogs ?? true,
    },
  );
  app.useLogger(app.get(Logger));
  app.use(helmet());
  // Requests arrive through the shop's reverse proxy (Caddy) on the private Docker network.
  app.getHttpAdapter().getInstance().set('trust proxy', 'loopback, uniquelocal');
  // Serverless instances do not share memory: count in the database there (audit AUD-004).
  const shared =
    (env.RATE_LIMIT_STORE ?? (env.API_RUNTIME === 'serverless' ? 'database' : 'memory')) === 'database';
  const counter = shared ? databaseCounter(app.get(PrismaService)) : undefined;
  const limiter = (o: Parameters<typeof rateLimit>[0]) =>
    counter
      ? sharedRateLimit({
          ...o,
          count: counter,
          onError: (err) =>
            app
              .get(Logger)
              .error(`rate limit store failed, request allowed: ${(err as Error).message}`, 'RateLimit'),
        })
      : rateLimit(o);
  if (env.RATE_LIMIT_PER_MINUTE > 0)
    app.use(
      limiter({
        perToken: env.RATE_LIMIT_PER_MINUTE,
        perAddress: env.RATE_LIMIT_ANON_PER_MINUTE || Number.MAX_SAFE_INTEGER,
        exempt: (path) => path.startsWith('/api/v1/health/'),
        onLimited: (i) =>
          app
            .get(Logger)
            .warn(`rate limit: caller ${i.key}… over ${i.limit}/min (at ${i.path})`, 'RateLimit'),
      }),
    );
  if (env.ENABLE_DEMO_MODE)
    // By address only: a made-up Authorization header must not buy a fresh allowance.
    app.use(
      '/api/v1/auth/demo/login',
      limiter({
        perToken: env.DEMO_LOGIN_PER_MINUTE,
        perAddress: env.DEMO_LOGIN_PER_MINUTE,
        byAddressOnly: true,
        exempt: () => false,
      }),
    );
  app.enableCors({
    origin: env.API_CORS_ORIGINS,
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'Accept-Language', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Idempotent-Replayed'],
  });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();
  return app;
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Automotive ERP API')
    .setDescription('REST /api/v1. Errors use RFC 9457 application/problem+json.')
    .setVersion(APP_VERSION.replace(/-dev$/, ''))
    .addBearerAuth()
    .build();
  const doc = SwaggerModule.createDocument(app, config, { extraModels: [ProblemDetailsDto] });
  documentErrors(doc);
  return doc;
}

const ERROR_TEXT: Record<string, string> = {
  '400': 'The request is malformed or fails validation',
  '401': 'No valid access token',
  '403': 'The caller lacks the permission for this company or branch',
  '404': 'Not found, or not visible to the caller',
  '409': 'The record changed since it was read (stale version) or the state does not allow it',
  '422': 'The request is understood but breaks a business rule',
  '429': 'Too many requests; retry after a pause',
  '500': 'Unexpected server error; quote the request id',
};

/**
 * Every operation lists the error responses a client must be ready for, all as RFC 9457
 * problem+json: authentication and authorization where they apply, a missing record where the path
 * names one, validation where the request carries input, conflicts on writes, rate limiting and
 * unexpected errors everywhere. What a route already documents is kept.
 */
export function documentErrors(doc: OpenAPIObject): void {
  const verbs = ['get', 'post', 'put', 'patch', 'delete'] as const;
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const verb of verbs) {
      const op = item[verb];
      if (!op) continue;
      const secured = !!op.security?.length;
      const hasInput = !!op.requestBody || (op.parameters ?? []).length > 0;
      const codes = [
        ...(secured ? ['401'] : []),
        ...(secured && path.includes('{companyId}') ? ['403'] : []),
        ...(path.includes('{') ? ['404'] : []),
        ...(hasInput ? ['400'] : []),
        ...(verb !== 'get' ? ['409', '422'] : []),
        '429',
        '500',
      ];
      op.responses ??= {};
      for (const code of codes)
        op.responses[code] ??= {
          description: ERROR_TEXT[code]!,
          content: {
            'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemDetailsDto' } },
          },
        };
    }
  }
}
