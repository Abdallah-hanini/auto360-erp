import {
  COMPANY_ADMIN_ROLE,
  COMPANY_PERMISSIONS,
  PERMISSION_GROUPS,
  ROLE_MODULES,
  ROLE_TEMPLATES,
  findRoleTemplate,
  isCompanyPermission,
  roleModule,
} from './permissions';
import { createRoleSchema } from './requests';

describe('ready-made roles', () => {
  it('use only known permissions, without repeats', () => {
    for (const t of ROLE_TEMPLATES) {
      expect(t.permissions.filter((p) => !isCompanyPermission(p))).toEqual([]);
      expect(new Set(t.permissions).size).toBe(t.permissions.length);
    }
  });

  it('have unique codes that a company role accepts, and names in both languages', () => {
    expect(new Set(ROLE_TEMPLATES.map((t) => t.code)).size).toBe(ROLE_TEMPLATES.length);
    for (const t of ROLE_TEMPLATES) {
      expect(createRoleSchema.safeParse({ ...t }).success).toBe(true);
      expect(t.name.trim()).not.toBe('');
      expect(t.nameAr.trim()).not.toBe('');
    }
  });

  it('never hand out access administration', () => {
    for (const t of ROLE_TEMPLATES) expect(t.permissions.filter((p) => p.startsWith('iam.'))).toEqual([]);
  });

  it('cover every module, and each module is a permission group', () => {
    for (const m of ROLE_MODULES) {
      expect(PERMISSION_GROUPS.some((g) => g.id === m)).toBe(true);
      expect(ROLE_TEMPLATES.some((t) => t.module === m)).toBe(true);
    }
  });

  it('give car wash crew and quality check only their own step', () => {
    expect(findRoleTemplate('carwash-crew')!.permissions).not.toContain('carwash.order.qc');
    expect(findRoleTemplate('carwash-quality-check')!.permissions).not.toContain('carwash.order.work');
    expect(findRoleTemplate('workshop-technician')!.permissions).not.toContain('workshop.job.qc');
    expect(findRoleTemplate('management-viewer')!.permissions.every((p) => p.endsWith('.read'))).toBe(true);
  });
});

describe('roleModule', () => {
  it('places the administrator, ready-made roles and custom roles', () => {
    expect(roleModule({ code: 'company-admin', permissions: COMPANY_ADMIN_ROLE.permissions })).toBe(
      'company',
    );
    expect(roleModule({ code: 'x', permissions: [...COMPANY_PERMISSIONS] })).toBe('company');
    for (const t of ROLE_TEMPLATES) expect(roleModule(t)).toBe(t.module);
    expect(
      roleModule({
        code: 'WASH-CREW',
        permissions: ['org.company.read', 'carwash.read', 'carwash.order.work'],
      }),
    ).toBe('carwash');
    expect(roleModule({ code: 'viewer', permissions: ['org.company.read', 'workshop.job.read'] })).toBe(
      'workshop',
    );
    expect(roleModule({ code: 'mix', permissions: ['carwash.order.work', 'workshop.job.work'] })).toBe(
      'several',
    );
    expect(roleModule({ code: 'auditor', permissions: ['org.company.read', 'audit.read'] })).toBe('other');
  });
});
