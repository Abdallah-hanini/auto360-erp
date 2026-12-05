import { navKey, parseList, toggled, recentAndFrequent, visited } from './nav-preferences';

describe('sidebar preferences', () => {
  it('shares a key between languages', () => {
    expect(navKey('/en/c/c1/jobs')).toBe('/c/c1/jobs');
    expect(navKey('/ar/c/c1/jobs')).toBe('/c/c1/jobs');
  });

  it('ignores stored values it does not understand', () => {
    expect(parseList(null)).toEqual([]);
    expect(parseList('{bad')).toEqual([]);
    expect(parseList('{"a":1}')).toEqual([]);
    expect(parseList('["a",2]')).toEqual(['a']);
  });

  it('adds and removes', () => {
    expect(toggled(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggled(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('visit log', () => {
  it('puts the newest page first and ignores an immediate repeat', () => {
    expect(visited(['/a'], '/b')).toEqual(['/b', '/a']);
    expect(visited(['/a'], '/a')).toEqual(['/a']);
    expect(
      visited(
        Array.from({ length: 80 }, (_, i) => `/${i}`),
        '/new',
      ),
    ).toHaveLength(60);
  });
  it('separates recent pages from often used ones', () => {
    expect(recentAndFrequent(['/e', '/d', '/c', '/a', '/z', '/a', '/y'])).toEqual({
      recent: ['/e', '/d', '/c'],
      frequent: ['/a'],
    });
  });
});
