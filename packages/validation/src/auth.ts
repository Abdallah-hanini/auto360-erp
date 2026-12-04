import { z } from 'zod';

/**
 * Built-in sign-in (cloud). Password rules match the former Keycloak realm policy: at least 12
 * characters, not the username or e-mail, not one of the last 3 passwords (checked by the API).
 */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

/** Message keys for what is wrong with a new password (empty = acceptable). */
export function passwordProblems(
  password: string,
  who: { username: string; email: string },
): ('too_short' | 'too_long' | 'contains_username' | 'contains_email')[] {
  const p = password.toLowerCase();
  const out: ('too_short' | 'too_long' | 'contains_username' | 'contains_email')[] = [];
  if (password.length < PASSWORD_MIN) out.push('too_short');
  if (password.length > PASSWORD_MAX) out.push('too_long');
  if (who.username && p.includes(who.username.toLowerCase())) out.push('contains_username');
  const local = who.email.split('@')[0]?.toLowerCase() ?? '';
  if (local.length >= 3 && p.includes(local)) out.push('contains_email');
  return out;
}

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(PASSWORD_MAX),
});
export type LoginInput = z.infer<typeof loginSchema>;

const challenge = z.string().min(20).max(2000);

export const newPasswordSchema = z.object({ challenge, newPassword: z.string().min(1).max(PASSWORD_MAX) });
export type NewPasswordInput = z.infer<typeof newPasswordSchema>;

export const codeSchema = z.object({
  challenge,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'the 6-digit code'),
});
export type CodeInput = z.infer<typeof codeSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });
export type RefreshInput = z.infer<typeof refreshSchema>;

export const setupSchema = z.object({
  token: z.string().min(24).max(200),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9._-]{2,49}$/, '3–50 letters, digits, . _ -'),
  email: z.string().trim().toLowerCase().email().max(200),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
});
export type SetupInput = z.infer<typeof setupSchema>;

/** Demo mode: which listed account to enter. */
export const demoLoginSchema = z.object({ userId: z.string().uuid() });
export type DemoLoginInput = z.infer<typeof demoLoginSchema>;
