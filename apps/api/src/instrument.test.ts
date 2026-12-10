import { errorTracking, flushErrors, reportError, scrub } from './instrument';

describe('error tracking', () => {
  it('is off without SENTRY_DSN, and reporting then does nothing', async () => {
    expect(process.env.SENTRY_DSN).toBeUndefined();
    expect(errorTracking).toBe(false);
    expect(() => reportError(new Error('x'), 'req-1')).not.toThrow();
    await expect(flushErrors()).resolves.toBeUndefined();
  });

  it('strips request and user details from every event', () => {
    const event = { message: 'boom', request: { headers: { cookie: 'secret' } }, user: { email: 'a@b.c' } };
    expect(scrub(event)).toEqual({ message: 'boom' });
  });
});
