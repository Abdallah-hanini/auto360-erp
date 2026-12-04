'use client';

import type { Locale } from '@erp/localization';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { say } from './copy';
import { duration, FULL, sceneAt, subtitles } from './film';
import { shotFor, Stage } from './Stage';

declare global {
  interface Window {
    __film?: {
      duration: number;
      seek: (t: number) => Promise<void>;
      subtitles: (format: 'vtt' | 'srt') => string;
    };
  }
}

/** The full film one frame at a time, for the video renderer (marketing/interactive-video). */
export function RenderStage({ locale }: { locale: Locale }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const sources = [...new Set(FULL.flatMap((s) => shotFor(s, locale, 'tall')?.src ?? []))];
    const loaded = Promise.all(
      sources.map((src) => {
        const img = new Image();
        img.src = src;
        return img.decode();
      }),
    );
    void Promise.all([loaded, document.fonts.ready]).then(() => {
      window.__film = {
        duration: duration(FULL),
        seek: async (at) => {
          flushSync(() => setT(at));
          await Promise.all([...document.images].map((i) => i.decode()));
          await new Promise((done) => requestAnimationFrame(() => done(undefined)));
        },
        subtitles: (format) => subtitles(FULL, format, (key) => say(locale, key)),
      };
    });
  }, [locale]);
  const now = sceneAt(FULL, t);
  return (
    <div dir="ltr" style={{ position: 'fixed', inset: 0, zIndex: 50, background: '#0d0e0c' }}>
      <Stage
        scene={now.scene}
        local={now.local}
        locale={locale}
        orientation="tall"
        captions={now.scene.chapter !== 'end'}
        still={false}
        closing
      />
    </div>
  );
}
