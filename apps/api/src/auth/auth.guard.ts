import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { decodeJwt, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { API_ENV, type ApiEnv } from '../config/env';
import { forbidden } from '../common/errors';
import { DEMO_ISSUER, demoAllows, demoMayChange, isDemoAccount, verifyDemoToken } from '../demo/demo-token';
import { PrismaService } from '../infra/prisma.service';
import { IS_PUBLIC, PLATFORM_ADMIN_ONLY } from './decorators';
import { JWT_KEY_RESOLVER } from './jwks';
import type { AuthedRequest } from './principal';
import { deriveKeys } from '../identity/crypto';
import { ACCESS_AUDIENCE, BUILTIN_ISSUER } from '../identity/tokens';

const BEARER = /^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/;
const ALGORITHMS = ['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'ES256', 'ES384', 'EdDSA'];

/**
 * Global guard: every route requires a valid OIDC access token unless marked @Public().
 * The token proves identity only; permissions come from the database (never from token claims).
 * AUTH_MODE=builtin: the API's own HS256 access tokens (issuer urn:auto360:builtin) instead.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly builtinKey: Uint8Array | null;

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(JWT_KEY_RESOLVER) private readonly keys: JWTVerifyGetKey | null,
  ) {
    this.builtinKey =
      env.AUTH_MODE === 'builtin' && env.AUTH_SECRET ? deriveKeys(env.AUTH_SECRET).signing : null;
  }

  private verify(token: string) {
    if (this.builtinKey)
      return jwtVerify(token, this.builtinKey, {
        issuer: BUILTIN_ISSUER,
        audience: ACCESS_AUDIENCE,
        algorithms: ['HS256'],
        clockTolerance: 30,
        requiredClaims: ['sub', 'exp', 'iss'],
      });
    return jwtVerify(token, this.keys!, {
      issuer: this.env.OIDC_ISSUER,
      audience: this.env.OIDC_AUDIENCE,
      algorithms: ALGORITHMS,
      clockTolerance: 30,
      requiredClaims: ['sub', 'exp', 'iss'],
    });
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const bearer = BEARER.exec(req.headers.authorization ?? '')?.[1];
    if (bearer && this.env.ENABLE_DEMO_MODE && claimedIssuer(bearer) === DEMO_ISSUER)
      return this.activateDemo(ctx, req, bearer);
    if (!this.builtinKey && (!this.keys || !this.env.OIDC_ISSUER || !this.env.OIDC_AUDIENCE)) {
      throw new UnauthorizedException('Authentication is not configured on this server');
    }
    const match = BEARER.exec(req.headers.authorization ?? '');
    if (!match?.[1]) throw new UnauthorizedException('Missing bearer token');

    let sub: string;
    let iss: string;
    try {
      const { payload } = await this.verify(match[1]);
      sub = payload.sub as string;
      iss = payload.iss as string;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const user = await this.prisma.user.findUnique({
      where: { oidcIssuer_oidcSubject: { oidcIssuer: iss, oidcSubject: sub } },
    });
    if (!user || user.status !== 'active') throw forbidden('User is not provisioned or is inactive');
    req.principal = { userId: user.id, email: user.email, isPlatformAdmin: user.isPlatformAdmin };

    this.requirePlatformAdmin(ctx, user.isPlatformAdmin);
    return true;
  }

  /**
   * A demo session (ENABLE_DEMO_MODE=true only): the same principal and permission checks as any
   * sign-in, but the account must still be active and listed, and nothing may be changed.
   */
  private async activateDemo(ctx: ExecutionContext, req: AuthedRequest, token: string): Promise<boolean> {
    const userId = await verifyDemoToken(this.env, token);
    if (!userId) throw new UnauthorizedException('Invalid or expired token');
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !isDemoAccount(this.env, user))
      throw new UnauthorizedException('The demo session has ended');
    const allowChanges = demoMayChange(this.env, user);
    if (
      !demoAllows(req.method, req.originalUrl ?? req.url, {
        allowChanges,
        platformAdmin: user.isPlatformAdmin,
      })
    )
      throw forbidden(
        allowChanges
          ? 'Demo sessions cannot change users, roles, passwords or companies'
          : 'Demo sessions are read-only: sign in with your own account to make changes',
      );
    if (allowChanges && !['GET', 'HEAD', 'OPTIONS'].includes(req.method))
      await this.demoCompanyOnly(req.originalUrl ?? req.url);
    req.principal = {
      userId: user.id,
      email: user.email,
      isPlatformAdmin: user.isPlatformAdmin,
      demo: true,
      demoChanges: allowChanges,
    };
    this.requirePlatformAdmin(ctx, user.isPlatformAdmin);
    return true;
  }

  /**
   * Demo changes reach only the sample companies named in DEMO_COMPANY_CODES (audit AUD-001): if
   * real data ever shares this database, demo visitors still cannot touch it.
   */
  private async demoCompanyOnly(path: string): Promise<void> {
    const id = /^\/api\/v1\/companies\/([0-9a-f-]{36})(?:\/|$|\?)/i.exec(path)?.[1];
    const company = id
      ? await this.prisma.company.findUnique({ where: { id }, select: { code: true } })
      : null;
    if (!company || !this.env.DEMO_COMPANY_CODES.includes(company.code))
      throw forbidden('Demo sessions can change only the sample company');
  }

  private requirePlatformAdmin(ctx: ExecutionContext, isPlatformAdmin: boolean): void {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PLATFORM_ADMIN_ONLY, targets) && !isPlatformAdmin) {
      throw forbidden('Platform administrator role required');
    }
  }
}

function claimedIssuer(token: string): string | undefined {
  try {
    return decodeJwt(token).iss; // only chooses the verifier; the signature is checked there
  } catch {
    return undefined;
  }
}
