'use client';

import type { Locale } from '@erp/localization';
import { Car } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { say, type CopyKey } from './copy';
import type { Scene } from './film';
import manifest from './shots.json';

/**
 * One frame of the film, drawn purely from the scene and the time inside it. The interactive player
 * and the video renderer use this same component, so they cannot drift apart.
 */
export type Orientation = 'tall' | 'wide';
export const STAGE: Record<Orientation, { width: number; height: number }> = {
  tall: { width: 540, height: 960 },
  wide: { width: 960, height: 540 },
};

export interface Shot {
  src: string;
  width: number;
  height: number;
  pins: Record<string, { x: number; y: number }>;
}
export const shotFor = (scene: Scene, locale: Locale, orientation: Orientation): Shot | undefined =>
  scene.shot
    ? (manifest.shots as unknown as Record<string, Shot>)[`${scene.shot}.${locale}.${orientation}`]
    : undefined;

const ink = '#f4efe4';
const brass = '#d4bc90';
const clamp = (n: number) => Math.min(Math.max(n, 0), 1);
const ease = (n: number) => 1 - Math.pow(1 - clamp(n), 3);

export function Brand({ size }: { size: number }) {
  return (
    <span dir="ltr" style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.4 }}>
      <span
        style={{
          display: 'grid',
          placeItems: 'center',
          width: size * 1.7,
          height: size * 1.7,
          borderRadius: size * 0.45,
          border: `1px solid ${brass}66`,
          color: brass,
        }}
      >
        <Car aria-hidden size={size} />
      </span>
      <span style={{ fontSize: size, fontWeight: 700, letterSpacing: '0.04em', color: ink }}>
        AUTO<span style={{ color: brass }}>360</span>
      </span>
    </span>
  );
}

const CHIPS: CopyKey[] = [
  'chip.job',
  'chip.part',
  'chip.booking',
  'chip.invoice',
  'chip.bill',
  'chip.vehicle',
  'chip.customer',
  'chip.stock',
];
/** Where each label drifts from and the tidy grid cell it settles into (fractions of the area). */
const FROM = [
  [0.02, 0.1, -14],
  [0.68, 0.02, 11],
  [0.34, 0.3, -7],
  [0.72, 0.44, 15],
  [0.06, 0.62, 9],
  [0.44, 0.7, -12],
  [0.62, 0.86, 6],
  [0.12, 0.9, -9],
] as const;

function MovingParts({
  locale,
  local,
  still,
  area,
}: {
  locale: Locale;
  local: number;
  still: boolean;
  area: { x: number; y: number; width: number; height: number };
}) {
  // Scattered work gathers into an ordered grid in the second half of the opening.
  const gather = still ? 1 : ease((local - 2000) / 1500);
  const cell = { width: area.width / 2, height: area.height / 4 };
  return (
    <div style={{ position: 'absolute', left: area.x, top: area.y, width: area.width, height: area.height }}>
      {CHIPS.map((key, i) => {
        const [fx, fy, tilt] = FROM[i]!;
        const appear = still ? 1 : ease((local - i * 160) / 500);
        const drift = still ? 0 : Math.sin(local / 420 + i * 1.7) * 9 * (1 - gather);
        const w = cell.width - 14;
        const x = fx * (area.width - w) * (1 - gather) + ((i % 2) * cell.width + 7) * gather;
        const y = fy * (area.height - 50) * (1 - gather) + (Math.floor(i / 2) * cell.height + 8) * gather;
        return (
          <div
            key={key}
            style={{
              position: 'absolute',
              left: x,
              top: y + drift,
              width: w,
              padding: '14px 16px',
              borderRadius: 12,
              border: `1px solid ${gather > 0.9 ? `${brass}88` : '#ffffff22'}`,
              background: '#1f201c',
              color: ink,
              fontSize: 18,
              fontWeight: 600,
              textAlign: 'center',
              opacity: appear,
              transform: `rotate(${tilt * (1 - gather)}deg)`,
            }}
          >
            {say(locale, key)}
          </div>
        );
      })}
    </div>
  );
}

