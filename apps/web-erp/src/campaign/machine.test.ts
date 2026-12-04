import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { COPY_KEYS, say } from './copy';
import { cues, duration, FULL, INTRO, JOURNEYS, journeyScenes, sceneAt, subtitles } from './film';
import { initial, isOver, reduce, type FilmState } from './machine';
import manifest from './shots.json';
import { isTarget, TARGETS } from './targets';

const run = (events: Parameters<typeof reduce>[1][], from: FilmState = initial) =>
  events.reduce(reduce, from);
const every = [INTRO, FULL, ...JOURNEYS.map(journeyScenes)].flat();

describe('film state', () => {
  it('waits on the question however long the viewer takes', () => {
    const asked = run([{ type: 'start' }, { type: 'tick', ms: duration(INTRO) + 5000 }]);
    expect(asked).toMatchObject({ phase: 'choice', playing: false });
    expect(run([{ type: 'tick', ms: 600_000 }, { type: 'play' }], asked)).toEqual(asked);
  });

  it('plays the chosen path to its end, and lets the viewer change or replay', () => {
    for (const journey of JOURNEYS) {
      const end = run([
        { type: 'choose', journey },
        { type: 'tick', ms: 999_999 },
      ]);
      expect(isOver(end)).toBe(true);
      expect(end).toMatchObject({ playing: false, journey, t: duration(journeyScenes(journey)) });
      expect(reduce(end, { type: 'replay' })).toMatchObject({ t: 0, playing: true, journey });
      expect(reduce(end, { type: 'change' })).toMatchObject({ phase: 'choice', journey });
    }
  });

  it('pauses, seeks within bounds and only moves while playing', () => {
    const paused = run([
      { type: 'full' },
      { type: 'tick', ms: 1000 },
      { type: 'pause' },
      { type: 'tick', ms: 5000 },
    ]);
    expect(paused.t).toBe(1000);
    expect(reduce(paused, { type: 'seek', t: -5 }).t).toBe(0);
    expect(reduce(paused, { type: 'seek', t: 12_000 })).toMatchObject({ t: 12_000, playing: false });
  });
});

describe('film content', () => {
  it('keeps each path and the video within the planned length', () => {
    expect(duration(FULL)).toBe(30_000);
    for (const j of JOURNEYS) {
      const total = duration(INTRO) + duration(journeyScenes(j));
      expect(total).toBeGreaterThanOrEqual(28_000);
      expect(total).toBeLessThanOrEqual(36_000);
    }
  });

  it('gives each path different pictures', () => {
    const shots = JOURNEYS.map((j) =>
      journeyScenes(j)
        .filter((s) => s.chapter === j)
        .map((s) => s.shot),
    );
    expect(new Set(shots.flat()).size).toBe(shots.flat().length);
  });

  it('has both languages, real targets and a captured picture for everything it shows', () => {
    for (const key of COPY_KEYS) for (const l of ['en', 'ar'] as const) expect(say(l, key)).toBeTruthy();
    for (const s of every) {
      expect(COPY_KEYS).toEqual(expect.arrayContaining([s.title, s.say, ...(s.hint ? [s.hint] : [])]));
      if (s.target) expect(isTarget(s.target)).toBe(true);
      if (!s.shot) continue;
      for (const key of ['en.wide', 'en.tall', 'ar.wide', 'ar.tall']) {
        const shot = (manifest.shots as Record<string, { src: string }>)[`${s.shot}.${key}`];
        expect(shot).toBeDefined();
        expect(existsSync(join(__dirname, '../../public', shot!.src))).toBe(true);
      }
    }
    // Every link goes to a page that exists in the ERP.
    for (const t of Object.values(TARGETS))
      expect(existsSync(join(__dirname, '../app/[locale]/c/[companyId]', t.path, 'page.tsx'))).toBe(true);
  });

  it('finds the scene at a time and writes captions that cover the film', () => {
    expect(sceneAt(FULL, 0).scene.id).toBe('hook');
    expect(sceneAt(FULL, 4000).scene.id).toBe('reveal');
    expect(sceneAt(FULL, 99_000)).toMatchObject({ progress: 1 });
    const c = cues(FULL);
    expect(c[0]!.start).toBe(0);
    expect(c[c.length - 1]!.end).toBe(30_000);
    c.slice(1).forEach((cue, i) => expect(cue.start).toBe(c[i]!.end));
    expect(subtitles(FULL, 'vtt', (k) => say('en', k))).toMatch(
      /^WEBVTT\n\n1\n00:00:00\.000 --> 00:00:04\.000\n/,
    );
    expect(subtitles(FULL, 'srt', (k) => say('en', k))).toContain('00:00:26,000 --> 00:00:30,000');
  });
});
