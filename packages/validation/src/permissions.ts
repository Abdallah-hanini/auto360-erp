/**
 * Permission catalog. The server is the only enforcer; clients may read this list to hide actions
 * a user cannot perform, never to grant them.
 */
export const COMPANY_PERMISSIONS = [
  'org.company.read',
  'org.company.manage',
  'org.branch.read',
  'org.branch.manage',
  'iam.role.read',
  'iam.role.manage',
  'iam.assignment.read',
  'iam.assignment.manage',
  'iam.user.manage',
  'audit.read',
  'accounting.account.read',
  'accounting.account.manage',
  'accounting.period.read',
  'accounting.period.manage',
  'accounting.journal.read',
  'accounting.journal.post',
  'accounting.journal.reverse',
  'accounting.tax.manage',
  'reports.financial.read',
  'reports.targets.manage',
  'reports.alerts.manage',
  'crm.customer.read',
  'crm.customer.manage',
  'workshop.job.read',
  'workshop.job.manage',
  'workshop.job.work',
  'workshop.job.qc',
  'workshop.pricing.manage',
  'billing.invoice.manage',
  'inventory.read',
  'inventory.manage',
  'inventory.adjust',
  'purchasing.read',
  'purchasing.manage',
  'purchasing.pay',
  'carwash.read',
  'carwash.order.manage',
  'carwash.order.work',
  'carwash.order.qc',
  'carwash.setup.manage',
] as const;

export type CompanyPermission = (typeof COMPANY_PERMISSIONS)[number];

/** Groups for the permission matrix and role editor (display order). */
export const PERMISSION_GROUPS: { id: string; permissions: CompanyPermission[] }[] = [
  {
    id: 'organization',
    permissions: ['org.company.read', 'org.company.manage', 'org.branch.read', 'org.branch.manage'],
  },
  {
    id: 'accounting',
    permissions: [
      'accounting.account.read',
      'accounting.account.manage',
      'accounting.period.read',
      'accounting.period.manage',
      'accounting.journal.read',
      'accounting.journal.post',
      'accounting.journal.reverse',
      'accounting.tax.manage',
    ],
  },
  {
    id: 'reporting',
    permissions: ['reports.financial.read', 'reports.targets.manage', 'reports.alerts.manage'],
  },
  { id: 'customers', permissions: ['crm.customer.read', 'crm.customer.manage'] },
  { id: 'billing', permissions: ['billing.invoice.manage'] },
  { id: 'inventory', permissions: ['inventory.read', 'inventory.manage', 'inventory.adjust'] },
  { id: 'purchasing', permissions: ['purchasing.read', 'purchasing.manage', 'purchasing.pay'] },
  {
    id: 'workshop',
    permissions: [
      'workshop.job.read',
      'workshop.job.manage',
      'workshop.job.work',
      'workshop.job.qc',
      'workshop.pricing.manage',
    ],
  },
  {
    id: 'carwash',
    permissions: [
      'carwash.read',
      'carwash.order.manage',
      'carwash.order.work',
      'carwash.order.qc',
      'carwash.setup.manage',
    ],
  },
  {
    id: 'access',
    permissions: [
      'iam.role.read',
      'iam.role.manage',
      'iam.assignment.read',
      'iam.assignment.manage',
      'iam.user.manage',
    ],
  },
  { id: 'audit', permissions: ['audit.read'] },
];

export function isCompanyPermission(value: string): value is CompanyPermission {
  return (COMPANY_PERMISSIONS as readonly string[]).includes(value);
}

/** Role created with every new company and given to its initial administrator. */
export const COMPANY_ADMIN_ROLE = {
  code: 'company-admin',
  name: 'Company administrator',
  nameAr: 'مسؤول الشركة',
  permissions: [...COMPANY_PERMISSIONS],
} as const;

/** Modules that ready-made roles belong to (ids match PERMISSION_GROUPS). */
export const ROLE_MODULES = [
  'carwash',
  'workshop',
  'inventory',
  'purchasing',
  'accounting',
  'reporting',
] as const;
export type RoleModule = (typeof ROLE_MODULES)[number];

export interface RoleTemplate {
  /** Also the code of the role it creates, so it can be added to a company once. */
  code: string;
  module: RoleModule;
  name: string;
  nameAr: string;
  permissions: CompanyPermission[];
}

/** Every job role can see its company and branches. */
const SEE_COMPANY: CompanyPermission[] = ['org.company.read', 'org.branch.read'];

/**
 * Ready-made roles, one set per module. Adding one creates an ordinary company role with these
 * permissions (it can be edited afterwards); the server applies the same checks as for any role,
 * so nobody can add a template with permissions they could not grant themselves.
 * Access administration (iam.*) is deliberately not in any template: it stays with the company
 * administrator.
 */