export function Stage({
  scene,
  local,
  locale,
  orientation,
  captions,
  still,
  imageKey = 0,
  closing = false,
  onImageError,
  pins,
}: {
  scene: Scene;
  /** Milliseconds into the scene. */
  local: number;
  locale: Locale;
  orientation: Orientation;
  captions: boolean;
  /** Reduced motion: no movement, only the finished frame of each scene. */
  still: boolean;
  /** The video's end card: no buttons follow, so it says in words what to look at. */
  closing?: boolean;
  imageKey?: number;
  onImageError?: () => void;
  /** Live controls drawn on the picture, moving with it. The video renderer passes none. */
  pins?: (shot: Shot) => ReactNode;
}) {
  const { width, height } = STAGE[orientation];
  const tall = orientation === 'tall';
  const p = clamp(local / scene.ms);
  const enter = still ? 1 : ease(local / 450);
  const rise = (delay: number): CSSProperties => {
    const k = still ? 1 : ease((local - delay) / 500);
    return { opacity: k, transform: `translateY(${(1 - k) * 14}px)` };
  };
  const shot = shotFor(scene, locale, orientation);
  const frame = tall
    ? { x: 40, y: 262, width: 460, height: 566 }
    : { x: 392, y: 48, width: 532, height: 396 };
  const zoom = still ? 1 : 1 + 0.045 * p;
  const imageHeight = shot ? (frame.width * shot.height) / shot.width : 0;

  const text = (
    <div
      style={{
        position: 'absolute',
        insetInlineStart: tall ? 40 : 40,
        width: tall ? 460 : 322,
        top: tall ? 106 : 118,
        textAlign: 'start',
      }}
    >
      <h2
        style={{
          margin: 0,
          textWrap: 'balance',
          fontSize: tall ? 36 : 34,
          lineHeight: locale === 'ar' ? 1.45 : 1.15,
          fontWeight: 700,
          color: ink,
          ...rise(60),
        }}
      >
        {say(locale, scene.title)}
      </h2>
      {scene.sub ? (
        <p
          style={{
            margin: '12px 0 0',
            fontSize: 19,
            lineHeight: 1.5,
            color: brass,
            ...rise(scene.chapter === 'hook' ? 1900 : 350),
          }}
        >
          {say(locale, scene.sub)}
        </p>
      ) : null}
    </div>
  );

  return (
    <div
      data-scene={scene.id}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
      style={{
        position: 'relative',
        width,
        height,
        overflow: 'hidden',
        background: 'radial-gradient(120% 90% at 50% 0%, #2a2b25 0%, #151613 55%, #0d0e0c 100%)',
        fontFamily:
          locale === 'ar'
            ? "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif"
            : "'Inter Variable', 'Segoe UI', system-ui, sans-serif",
      }}
    >
      {scene.chapter === 'end' ? (
        <div
          style={{
            position: 'absolute',
            insetInline: 40,
            top: tall ? (closing ? 300 : 190) : 58,
            textAlign: 'center',
            opacity: enter,
          }}
        >
          <Brand size={tall ? 40 : 30} />
          <h2
            style={{
              margin: tall ? '48px 0 0' : '28px auto 0',
              fontSize: tall ? 38 : 30,
              lineHeight: locale === 'ar' ? 1.45 : 1.2,
              color: ink,
              ...rise(250),
            }}
          >
            {say(locale, scene.title)}
          </h2>
          <p style={{ margin: '16px 0 0', fontSize: tall ? 20 : 17, color: brass, ...rise(600) }}>
            {say(locale, 'end.sub')}
          </p>
          {closing ? (
            <p
              style={{
                margin: '64px auto 0',
                maxWidth: 380,
                fontSize: 21,
                lineHeight: 1.7,
                color: ink,
                ...rise(1000),
              }}
            >
              {say(locale, 'end.closing')}
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <div style={{ position: 'absolute', insetInlineStart: 40, top: tall ? 42 : 40 }}>
            <Brand size={tall ? 19 : 17} />
          </div>
          {text}
          {scene.chapter === 'hook' ? (
            <MovingParts
              locale={locale}
              local={local}
              still={still}
              area={
                tall ? { x: 40, y: 340, width: 460, height: 440 } : { x: 420, y: 80, width: 480, height: 340 }
              }
            />
          ) : null}
          {shot ? (
            <div
              style={{
                position: 'absolute',
                left: tall || locale !== 'ar' ? frame.x : width - frame.x - frame.width,
                top: frame.y,
                width: frame.width,
                height: frame.height,
                overflow: 'hidden',
                borderRadius: 18,
                border: `1px solid ${brass}55`,
                background: '#f8f7f3',
                boxShadow: '0 30px 70px rgb(0 0 0 / 0.55)',
                opacity: enter,
                transform: `translateY(${(1 - enter) * 26}px)`,
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: frame.width,
                  height: imageHeight,
                  transform: `scale(${zoom})`,
                  transformOrigin: '50% 0%',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized capture, no optimiser */}
                <img
                  key={`${shot.src}-${imageKey}`}
                  src={shot.src}
                  width={frame.width}
                  height={imageHeight}
                  alt={`Auto360: ${say(locale, scene.title)}`}
                  onError={onImageError}
                  style={{ display: 'block', width: '100%', height: 'auto' }}
                />
                {pins?.(shot)}
              </div>
              <span
                style={{
                  position: 'absolute',
                  insetInlineEnd: 10,
                  bottom: 10,
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: '#151613e6',
                  color: ink,
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {say(locale, 'demoData')}
              </span>
            </div>
          ) : null}
        </>
      )}
      {captions ? (
        <p
          data-caption
          style={{
            position: 'absolute',
            insetInline: tall ? 30 : 180,
            bottom: tall ? 34 : 16,
            margin: 0,
            padding: '10px 16px',
            borderRadius: 12,
            background: '#000000b8',
            color: '#ffffff',
            fontSize: tall ? 19 : 15,
            lineHeight: 1.5,
            textAlign: 'center',
          }}
        >
          {say(locale, scene.say)}
        </p>
      ) : null}
    </div>
  );
}
