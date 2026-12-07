import { redirect } from 'next/navigation';

/** The dashboard was folded into the reports; old links and bookmarks land there. */
export default async function WashDashboardPage({
  params,
}: {
  params: Promise<{ locale: string; companyId: string }>;
}) {
  const { locale, companyId } = await params;
  redirect(`/${locale}/c/${companyId}/car-wash/reports`);
}
