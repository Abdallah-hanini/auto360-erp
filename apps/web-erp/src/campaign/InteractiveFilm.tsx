'use client';

import type { Locale } from '@erp/localization';
import { Captions, FileText, MousePointerClick, Pause, Play, RotateCcw, Shuffle, X } from 'lucide-react';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { say, type CopyKey } from './copy';
import { cues, duration, INTRO, JOURNEYS, journeyScenes, sceneAt, type Journey, type Scene } from './film';
import { initial, isOver, isTimed, playlist, reduce } from './machine';
import { shotFor, Stage, STAGE, type Orientation, type Shot } from './Stage';
import { openHref, TARGETS, type TargetId } from './targets';

const primary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#d4bc90] px-5 text-sm font-semibold text-[#1f1b12] hover:bg-[#e2cfa9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const secondary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#ffffff40] bg-[#151613d9] px-4 text-sm font-semibold text-[#f4efe4] hover:border-[#d4bc90] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-pressed:border-[#d4bc90] aria-pressed:bg-[#302b1f]';

const CTA: Record<Journey | 'full', { label: CopyKey; target: TargetId }> = {
  workshop: { label: 'cta.workshop', target: 'jobs' },
  stock: { label: 'cta.stock', target: 'parts' },
  overview: { label: 'cta.overview', target: 'dashboard' },
  full: { label: 'cta.explore', target: 'home' },
};

function useMedia(query: string): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    const read = () => setOn(m.matches);
    read();
    m.addEventListener('change', read);
    return () => m.removeEventListener('change', read);
  }, [query]);
  return on;
}

