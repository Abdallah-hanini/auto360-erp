import { withSilentPrompt } from '../src/auth';

describe('silent customer sign-in', () => {
  it('uses prompt=none while preserving the PKCE authorization request', () => {
    const authUrl = new URL(
      withSilentPrompt(
        'https://identity.example.test/authorize?client_id=erp-customer-mobile&prompt=login&state=state-1&code_challenge=challenge-1',
      ),
    );

    expect(authUrl.searchParams.get('prompt')).toBe('none');
    expect(authUrl.searchParams.get('client_id')).toBe('erp-customer-mobile');
    expect(authUrl.searchParams.get('state')).toBe('state-1');
    expect(authUrl.searchParams.get('code_challenge')).toBe('challenge-1');
  });
});