export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    code: 'carwash-manager',
    module: 'carwash',
    name: 'Car wash manager',
    nameAr: 'مدير مغسلة السيارات',
    permissions: [
      ...SEE_COMPANY,
      'carwash.read',
      'carwash.order.manage',
      'carwash.order.qc',
      'carwash.setup.manage',
      'crm.customer.read',
      'crm.customer.manage',
      'billing.invoice.manage',
      'inventory.read',
    ],
  },
  {
    code: 'carwash-front-desk',
    module: 'carwash',
    name: 'Car wash front desk',
    nameAr: 'استقبال مغسلة السيارات',
    permissions: [
      ...SEE_COMPANY,
      'carwash.read',
      'carwash.order.manage',
      'crm.customer.read',
      'crm.customer.manage',
      'billing.invoice.manage',
    ],
  },
  {
    code: 'carwash-crew',
    module: 'carwash',
    name: 'Car wash crew',
    nameAr: 'عامل غسيل',
    permissions: [...SEE_COMPANY, 'carwash.read', 'carwash.order.work'],
  },
  {
    code: 'carwash-quality-check',
    module: 'carwash',
    name: 'Car wash quality check',
    nameAr: 'فحص جودة الغسيل',
    permissions: [...SEE_COMPANY, 'carwash.read', 'carwash.order.qc'],
  },
  {
    code: 'workshop-manager',
    module: 'workshop',
    name: 'Workshop manager',
    nameAr: 'مدير الورشة',
    permissions: [
      ...SEE_COMPANY,
      'workshop.job.read',
      'workshop.job.manage',
      'workshop.job.qc',
      'workshop.pricing.manage',
      'crm.customer.read',
      'crm.customer.manage',
      'billing.invoice.manage',
      'inventory.read',
    ],
  },
  {
    code: 'service-advisor',
    module: 'workshop',
    name: 'Service advisor',
    nameAr: 'مستشار الخدمة',
    permissions: [
      ...SEE_COMPANY,
      'workshop.job.read',
      'workshop.job.manage',
      'crm.customer.read',
      'crm.customer.manage',
      'billing.invoice.manage',
      'inventory.read',
    ],
  },
  {
    code: 'workshop-technician',
    module: 'workshop',
    name: 'Workshop technician',
    nameAr: 'فني الورشة',
    permissions: [...SEE_COMPANY, 'workshop.job.read', 'workshop.job.work'],
  },
  {
    code: 'workshop-quality-inspector',
    module: 'workshop',
    name: 'Workshop quality inspector',
    nameAr: 'مفتش جودة الورشة',
    permissions: [...SEE_COMPANY, 'workshop.job.read', 'workshop.job.qc'],
  },
  {
    code: 'stock-manager',
    module: 'inventory',
    name: 'Stock manager',
    nameAr: 'مدير المخزون',
    permissions: [
      ...SEE_COMPANY,
      'inventory.read',
      'inventory.manage',
      'inventory.adjust',
      'purchasing.read',
    ],
  },
  {
    code: 'storekeeper',
    module: 'inventory',
    name: 'Storekeeper',
    nameAr: 'أمين المخزن',
    permissions: [...SEE_COMPANY, 'inventory.read', 'inventory.manage'],
  },
  {
    code: 'purchasing-officer',
    module: 'purchasing',
    name: 'Purchasing officer',
    nameAr: 'مسؤول المشتريات',
    permissions: [...SEE_COMPANY, 'purchasing.read', 'purchasing.manage', 'inventory.read'],
  },
  {
    code: 'accountant',
    module: 'accounting',
    name: 'Accountant',
    nameAr: 'محاسب',
    permissions: [
      ...SEE_COMPANY,
      'accounting.account.read',
      'accounting.account.manage',
      'accounting.period.read',
      'accounting.period.manage',
      'accounting.journal.read',
      'accounting.journal.post',
      'accounting.journal.reverse',
      'accounting.tax.manage',
      'reports.financial.read',
      'crm.customer.read',
      'purchasing.read',
      'purchasing.pay',
    ],
  },
  {
    code: 'management-viewer',
    module: 'reporting',
    name: 'Manager (view only)',
    nameAr: 'مدير (عرض فقط)',
    permissions: [
      ...SEE_COMPANY,
      'reports.financial.read',
      'accounting.account.read',
      'accounting.period.read',
      'accounting.journal.read',
      'crm.customer.read',
      'workshop.job.read',
      'inventory.read',
      'purchasing.read',
      'carwash.read',
      'audit.read',
    ],
  },
];

export function findRoleTemplate(code: string): RoleTemplate | undefined {
  return ROLE_TEMPLATES.find((t) => t.code === code);
}

/**
 * Where a role belongs on the roles screen: "company" for one that holds every permission, the
 * template's module for a ready-made role, else the one module it changes things in (or, for a
 * read-only role, the one module it reads). "several" when it spans modules, "other" otherwise.
 */
export function roleModule(role: {
  code: string;
  permissions: readonly string[];
}): RoleModule | 'company' | 'several' | 'other' {
  const held = new Set(role.permissions);
  if (COMPANY_PERMISSIONS.every((p) => held.has(p))) return 'company';
  const template = findRoleTemplate(role.code);
  if (template) return template.module;
  const modulesWith = (keep: (p: string) => boolean) =>
    ROLE_MODULES.filter((m) =>
      PERMISSION_GROUPS.find((g) => g.id === m)!.permissions.some((p) => held.has(p) && keep(p)),
    );
  const isRead = (p: string) => p.endsWith('.read');
  const changing = modulesWith((p) => !isRead(p));
  const found = changing.length ? changing : modulesWith(isRead);
  if (found.length === 1) return found[0]!;
  return found.length > 1 ? 'several' : 'other';
}
