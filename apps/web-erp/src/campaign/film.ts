import type { CopyKey } from './copy';
import type { TargetId } from './targets';

/** The film as data: chapters, their pictures, words, timing and links. */
export type Journey = 'workshop' | 'stock' | 'overview';
export const JOURNEYS: Journey[] = ['workshop', 'stock', 'overview'];
export type Chapter = 'hook' | 'reveal' | Journey | 'connected' | 'end';
export type ShotId =
  | 'dashboard'
  | 'reports'
  | 'trial'
  | 'jobs'
  | 'job'
  | 'jobParts'
  | 'appointments'
  | 'parts'
  | 'stock'
  | 'bills';

export interface Scene {
  id: string;
  chapter: Chapter;
  ms: number;
  title: CopyKey;
  sub?: CopyKey;
  /** The narration line, shown as a caption. */
  say: CopyKey;
  shot?: ShotId;
  target?: TargetId;
  hint?: CopyKey;
}

const screen = (
  id: string,
  chapter: Chapter,
  ms: number,
  shot: ShotId,
  title: CopyKey,
  sayKey: CopyKey,
  target: TargetId,
): Scene => ({
  id,
  chapter,
  ms,
  shot,
  title,
  say: sayKey,
  target,
  hint: `hint.${shot}` as CopyKey,
});

export const INTRO: Scene[] = [
  { id: 'hook', chapter: 'hook', ms: 4000, title: 'hook.title', sub: 'hook.sub', say: 'hook.say' },
  {
    id: 'reveal',
    chapter: 'reveal',
    ms: 4000,
    shot: 'dashboard',
    title: 'reveal.title',
    sub: 'reveal.sub',
    say: 'reveal.say',
  },
];

const BRANCH: Record<Journey, Scene[]> = {
  workshop: [
    screen(
      'workshop-a',
      'workshop',
      3600,
      'appointments',
      'workshop.a.title',
      'workshop.a.say',
      'appointments',
    ),
    screen('workshop-b', 'workshop', 3800, 'jobs', 'workshop.b.title', 'workshop.b.say', 'jobs'),
    screen('workshop-c', 'workshop', 3600, 'job', 'workshop.c.title', 'workshop.c.say', 'jobs'),
  ],
  stock: [
    screen('stock-a', 'stock', 3800, 'parts', 'stock.a.title', 'stock.a.say', 'parts'),
    screen('stock-b', 'stock', 3600, 'stock', 'stock.b.title', 'stock.b.say', 'stock'),
    screen('stock-c', 'stock', 3600, 'bills', 'stock.c.title', 'stock.c.say', 'bills'),
  ],
  overview: [
    screen('overview-a', 'overview', 3800, 'dashboard', 'overview.a.title', 'overview.a.say', 'dashboard'),
    screen('overview-b', 'overview', 3600, 'reports', 'overview.b.title', 'overview.b.say', 'reports'),
    screen('overview-c', 'overview', 3600, 'trial', 'overview.c.title', 'overview.c.say', 'trial'),
  ],
};

const CONNECTED: Scene[] = [
  screen('connected-a', 'connected', 2700, 'jobParts', 'connected.title', 'connected.a.say', 'jobs'),
  screen('connected-b', 'connected', 2600, 'job', 'connected.title', 'connected.b.say', 'jobs'),
  screen('connected-c', 'connected', 2700, 'dashboard', 'connected.title', 'connected.c.say', 'dashboard'),
];

const END: Scene = {
  id: 'end',
  chapter: 'end',
  ms: 7000,
  title: 'end.title',
  sub: 'end.sub',
  say: 'end.say',
};

/** One chosen path after the question. */
export const journeyScenes = (j: Journey): Scene[] => [...BRANCH[j], ...CONNECTED, END];

/** The whole story without choosing; also the 30-second video. */
export const FULL: Scene[] = [
  { ...INTRO[0]!, ms: 4000 },
  { ...INTRO[1]!, ms: 4000 },
  screen(
    'full-appointments',
    'workshop',
    2500,
    'appointments',
    'workshop.a.title',
    'full.workshop.say',
    'appointments',
  ),
  screen('full-jobs', 'workshop', 2500, 'jobs', 'workshop.b.title', 'full.workshop.say', 'jobs'),
  screen('full-parts', 'stock', 2500, 'parts', 'stock.a.title', 'full.stock.say', 'parts'),
  screen('full-stock', 'stock', 2500, 'stock', 'stock.b.title', 'full.stock.say', 'stock'),
  screen(
    'full-dashboard',
    'overview',
    2500,
    'dashboard',
    'overview.a.title',
    'full.overview.say',
    'dashboard',
  ),
  screen('full-reports', 'overview', 2500, 'reports', 'overview.b.title', 'full.overview.say', 'reports'),
  screen('full-connected', 'connected', 3000, 'jobParts', 'connected.title', 'connected.a.say', 'jobs'),
  { ...END, ms: 4000 },
];

export const duration = (scenes: Scene[]) => scenes.reduce((n, s) => n + s.ms, 0);

/** The scene at a time, and how far into it (0–1). Times past the end stay on the last scene. */
export function sceneAt(scenes: Scene[], t: number) {
  let start = 0;
  for (const [index, scene] of scenes.entries()) {
    if (t < start + scene.ms || index === scenes.length - 1) {
      const local = Math.min(Math.max(t - start, 0), scene.ms);
      return { scene, index, start, local, progress: local / scene.ms };
    }
    start += scene.ms;
  }
  throw new Error('a film needs at least one scene');
}

export interface Cue {
  start: number;
  end: number;
  text: CopyKey;
}

/** Captions: one per scene, neighbours with the same line joined. */
export function cues(scenes: Scene[]): Cue[] {
  const out: Cue[] = [];
  let t = 0;
  for (const s of scenes) {
    const last = out[out.length - 1];
    if (last && last.text === s.say) last.end = t + s.ms;
    else out.push({ start: t, end: t + s.ms, text: s.say });
    t += s.ms;
  }
  return out;
}

const stamp = (ms: number, comma: boolean) => {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${comma ? ',' : '.'}${p(ms % 1000, 3)}`;
};

export function subtitles(scenes: Scene[], format: 'vtt' | 'srt', text: (key: CopyKey) => string): string {
  const comma = format === 'srt';
  const body = cues(scenes)
    .map((c, i) => `${i + 1}\n${stamp(c.start, comma)} --> ${stamp(c.end, comma)}\n${text(c.text)}\n`)
    .join('\n');
  return comma ? body : `WEBVTT\n\n${body}`;
}
