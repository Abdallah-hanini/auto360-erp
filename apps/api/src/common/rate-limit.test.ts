import { rateLimit } from './rate-limit';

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
