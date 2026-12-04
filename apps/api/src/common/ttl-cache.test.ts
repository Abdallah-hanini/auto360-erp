import { TtlCache } from './ttl-cache';

describe('TtlCache', () => {
  let time = 0;
  let loads = 0;
  const load = async () => ++loads;
  const make = (ttl: number, max?: number) => new TtlCache<number>(ttl, max, () => time);
  beforeEach(() => {
    time = 0;
    loads = 0;
  });

  it('reuses a value until it expires', async () => {
    const c = make(1000);
    expect(await c.get('a', load)).toBe(1);
    time = 999;
    expect(await c.get('a', load)).toBe(1);
    time = 1000;
    expect(await c.get('a', load)).toBe(2);
  });

  it('shares one load between concurrent callers and separates keys', async () => {
    const c = make(1000);
    expect(await Promise.all([c.get('a', load), c.get('a', load), c.get('b', load)])).toEqual([1, 1, 2]);
  });

  it('does not keep failures', async () => {
    const c = make(1000);
    await expect(c.get('a', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    expect(await c.get('a', load)).toBe(1);
  });

  it('is off with a zero time to live and bounded in size', async () => {
    const off = make(0);
    await off.get('a', load);
    expect(await off.get('a', load)).toBe(2);
    const small = make(1000, 1);
    await small.get('a', load);
    await small.get('b', load);
    expect(await small.get('a', load)).toBe(5);
  });
});
