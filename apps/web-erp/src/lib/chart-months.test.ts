import { axisMonths, longMonth } from './chart-months';

describe('chart month labels', () => {
  it('omits the year within one year', () => {
    expect(axisMonths(['2026-01', '2026-02'], 'en')).toEqual(['Jan', 'Feb']);
  });

  it('adds the year when the range crosses it', () => {
    expect(axisMonths(['2025-12', '2026-01'], 'en')).toEqual(['Dec 25', 'Jan 26']);
  });

  it('uses Arabic names with Latin digits', () => {
    const label = longMonth('2026-03', 'ar');
    expect(label).toContain('مارس');
    expect(label).toContain('2026');
  });
});
