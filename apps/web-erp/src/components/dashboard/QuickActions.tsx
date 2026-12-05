import { createTranslator, type Locale, type MessageKey } from '@erp/localization';
import { BookText, CalendarPlus, Package, UserPlus, Wrench, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { buttonSecondary } from '@/components/ui';

export const ACTIONS: { path: string; label: MessageKey; permission: string; icon: LucideIcon }[] = [
  { path: 'jobs/new', label: 'dash.quickJob', permission: 'workshop.job.manage', icon: Wrench },
  {
    // A booking starts from a free slot on the board; the form needs the branch and time.
    path: 'appointments',
    label: 'dash.quickAppointment',
    permission: 'workshop.job.manage',
    icon: CalendarPlus,
  },
  { path: 'customers#new-customer', label: 'cust.new', permission: 'crm.customer.manage', icon: UserPlus },
  { path: 'journals/new', label: 'dash.quickJournal', permission: 'accounting.journal.post', icon: BookText },
  { path: 'parts', label: 'nav.parts', permission: 'inventory.read', icon: Package },
];

/** Shortcuts to the common tasks the person's role allows. The server enforces access anyway. */
export function QuickActions({
  locale,
  base,
  can,
}: {
  locale: Locale;
  base: string;
  can: (p: string) => boolean;
}) {
  const t = createTranslator(locale);
  const allowed = ACTIONS.filter((a) => can(a.permission));
  if (!allowed.length) return null;
  return (
    <nav
      aria-label={t('dash.quickActions')} // On phones the bottom bar's "New" and "Modules" offer the same.
      className="mb-5 max-md:hidden print:hidden"
    >
      <ul className="flex flex-wrap gap-2">
        {allowed.map(({ path, label, icon: Icon }) => (
          <li key={path}>
            <Link href={`${base}/${path}`} className={`${buttonSecondary} gap-2`}>
              <Icon aria-hidden size={16} />
              {t(label)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
