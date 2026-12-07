import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Public, SelfService, ServiceChecked } from '../auth/decorators';
import type { AuthzService } from './authz.service';
import { PermissionGuard } from './permission.guard';

class Routes {
  undeclared() {}
  @SelfService() own() {}
  @ServiceChecked('the service decides') checked() {}
  @Public() open() {}
}

const context = (name: keyof Routes): ExecutionContext =>
  ({
    getHandler: () => Routes.prototype[name],
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => ({ params: {}, principal: { userId: 'u' } }) }),
  }) as unknown as ExecutionContext;

describe('PermissionGuard: deny by default', () => {
  const guard = new PermissionGuard(new Reflector(), {} as AuthzService);

  it('refuses a route that says nothing about how it is protected', async () => {
    await expect(guard.canActivate(context('undeclared'))).rejects.toMatchObject({ status: 403 });
  });

  it.each(['own', 'checked', 'open'] as const)(
    'lets a route through that declares itself (%s)',
    async (n) => {
      await expect(guard.canActivate(context(n))).resolves.toBe(true);
    },
  );
});
