'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { UNREAD_EVENT, useUnreadCount } from './unread';

export { UNREAD_EVENT };

/** Header bell with the unread count. */
export function NotificationBell({
  locale,
  inboxHref,
  countHref,
}: {
  locale: Locale;
  inboxHref: string;
  countHref: string;
}) {
  const t = createTranslator(locale);
  const count = useUnreadCount(countHref);
  const label = count
    ? `${t('notify.bell')}: ${t('notify.unreadCount').replace('{n}', String(count))}`
    : t('notify.bell');
  return (
    <Link
      href={inboxHref}
      aria-label={label}
      data-testid="notification-bell"
      className="relative inline-flex size-10 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)]"
    >
      <Bell aria-hidden size={18} />
      {count ? (
        <span
          aria-hidden
          className="absolute -end-1.5 -top-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--color-danger-brand)] px-1 text-[11px] leading-5 font-bold text-white ring-2 ring-[var(--color-surface)]"
        >
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </Link>
  );
}

/** Rendered by the inbox page: tells the bell the current count after server-side changes. */
export function UnreadSync({ count }: { count: number }) {
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(UNREAD_EVENT, { detail: count }));
  }, [count]);
  return null;
}
