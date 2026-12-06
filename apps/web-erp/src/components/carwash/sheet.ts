import { unwrap } from '@erp/api-client';
import type { Locale } from '@erp/localization';
import 'server-only';
import type { WashSheetCompany } from '@/components/print/WashSheet';
import { attempt, type Api } from '@/lib/api';

/** The letterhead of the wash sheet, from the company settings. */
export async function washSheetCompany(
  api: Api,
  company: { id: string; legalName: string; legalNameAr?: string | null },
  locale: Locale,
): Promise<WashSheetCompany> {
  const companyId = company.id;
  const res = await attempt(async () =>
    unwrap(await api.GET('/api/v1/companies/{companyId}/profile', { params: { path: { companyId } } })),
  );
  const profile = res.ok ? res.data : null;
  return {
    name: company.legalName,
    nameAr: company.legalNameAr ?? null,
    address: profile?.address ?? null,
    addressAr: profile?.addressAr ?? null,
    phone: profile?.phone ?? null,
    logoSrc: profile?.logoVersion ? `/${locale}/c/${companyId}/settings/logo?v=${profile.logoVersion}` : null,
  };
}
