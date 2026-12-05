'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { parseList, toggled } from '@/lib/nav-preferences';

const CHANGED = 'erp:preferences';

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener('storage', onChange);
  };
}

const read = (name: string) => {
  try {
    return window.localStorage.getItem(name);
  } catch {
    return null;
  }
};

/** A list kept in this browser. The server renders it empty; the stored list follows at once. */
export function useStoredList(name: string): [string[], (key: string) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(name),
    () => null,
  );
  const list = useMemo(() => parseList(raw), [raw]);
  const toggle = useCallback(
    (key: string) => {
      try {
        window.localStorage.setItem(name, JSON.stringify(toggled(parseList(read(name)), key)));
      } catch (err) {
        console.warn('preference not saved:', err);
        return;
      }
      window.dispatchEvent(new Event(CHANGED));
    },
    [name],
  );
  return [list, toggle];
}

/** Replaces a stored list through the given change (used for the log of opened pages). */
export function updateStoredList(name: string, change: (list: string[]) => string[]) {
  try {
    const before = parseList(read(name));
    const after = change(before);
    if (after === before) return;
    window.localStorage.setItem(name, JSON.stringify(after));
  } catch (err) {
    console.warn('preference not saved:', err);
    return;
  }
  window.dispatchEvent(new Event(CHANGED));
}
