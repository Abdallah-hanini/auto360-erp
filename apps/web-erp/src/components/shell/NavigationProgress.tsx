'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

/** Gives up after this long, so a cancelled navigation does not leave the bar running. */
const GIVE_UP_MS = 20_000;

/**
 * A thin bar at the top while the next page is fetched. It only watches link clicks and the URL;
 * deliberately not a route-level `loading.tsx`, which left server-action forms stuck on "Saving…".
 */
export function NavigationProgress({ locale }: { locale: Locale }) {
  const t = createTranslator(locale);
  const here = `${usePathname()}?${useSearchParams().toString()}`;
  /** The URL the click happened on; the bar shows while we are still there. */
  const [leaving, setLeaving] = useState<string | null>(null);
  const busy = leaving === here;

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!(a instanceof HTMLAnchorElement) || a.target || a.hasAttribute('download')) return;
      const to = new URL(a.href);
      const now = new URL(window.location.href);
      // Same page (including jumps to a section) or another site: nothing to wait for.
      if (to.origin !== now.origin || (to.pathname === now.pathname && to.search === now.search)) return;
      setLeaving(`${now.pathname}?${new URLSearchParams(now.search).toString()}`);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  useEffect(() => {
    if (!busy) {
      setLeaving(null);
      return;
    }
    const timer = window.setTimeout(() => setLeaving(null), GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [busy]);

  if (!busy) return null;
  return (
    <div
      role="progressbar"
      aria-label={t('common.loading')}
      data-navigating
      className="erp-progress print:hidden"
    />
  );
}
