import { navKey, parseList, toggled } from './nav-preferences';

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
