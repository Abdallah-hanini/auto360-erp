import {
  BODY_PANELS,
  INSPECTION_POINT_COUNT,
  INSPECTION_SECTIONS,
  missingRatings,
  paintBand,
  pointResultSchema,
  saveInspectionSchema,
  summarizeRatings,
} from './inspection';

describe('inspection catalogue', () => {
  it('has unique keys, both languages and findings everywhere', () => {
    const sectionKeys = INSPECTION_SECTIONS.map((s) => s.key);
    expect(new Set(sectionKeys).size).toBe(sectionKeys.length);
    const pointKeys = INSPECTION_SECTIONS.flatMap((s) => s.points.map((p) => p.key));
    expect(new Set(pointKeys).size).toBe(pointKeys.length);
    expect(INSPECTION_POINT_COUNT).toBe(pointKeys.length);
    expect(pointKeys.length).toBeGreaterThanOrEqual(75);
    for (const s of INSPECTION_SECTIONS) {
      expect(s.en.trim()).not.toBe('');
      expect(s.ar).toMatch(/[؀-ۿ]/);
      for (const p of s.points) {
        expect(p.ar).toMatch(/[؀-ۿ]/);
        if (p.kind !== 'percent') expect(p.findings.length).toBeGreaterThan(0);
        const fk = p.findings.map((x) => x.key);
        expect(new Set(fk).size).toBe(fk.length);
        for (const x of p.findings) {
          expect(x.en.trim()).not.toBe('');
          expect(x.ar).toMatch(/[؀-ۿ]/);
        }
      }
    }
    expect(BODY_PANELS.map((p) => p.key)).toHaveLength(13);
  });
});

describe('scoring', () => {
  it('scores rated points only and grades the result', () => {
    const s = summarizeRatings(['very_good', 'very_good', 'good', 'bad', 'not_available', null]);
    expect(s.counts).toEqual({ very_good: 2, good: 1, bad: 1, not_available: 1 });
    expect(s.total).toBe(5);
    expect(s.percentages).toEqual({ very_good: 50, good: 25, bad: 25 });
    expect(s.score).toBe(65);
    expect(s.grade).toBe('C');
  });
  it('gives no score when nothing was rated', () => {
    const s = summarizeRatings(['not_available']);
    expect(s.score).toBeNull();
    expect(s.grade).toBeNull();
  });
  it('gives A+ to a clean car', () => {
    expect(summarizeRatings(['very_good', 'very_good']).grade).toBe('A+');
  });
  it('bands paint thickness', () => {
    expect(paintBand(120)).toBe('original');
    expect(paintBand(180)).toBe('thick');
    expect(paintBand(250)).toBe('refinished');
    expect(paintBand(600)).toBe('filler');
  });
});

describe('point results', () => {
  const ok = (v: unknown) => pointResultSchema.safeParse(v).success;
  it('accepts findings of the point only', () => {
    expect(ok({ key: 'hood', rating: 'bad', findings: ['repainted'], reading: 320 })).toBe(true);
    expect(ok({ key: 'hood', rating: 'bad', findings: ['not_a_finding'] })).toBe(false);
    expect(ok({ key: 'nope', rating: 'good' })).toBe(false);
  });
  it('keeps ratings and findings consistent', () => {
    expect(ok({ key: 'horn', rating: 'very_good', findings: ['not_working'] })).toBe(false);
    expect(ok({ key: 'horn', rating: 'bad', findings: [] })).toBe(false);
    expect(ok({ key: 'horn', rating: 'bad', findings: [], note: 'intermittent' })).toBe(true);
    expect(ok({ key: 'horn', rating: 'not_available', findings: [] })).toBe(true);
  });
  it('takes readings only where they mean something', () => {
    expect(ok({ key: 'horn', rating: 'good', reading: 5 })).toBe(false);
    expect(ok({ key: 'engine_health', rating: 'very_good', reading: 87 })).toBe(true);
    expect(ok({ key: 'engine_health', rating: 'very_good', reading: 120 })).toBe(false);
  });
  it('refuses a point listed twice', () => {
    const r = saveInspectionSchema.safeParse({
      version: 1,
      points: [
        { key: 'horn', rating: 'good' },
        { key: 'horn', rating: 'bad', note: 'x' },
      ],
    });
    expect(r.success).toBe(false);
  });
  it('lists unrated points', () => {
    const missing = missingRatings([{ key: 'horn', rating: 'good' }]);
    expect(missing).not.toContain('horn');
    expect(missing).toHaveLength(INSPECTION_POINT_COUNT - 1);
  });
});
