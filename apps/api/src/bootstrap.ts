import { INestApplication, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import helmet from 'helmet';
import type { JWTVerifyGetKey } from 'jose';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { rateLimit } from './common/rate-limit';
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
  if (env.RATE_LIMIT_PER_MINUTE > 0)
    app.use(
      rateLimit({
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
      rateLimit({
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
  return SwaggerModule.createDocument(app, config, { extraModels: [ProblemDetailsDto] });
}
