import { duration, FULL, INTRO, journeyScenes, type Journey, type Scene } from './film';

/**
 * The viewer's state: poster → intro → question → chosen path (or the full film). The question has
 * no clock: nothing moves until the viewer answers.
 */
export type Phase = 'poster' | 'intro' | 'choice' | 'journey' | 'full';

export interface FilmState {
  phase: Phase;
  journey: Journey | null;
  t: number;
  playing: boolean;
}

export type FilmEvent =
  | { type: 'start' }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'tick'; ms: number }
  | { type: 'seek'; t: number }
  | { type: 'choose'; journey: Journey }
  | { type: 'full' }
  | { type: 'change' }
  | { type: 'replay' };

export const initial: FilmState = { phase: 'poster', journey: null, t: 0, playing: false };

export function playlist(s: FilmState): Scene[] {
  if (s.phase === 'full') return FULL;
  if (s.phase === 'journey' && s.journey) return journeyScenes(s.journey);
  return INTRO;
}

export const isTimed = (s: FilmState) => s.phase === 'intro' || s.phase === 'journey' || s.phase === 'full';

/** True once a path or the full film has played to its end. */
export const isOver = (s: FilmState) =>
  (s.phase === 'journey' || s.phase === 'full') && s.t >= duration(playlist(s));

function at(s: FilmState, t: number, playing: boolean): FilmState {
  const total = duration(playlist(s));
  const clamped = Math.min(Math.max(t, 0), total);
  if (clamped < total) return { ...s, t: clamped, playing };
  if (s.phase === 'intro') return { ...s, phase: 'choice', t: 0, playing: false };
  return { ...s, t: total, playing: false };
}

export function reduce(s: FilmState, e: FilmEvent): FilmState {
  switch (e.type) {
    case 'start':
      return { phase: 'intro', journey: null, t: 0, playing: true };
    case 'choose':
      return { phase: 'journey', journey: e.journey, t: 0, playing: true };
    case 'full':
      return { phase: 'full', journey: null, t: 0, playing: true };
    case 'change':
      return { phase: 'choice', journey: s.journey, t: 0, playing: false };
    case 'play':
      if (!isTimed(s)) return s;
      return { ...s, t: isOver(s) ? 0 : s.t, playing: true };
    case 'pause':
      return { ...s, playing: false };
    case 'tick':
      return s.playing && isTimed(s) ? at(s, s.t + e.ms, true) : s;
    case 'seek':
      return isTimed(s) ? at(s, e.t, s.playing) : s;
    case 'replay':
      return isTimed(s) ? { ...s, t: 0, playing: true } : { ...initial, phase: 'intro', playing: true };
  }
}
