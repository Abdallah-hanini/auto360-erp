'use client';

import type { Locale } from '@erp/localization';
import { useEffect, useState } from 'react';
import { BodyMap, type PanelState } from './BodyMap';

/**
 * The body diagram beside the recording form: it recolours as the inspector rates panels or types
 * paint readings (reading the form's own fields, so the form keeps working without JavaScript).
 */
export function BodyMapLive({
  locale,
  formId,
  initial,
}: {
  locale: Locale;
  formId: string;
  initial: Record<string, PanelState>;
}) {
  const [panels, setPanels] = useState(initial);
  useEffect(() => {
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;
    const onChange = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement)) return;
      const rating = /^rating_(.+)$/.exec(el.name);
      const reading = /^reading_(.+)$/.exec(el.name);
      const key = rating?.[1] ?? reading?.[1];
      if (!key || !(key in initial)) return;
      setPanels((prev) => {
        const cur = prev[key] ?? { rating: null, reading: null };
        if (rating) return { ...prev, [key]: { ...cur, rating: el.checked ? el.value : cur.rating } };
        const n = el.value.trim() === '' ? null : Number(el.value);
        return { ...prev, [key]: { ...cur, reading: n !== null && Number.isFinite(n) ? n : null } };
      });
    };
    form.addEventListener('change', onChange);
    form.addEventListener('input', onChange);
    return () => {
      form.removeEventListener('change', onChange);
      form.removeEventListener('input', onChange);
    };
  }, [formId, initial]);
  return <BodyMap locale={locale} panels={panels} />;
}
