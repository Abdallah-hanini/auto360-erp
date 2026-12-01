import {
  base32Decode,
  base32Encode,
  decryptSecret,
  deriveKeys,
  DUMMY_HASH,
  encryptSecret,
  hashPassword,
  newTotpSecret,
  totpAt,
  verifyPassword,
  verifyTotp,
} from './crypto';

describe('passwords', () => {
  it('hash with a random salt, verify, and reject a wrong password or the dummy hash', async () => {
    const a = await hashPassword('correct horse battery');
    const b = await hashPassword('correct horse battery');
    expect(a).not.toBe(b);
    expect(a.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(await verifyPassword('correct horse battery', a)).toBe(true);
    expect(await verifyPassword('correct horse batterz', a)).toBe(false);
    expect(await verifyPassword('anything', DUMMY_HASH)).toBe(false);
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
  });
});

describe('TOTP (RFC 6238 test vector)', () => {
  // RFC 6238 appendix B: secret "12345678901234567890", SHA-1, 8 digits → last 6 digits here.
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('matches the RFC values', () => {
    expect(totpAt(secret, Math.floor(59 / 30))).toBe('287082');
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(totpAt(secret, Math.floor(1234567890 / 30))).toBe('005924');
  });
  it('accepts ±1 step, refuses other steps, non-digits and reuse', () => {
    const now = 1_234_567_890_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(secret, totpAt(secret, step), now, null)).toBe(step);
    expect(verifyTotp(secret, totpAt(secret, step - 1), now, null)).toBe(step - 1);
    expect(verifyTotp(secret, totpAt(secret, step + 2), now, null)).toBeNull();
    expect(verifyTotp(secret, 'abcdef', now, null)).toBeNull();
    expect(verifyTotp(secret, totpAt(secret, step), now, step)).toBeNull(); // replay
  });
  it('base32 round-trips and new secrets are 160 bits', () => {
    const buf = Buffer.from([0, 1, 2, 250, 255, 7, 9]);
    expect(base32Decode(base32Encode(buf))).toEqual(buf);
    expect(base32Decode(newTotpSecret())).toHaveLength(20);
  });
});

describe('keys and secret encryption', () => {
  it('derives stable, separate keys; encrypts with authentication', () => {
    const k = deriveKeys('a'.repeat(40));
    expect(Buffer.from(k.signing)).toEqual(Buffer.from(deriveKeys('a'.repeat(40)).signing));
    expect(Buffer.from(k.signing)).not.toEqual(k.encryption);
    const sealed = encryptSecret('JBSWY3DPEHPK3PXP', k.encryption);
    expect(decryptSecret(sealed, k.encryption)).toBe('JBSWY3DPEHPK3PXP');
    const tampered = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'B' : 'A') + sealed.slice(-1);
    expect(() => decryptSecret(tampered, k.encryption)).toThrow();
    expect(() => decryptSecret(sealed, deriveKeys('b'.repeat(40)).encryption)).toThrow();
  });
});
