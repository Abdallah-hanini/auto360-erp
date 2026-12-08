import 'server-only';
import type { Branch, Role } from '@erp/api-client';
import { createTranslator, type Locale } from '@erp/localization';
import { ROLE_MODULES, roleModule } from '@erp/validation';
import { localName } from './context';

export function roleLabel(r: Pick<Role, 'name' | 'nameAr' | 'code'>, locale: Locale): string {
  return locale === 'ar' && r.nameAr ? r.nameAr : r.name;
}

export function branchLabel(branches: Branch[], id: string | null, locale: Locale, allLabel: string): string {
  if (id === null) return allLabel;
  const b = branches.find((x) => x.id === id);
  return b ? `${b.code} — ${localName(b, locale)}` : id.slice(0, 8);
}

/** Section order on the roles screen and in role pickers. */
export const ROLE_SECTIONS = ['company', ...ROLE_MODULES, 'several', 'other'] as const;
export type RoleSection = (typeof ROLE_SECTIONS)[number];

/** Roles for a picker, ordered by module, each with its module name (for groups and search). */
export function roleChoices(
  roles: Pick<Role, 'id' | 'name' | 'nameAr' | 'code' | 'permissions'>[],
  locale: Locale,
): { id: string; label: string; group: string }[] {
  const t = createTranslator(locale);
  return roles
    .map((r) => ({ r, section: roleModule(r) as RoleSection }))
    .sort(
      (a, b) =>
        ROLE_SECTIONS.indexOf(a.section) - ROLE_SECTIONS.indexOf(b.section) ||
        roleLabel(a.r, locale).localeCompare(roleLabel(b.r, locale), locale),
    )
    .map(({ r, section }) => ({
      id: r.id,
      label: roleLabel(r, locale),
      group: t(`roles.module.${section}` as Parameters<typeof t>[0]),
    }));
}