const time = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function InteractiveFilm({ locale }: { locale: Locale }) {
  const t = (k: CopyKey) => say(locale, k);
  const [state, send] = useReducer(reduce, initial);
  const [captions, setCaptions] = useState(true);
  const [transcript, setTranscript] = useState(false);
  const [hot, setHot] = useState<Scene | null>(null);
  const [broken, setBroken] = useState(false);
  const [imageKey, setImageKey] = useState(0);
  const [width, setWidth] = useState(0);
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const narrow = useMedia('(max-width: 767px)');
  const orientation: Orientation = narrow ? 'tall' : 'wide';
  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const endLink = useRef<HTMLAnchorElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const hotLink = useRef<HTMLAnchorElement>(null);
  const focusPlay = useRef(false);

  const scenes = playlist(state);
  const total = duration(scenes);
  const now = sceneAt(scenes, state.t);
  const poster = state.phase === 'poster';
  const choosing = state.phase === 'choice';
  const scene = poster || choosing ? INTRO[1]! : now.scene;
  const atEnd = isTimed(state) && scene.chapter === 'end';
  const over = isOver(state);
  const way: Journey | 'full' = state.phase === 'journey' && state.journey ? state.journey : 'full';

  // The clock. A hidden tab pauses the film rather than letting it run unseen.
  useEffect(() => {
    if (!state.playing) return;
    let frame = 0;
    let last = performance.now();
    const step = (at: number) => {
      send({ type: 'tick', ms: Math.min(at - last, 100) });
      last = at;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    const hidden = () => document.hidden && send({ type: 'pause' });
    document.addEventListener('visibilitychange', hidden);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [state.playing]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Only the next pictures are fetched ahead, not every path.
  const nextShots = [scenes[now.index], scenes[now.index + 1]]
    .map((s) => s && shotFor(s, locale, orientation)?.src)
    .join(' ');
  useEffect(() => {
    for (const src of nextShots.split(' ').filter(Boolean)) new Image().src = src;
  }, [nextShots]);

  useEffect(() => {
    setHot(null);
    setBroken(false);
  }, [scene.id, state.phase]);

  useEffect(() => {
    if (choosing) heading.current?.focus();
    else if (focusPlay.current) {
      focusPlay.current = false;
      playButton.current?.focus();
    }
  }, [choosing, state.phase]);
  useEffect(() => {
    if (over) endLink.current?.focus();
  }, [over]);
  useEffect(() => {
    if (hot) hotLink.current?.focus();
  }, [hot]);

  const go = (event: Parameters<typeof send>[0]) => {
    focusPlay.current = true;
    send(event);
  };

  const size = STAGE[orientation];
  const scale = width ? width / size.width : 0;
  const pinSize = scale ? Math.max(30, 44 / scale) : 44;
  const showPins = isTimed(state) && !!scene.target && !!scene.hint && (!state.playing || now.local > 600);

  const pins = (shot: Shot): ReactNode => {
    const at = shot.pins.main ?? shot.pins.second;
    if (!showPins || !at) return null;
    return (
      <button
        type="button"
        data-hotspot={scene.target}
        aria-label={`${t('ui.details')}: ${t(TARGETS[scene.target!].label)}`}
        aria-expanded={hot?.id === scene.id}
        onClick={() => {
          send({ type: 'pause' });
          setHot(scene);
        }}
        className="group absolute grid place-items-center rounded-full focus-visible:outline-none"
        style={{
          left: `${at.x * 100}%`,
          top: `${at.y * 100}%`,
          width: pinSize,
          height: pinSize,
          marginLeft: -pinSize / 2,
          marginTop: -pinSize / 2,
        }}
      >
        <span
          className="grid place-items-center rounded-full border-2 border-white bg-[#6f5736] text-white shadow-[0_0_0_5px_rgb(111_87_54/0.3)] group-focus-visible:outline-4 group-focus-visible:outline-[#1f1b12]"
          style={{ width: pinSize * 0.64, height: pinSize * 0.64 }}
        >
          <MousePointerClick aria-hidden size={pinSize * 0.36} />
        </span>
      </button>
    );
  };

  const shown = state.phase === 'journey' && state.journey ? journeyScenes(state.journey) : scenes;
  const listed: TargetId[] =
    state.phase === 'journey' || state.phase === 'full'
      ? [...new Set(shown.flatMap((s) => (s.target ? [s.target] : [])))]
      : ['jobs', 'parts', 'dashboard'];

  return (
    <section
      aria-label={t('ui.film')}
      data-phase={state.phase}
      data-journey={state.journey ?? ''}
      data-playing={state.playing}
    >
      <div
        ref={box}
        className="relative mx-auto w-full max-w-[min(100%,calc((100dvh-9rem)*9/16))] min-w-0 overflow-hidden rounded-2xl border border-[#ffffff1f] bg-[#0d0e0c] md:max-w-[min(100%,calc((100dvh-9rem)*16/9))]"
        style={{ aspectRatio: `${size.width} / ${size.height}` }}
      >
        {scale ? (
          <div
            dir="ltr"
            inert={poster || choosing}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: size.width,
              height: size.height,
              transform: `scale(${scale})`,
              transformOrigin: '0 0',
            }}
          >
            <Stage
              scene={scene}
              local={poster || choosing ? scene.ms : now.local}
              locale={locale}
              orientation={orientation}
              captions={captions && isTimed(state) && !atEnd}
              still={still || poster || choosing}
              imageKey={imageKey}
              onImageError={() => {
                setBroken(true);
                send({ type: 'pause' });
              }}
              pins={pins}
            />
          </div>
        ) : null}

        <p aria-live="polite" className="sr-only">
          {isTimed(state) ? t(scene.title) : ''}
        </p>

        {poster ? (
          <div
            data-poster
            className="absolute inset-0 flex flex-col items-center justify-end gap-3 bg-gradient-to-t from-black via-black/90 to-black/75 p-5 text-center"
          >
            <h2 className="text-2xl font-bold text-balance text-white md:text-3xl">{t('title')}</h2>
            <p className="max-w-lg text-sm text-[#d9d3c3]">{t('intro')}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className={primary} onClick={() => go({ type: 'start' })}>
                <Play aria-hidden size={16} />
                {t('ui.start')}
              </button>
              <button type="button" className={secondary} onClick={() => go({ type: 'full' })}>
                {t('ui.watchFull')}
              </button>
              <a className={secondary} href={openHref(locale, 'home')}>
                {t('ui.explore')}
              </a>
            </div>
            <p className="text-xs text-[#bdb6a4]">{t('silent')}</p>
          </div>
        ) : null}

        {choosing ? (
          <div
            data-choice
            className="absolute inset-0 flex flex-col gap-3 overflow-y-auto bg-[#0d0e0c] p-4 md:justify-center md:p-10"
          >
            <h2
              ref={heading}
              tabIndex={-1}
              className="text-center text-xl font-bold text-balance text-white outline-none md:text-3xl"
            >
              {t('choice.title')}
            </h2>
            <p className="text-center text-sm text-[#bdb6a4]">{t('choice.help')}</p>
            <div className="grid gap-3 md:grid-cols-3">
              {JOURNEYS.map((j) => (
                <button
                  key={j}
                  type="button"
                  data-choose={j}
                  aria-pressed={state.journey === j}
                  onClick={() => go({ type: 'choose', journey: j })}
                  className="rounded-2xl border border-[#ffffff33] bg-[#1d1e1a] p-4 text-start transition-colors hover:border-[#d4bc90] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-pressed:border-[#d4bc90] aria-pressed:bg-[#302b1f] md:p-6"
                >
                  <span className="block text-lg font-bold text-[#f4efe4]">{t(`journey.${j}`)}</span>
                  <span className="mt-1 block text-sm text-[#bdb6a4]">{t(`journey.${j}.help`)}</span>
                  {state.journey === j ? (
                    <span className="mt-2 block text-xs font-semibold text-[#d4bc90]">{t('ui.chosen')}</span>
                  ) : null}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className={secondary} onClick={() => go({ type: 'full' })}>
                {t('ui.watchFull')}
              </button>
              <a className={secondary} href={openHref(locale, 'home')}>
                {t('ui.explore')}
              </a>
              <button type="button" className={secondary} onClick={() => go({ type: 'start' })}>
                <RotateCcw aria-hidden size={15} />
                {t('ui.replay')}
              </button>
            </div>
          </div>
        ) : null}

        {atEnd ? (
          <div
            data-end
            className="absolute inset-x-0 bottom-0 flex flex-col items-stretch gap-2 p-4 md:flex-row md:flex-wrap md:items-center md:justify-center md:p-8"
          >
            <a
              ref={endLink}
              data-cta={CTA[way].target}
              className={primary}
              href={openHref(locale, CTA[way].target)}
            >
              {t(CTA[way].label)}
            </a>
            <button type="button" className={secondary} onClick={() => go({ type: 'replay' })}>
              <RotateCcw aria-hidden size={15} />
              {t('ui.replay')}
            </button>
            <button type="button" className={secondary} onClick={() => go({ type: 'change' })}>
              <Shuffle aria-hidden size={15} />
              {t('ui.change')}
            </button>
            {way !== 'full' ? (
              <button type="button" className={secondary} onClick={() => go({ type: 'full' })}>
                {t('ui.watchFull')}
              </button>
            ) : null}
            <p className="text-center text-xs text-[#bdb6a4] md:w-full">{t('ui.signInNote')}</p>
          </div>
        ) : null}

        {hot?.hint && hot.target ? (
          <div
            role="dialog"
            aria-label={t(TARGETS[hot.target].label)}
            data-hotcard
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              setHot(null);
              playButton.current?.focus();
            }}
            className="absolute inset-x-3 bottom-3 mx-auto flex max-w-md flex-col gap-2 rounded-2xl border border-[#d4bc90] bg-[#151613f7] p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-[#f4efe4]">{t(hot.hint)}</p>
              <button
                type="button"
                aria-label={t('ui.close')}
                className="grid size-11 shrink-0 place-items-center rounded-lg text-[#f4efe4] hover:bg-[#ffffff14] focus-visible:outline-2 focus-visible:outline-white"
                onClick={() => {
                  setHot(null);
                  playButton.current?.focus();
                }}
              >
                <X aria-hidden size={18} />
              </button>
            </div>
            <a ref={hotLink} className={primary} href={openHref(locale, hot.target)}>
              {t(TARGETS[hot.target].label)}
            </a>
          </div>
        ) : null}

        {broken && isTimed(state) ? (
          <div
            role="alert"
            data-fallback
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0d0e0cf2] p-6 text-center"
          >
            <p className="text-white">{t('ui.imageError')}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className={primary}
                onClick={() => {
                  setBroken(false);
                  setImageKey((k) => k + 1);
                }}
              >
                {t('ui.retry')}
              </button>
              <a className={secondary} href={openHref(locale, scene.target ?? 'home')}>
                {t('ui.explore')}
              </a>
            </div>
          </div>
        ) : null}
      </div>

      <div role="group" aria-label={t('ui.controls')} className="mt-3 flex flex-wrap items-center gap-2">
        <button
          ref={playButton}
          type="button"
          data-play
          className={primary}
          disabled={choosing}
          style={choosing ? { opacity: 0.5 } : undefined}
          onClick={() => send({ type: poster ? 'start' : state.playing ? 'pause' : 'play' })}
        >
          {state.playing ? <Pause aria-hidden size={16} /> : <Play aria-hidden size={16} />}
          {state.playing ? t('ui.pause') : over ? t('ui.replay') : t('ui.play')}
        </button>
        <button
          type="button"
          className={secondary}
          disabled={!isTimed(state)}
          onClick={() => send({ type: 'replay' })}
        >
          <RotateCcw aria-hidden size={15} />
          {t('ui.restart')}
        </button>
        <input
          type="range"
          min={0}
          max={total}
          step={100}
          value={isTimed(state) ? Math.round(state.t) : 0}
          disabled={!isTimed(state)}
          onChange={(e) => send({ type: 'seek', t: Number(e.target.value) })}
          aria-label={t('ui.position')}
          aria-valuetext={`${time(state.t)} / ${time(total)}`}
          className="min-h-11 min-w-40 flex-1 accent-[#d4bc90]"
        />
        <span dir="ltr" data-clock className="text-xs text-[#bdb6a4] tabular-nums">
          {time(isTimed(state) ? state.t : 0)} / {time(total)}
        </span>
        <button
          type="button"
          className={secondary}
          aria-pressed={captions}
          onClick={() => setCaptions(!captions)}
        >
          <Captions aria-hidden size={16} />
          {t('ui.captions')}
        </button>
        <button
          type="button"
          className={secondary}
          aria-expanded={transcript}
          aria-controls="film-transcript"
          onClick={() => setTranscript(!transcript)}
        >
          <FileText aria-hidden size={15} />
          {t('ui.transcript')}
        </button>
        {state.phase === 'journey' || state.phase === 'full' || state.phase === 'intro' ? (
          <button type="button" data-change className={secondary} onClick={() => go({ type: 'change' })}>
            <Shuffle aria-hidden size={15} />
            {t('ui.change')}
          </button>
        ) : null}
        <a data-skip className={secondary} href={openHref(locale, way === 'full' ? 'home' : CTA[way].target)}>
          {t('ui.skip')}
        </a>
      </div>

      {transcript ? (
        <ol
          id="film-transcript"
          data-transcript
          className="mt-3 grid gap-1 rounded-xl border border-[#ffffff1f] bg-[#151613] p-4 text-sm text-[#e8e2d3]"
        >
          {cues(poster || choosing ? INTRO : scenes).map((c) => (
            <li key={c.start} className="flex gap-3">
              <span dir="ltr" className="w-10 shrink-0 text-[#bdb6a4] tabular-nums">
                {time(c.start)}
              </span>
              <span>{t(c.text)}</span>
            </li>
          ))}
        </ol>
      ) : null}

      <nav aria-label={t('ui.inChapter')} data-chapter-links className="mt-5">
        <h2 className="mb-2 text-sm font-semibold text-[#d4bc90]">{t('ui.inChapter')}</h2>
        <ul className="flex flex-wrap gap-2">
          {listed.map((id) => (
            <li key={id}>
              <a className={secondary} href={openHref(locale, id)}>
                {t(TARGETS[id].label)}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-[#bdb6a4]">{t('ui.signInNote')}</p>
      </nav>
    </section>
  );
}
