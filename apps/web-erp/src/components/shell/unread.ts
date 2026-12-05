'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';

/** Window event the inbox page sends after changes, so badges update at once. */
export const UNREAD_EVENT = 'erp:unread-count';
const POLL_MS = 30_000;

interface Store {
  count: number | null;
  listeners: Set<() => void>;
  stop?: () => void;
  due?: ReturnType<typeof setTimeout>;
}
const stores = new Map<string, Store>();

function storeFor(href: string): Store {
  let s = stores.get(href);
  if (!s) stores.set(href, (s = { count: null, listeners: new Set() }));
  return s;
}

function publish(s: Store, count: number | null) {
  s.count = count;
  s.listeners.forEach((l) => l());
}

/** Badges that ask in the same moment are served by one request. */
function refreshSoon(href: string) {
  const s = storeFor(href);
  clearTimeout(s.due);
  s.due = setTimeout(async () => {
    try {
      const res = await fetch(href, { cache: 'no-store' });
      publish(s, res.ok ? ((await res.json()) as { unreadCount: number }).unreadCount : null);
    } catch {
      publish(s, null);
    }
  }, 0);
}

function subscribe(href: string, listener: () => void) {
  const s = storeFor(href);
  s.listeners.add(listener);
  if (!s.stop) {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') refreshSoon(href);
    }, POLL_MS);
    const onEvent = (e: Event) => publish(s, (e as CustomEvent<number>).detail);
    window.addEventListener(UNREAD_EVENT, onEvent);
    s.stop = () => {
      clearInterval(id);
      window.removeEventListener(UNREAD_EVENT, onEvent);
    };
  }
  return () => {
    s.listeners.delete(listener);
    if (!s.listeners.size) {
      s.stop?.();
      s.stop = undefined;
    }
  };
}

/**
 * Unread notifications, fetched in the browser (layouts are not re-rendered on navigation, so a
 * server-rendered count would go stale): on navigation, every 30 s while the tab is visible, and
 * when the inbox reports a change. Failure shows no number rather than a wrong one.
 */
export function useUnreadCount(countHref: string): number | null {
  const path = usePathname();
  const count = useSyncExternalStore(
    (listener) => subscribe(countHref, listener),
    () => storeFor(countHref).count,
    () => null,
  );
  useEffect(() => refreshSoon(countHref), [countHref, path]);
  return count;
}
