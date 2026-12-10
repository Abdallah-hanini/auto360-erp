import { rateLimit, sharedRateLimit } from './rate-limit';

function call(
  mw: ReturnType<typeof rateLimit>,
  headers: Record<string, string>,
  path = '/api/v1/x',
  ip = '10.0.0.1',
) {
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: '',
    setHeader(k: string, v: string) {
      this.headers[k] = v;
    },
    status(c: number) {
      this.statusCode = c;
      return this;
    },
    type() {
      return this;
    },
    send(b: string) {
      this.body = b;
      return this;
    },
  };
  let passed = false;
  mw({ path, headers, ip } as never, res as never, () => (passed = true));
  return { passed, res };
}

describe('rateLimit', () => {
  let t = 0;
  const mw = () =>
    rateLimit({ perToken: 3, perAddress: 2, exempt: (p) => p.startsWith('/api/v1/health/'), now: () => t });

  it('limits each token separately, answers 429 with Retry-After, and resets after a minute', () => {
    t = 1_000;
    const m = mw();
    for (let i = 0; i < 3; i++) expect(call(m, { authorization: 'Bearer a' }).passed).toBe(true);
    const over = call(m, { authorization: 'Bearer a' });
    expect(over.passed).toBe(false);
    expect(over.res.statusCode).toBe(429);
    expect(over.res.headers['Retry-After']).toBe('60');
    expect(JSON.parse(over.res.body)).toMatchObject({ status: 429, title: 'Too many requests' });
    expect(call(m, { authorization: 'Bearer b' }).passed).toBe(true); // another person is not affected
    t = 61_000;
    expect(call(m, { authorization: 'Bearer a' }).passed).toBe(true);
  });

  it('limits calls without a token per address; health checks are never limited', () => {
    t = 0;
    const m = mw();
    expect(call(m, {}).passed && call(m, {}).passed).toBe(true);
    expect(call(m, {}).passed).toBe(false);
    expect(call(m, {}, '/api/v1/x', '10.0.0.2').passed).toBe(true);
    for (let i = 0; i < 10; i++) expect(call(m, {}, '/api/v1/health/ready').passed).toBe(true);
  });
});

describe('sharedRateLimit', () => {
  const run = async (mw: ReturnType<typeof sharedRateLimit>, headers: Record<string, string>) => {
    const res = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      body: '',
      setHeader(k: string, v: string) {
        this.headers[k] = v;
      },
      status(c: number) {
        this.statusCode = c;
        return this;
      },
      type() {
        return this;
      },
      send(b: string) {
        this.body = b;
        return this;
      },
    };
    let passed = false;
    await new Promise<void>((done) => {
      mw({ path: '/api/v1/x', headers, ip: '10.0.0.1' } as never, res as never, () => {
        passed = true;
        done();
      });
      setTimeout(done, 20);
    });
    return { passed, res };
  };

  it('counts in the shared store per clock minute and refuses over the limit', async () => {
    const counts = new Map<string, number>();
    const seen: number[] = [];
    const mw = sharedRateLimit({
      perToken: 2,
      perAddress: 1,
      exempt: () => false,
      now: () => 125_000,
      count: async (key, start) => {
        seen.push(start);
        const n = (counts.get(key + start) ?? 0) + 1;
        counts.set(key + start, n);
        return n;
      },
    });
    expect((await run(mw, { authorization: 'Bearer a' })).passed).toBe(true);
    expect((await run(mw, { authorization: 'Bearer a' })).passed).toBe(true);
    const over = await run(mw, { authorization: 'Bearer a' });
    expect(over.passed).toBe(false);
    expect(over.res.statusCode).toBe(429);
    expect(over.res.headers['Retry-After']).toBe('55');
    expect(new Set(seen)).toEqual(new Set([120_000]));
  });

  it('lets the request through and reports when the store fails', async () => {
    const errors: unknown[] = [];
    const mw = sharedRateLimit({
      perToken: 1,
      perAddress: 1,
      exempt: () => false,
      count: () => Promise.reject(new Error('database down')),
      onError: (e) => errors.push(e),
    });
    expect((await run(mw, {})).passed).toBe(true);
    expect(errors).toHaveLength(1);
  });
});
