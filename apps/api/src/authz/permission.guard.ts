import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { forbidden, notFound } from '../common/errors';
import {
  IS_PUBLIC,
  PLATFORM_ADMIN_ONLY,
  REQUIRED_PERMISSION,
  SELF_SERVICE,
  SERVICE_CHECKED,
  WRITE_ANY_OF,
} from '../auth/decorators';
import type { AuthedRequest } from '../auth/principal';
import { AuthzService } from './authz.service';
import { resolveScope } from './scope';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves the caller's scope in :companyId for the route's permission. A company the caller has
 * no role in answers 404, not 403, so company ids cannot be probed.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authz: AuthzService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const permission = this.reflector.getAllAndOverride<string | undefined>(REQUIRED_PERMISSION, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!permission) {
      // Deny by default: a route must declare how it is protected, or nobody gets in.
      const declared = [IS_PUBLIC, PLATFORM_ADMIN_ONLY, SELF_SERVICE, SERVICE_CHECKED].some(
        (key) => !!this.reflector.getAllAndOverride(key, [ctx.getHandler(), ctx.getClass()]),
      );
      if (!declared) throw forbidden('This route has no access rule');
      return true;
    }
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const raw: unknown = req.params.companyId;
    const companyId = typeof raw === 'string' ? raw : undefined;
    if (!req.principal) return false;
    if (!companyId || !UUID.test(companyId)) throw notFound('Company');
    const grants = await this.authz.grants(req.principal.userId, companyId);
    if (grants.length === 0) throw notFound('Company');
    const scope = resolveScope(companyId, permission, grants);
    if (!scope) throw forbidden(`Missing permission ${permission}`);
    const anyOf = this.reflector.getAllAndOverride<string[] | undefined>(WRITE_ANY_OF, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (anyOf && !grants.some((g) => g.permissions.some((p) => anyOf.includes(p))))
      throw forbidden(`Missing permission: one of ${anyOf.join(', ')}`);
    req.scope = scope;
    return true;
  }
}
