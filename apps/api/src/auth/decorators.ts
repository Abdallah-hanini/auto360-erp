import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthedRequest, CompanyScope, Principal } from './principal';

export const IS_PUBLIC = 'erp:isPublic';
export const REQUIRED_PERMISSION = 'erp:permission';
export const PLATFORM_ADMIN_ONLY = 'erp:platformAdmin';
export const SELF_SERVICE = 'erp:selfService';
export const SERVICE_CHECKED = 'erp:serviceChecked';
export const WRITE_ANY_OF = 'erp:writeAnyOf';

/** No authentication: health checks, sign-in, and shared report links (their token is the key). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Route lives under /companies/:companyId and needs this permission in that company. */
export const RequirePermission = (permission: string) => SetMetadata(REQUIRED_PERMISSION, permission);
export const PlatformAdminOnly = () => SetMetadata(PLATFORM_ADMIN_ONLY, true);
/**
 * A change on a route whose @RequirePermission is a read permission (the scope used to find the
 * record): the caller must also hold at least one of these permissions somewhere in the company.
 * The service still decides the exact rule (which permission, which branch, whose record); this
 * stops a read-only caller at the door if a service ever forgets its own check.
 */
export const WriteAccess = (...permissions: string[]) => SetMetadata(WRITE_ANY_OF, permissions);

export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const p = ctx.switchToHttp().getRequest<AuthedRequest>().principal;
  if (!p) throw new Error('CurrentPrincipal used on a route without authentication');
  return p;
});

export const CurrentScope = createParamDecorator((_: unknown, ctx: ExecutionContext): CompanyScope => {
  const s = ctx.switchToHttp().getRequest<AuthedRequest>().scope;
  if (!s) throw new Error('CurrentScope used on a route without @RequirePermission');
  return s;
});

export const RequestId = createParamDecorator((_: unknown, ctx: ExecutionContext): string | undefined => {
  const id: unknown = (ctx.switchToHttp().getRequest<AuthedRequest>() as { id?: unknown }).id;
  return typeof id === 'string' || typeof id === 'number' ? String(id) : undefined;
});

/**
 * Every route must say how it is protected; one that says nothing is refused (deny by default).
 * The caller's own data only (their profile, their notifications): any signed-in user, no company.
 */
export const SelfService = () => SetMetadata(SELF_SERVICE, true);
/**
 * The service decides from the caller's grants, because the answer depends on the data (several
 * permissions, or any branch). The reason is for the reader and the access inventory test.
 */
export const ServiceChecked = (reason: string) => SetMetadata(SERVICE_CHECKED, reason);
