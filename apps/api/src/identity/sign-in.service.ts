import { HttpStatus, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import type { Credential, Prisma } from '@prisma/client';
import {
  passwordProblems,
  type CodeInput,
  type LoginInput,
  type NewPasswordInput,
  type SetupInput,
} from '@erp/validation';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { API_ENV, type ApiEnv } from '../config/env';
import { DomainError, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { generateTemporaryPassword } from '../iam/identity-provisioner';
import { writeAudit, type AuditContext } from '../platform/audit';
import {
  decryptSecret,
  deriveKeys,
  DUMMY_HASH,
  encryptSecret,
  hashOpaqueToken,
  hashPassword,
  newOpaqueToken,
  newTotpSecret,
  otpauthUrl,
  verifyPassword,
  verifyTotp,
  type AuthKeys,
} from './crypto';
import type { SignInStepDto, TotpSetupDto } from './sign-in.dto';
import {
  ACCESS_TTL_S,
  BUILTIN_ISSUER,
  REFRESH_TTL_S,
  signAccessToken,
  signChallenge,
  verifyChallenge,
  type NextStep,
} from './tokens';

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
const HISTORY = 3;
/** A refresh token presented again within this window is a lost race (two tabs), not theft. */
const REUSE_GRACE_MS = 10_000;

const INVALID = 'Invalid username or password';

/**
 * Built-in sign-in (AUTH_MODE=builtin): password → (change temporary password) → (enrol
 * authenticator) → authenticator code → tokens. Wrong passwords and codes count toward a lockout
 * (5 failures: 15 minutes). Answers never tell whether a username exists.
 */
@Injectable()
export class SignInService {
  private readonly logger = new Logger(SignInService.name);
  private readonly keys: AuthKeys | null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {
    this.keys = env.AUTH_MODE === 'builtin' && env.AUTH_SECRET ? deriveKeys(env.AUTH_SECRET) : null;
  }

  private requireKeys(): AuthKeys {
    if (!this.keys)
      throw new DomainError(HttpStatus.NOT_FOUND, 'Built-in sign-in is not enabled on this server');
    return this.keys;
  }

  // ── steps ────────────────────────────────────────────────────────────────

  async login(input: LoginInput): Promise<SignInStepDto> {
    const keys = this.requireKeys();
    const cred = await this.prisma.credential.findUnique({
      where: { username: input.username.toLowerCase() },
    });
    if (!cred) {
      await verifyPassword(input.password, DUMMY_HASH); // same timing as a real check
      throw new UnauthorizedException(INVALID);
    }
    if (!cred.enabled || this.locked(cred)) {
      await verifyPassword(input.password, DUMMY_HASH);
      throw new UnauthorizedException(INVALID);
    }
    const ok = !!cred.passwordHash && (await verifyPassword(input.password, cred.passwordHash));
    if (!ok) {
      await this.recordFailure(cred.subject);
      throw new UnauthorizedException(INVALID);
    }
    await this.prisma.credential.update({
      where: { subject: cred.subject },
      data: { failedAttempts: 0, lockedUntil: null },
    });
    return this.nextStep(keys, cred);
  }

  async changePassword(input: NewPasswordInput): Promise<SignInStepDto> {
    const keys = this.requireKeys();
    const cred = await this.fromChallenge(keys, input.challenge, 'change_password');
    const problems = passwordProblems(input.newPassword, cred);
    if (problems.length) throw unprocessable(`The new password is not acceptable: ${problems.join(', ')}`);
    for (const old of [cred.passwordHash, ...cred.passwordHistory]) {
      if (old && (await verifyPassword(input.newPassword, old)))
        throw unprocessable('The new password is not acceptable: recently_used');
    }
    const newHash = await hashPassword(input.newPassword);
    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.credential.updateMany({
        where: { subject: cred.subject, version: cred.version },
        data: {
          passwordHash: newHash,
          passwordHistory: (cred.passwordHash ? [cred.passwordHash, ...cred.passwordHistory] : []).slice(
            0,
            HISTORY,
          ),
          mustChangePassword: false,
          version: { increment: 1 },
        },
      });
      if (res.count !== 1) throw this.expired();
      await this.audit(tx, cred.subject, 'iam.sign-in.password-changed');
      return tx.credential.findUniqueOrThrow({ where: { subject: cred.subject } });
    });
    return this.nextStep(keys, updated);
  }

  /** A new authenticator secret for the person to add to their app; confirmed by the next code. */
  async startTotpEnrolment(challenge: string): Promise<TotpSetupDto> {
    const keys = this.requireKeys();
    const cred = await this.fromChallenge(keys, challenge, 'enrol_totp');
    const secret = newTotpSecret();
    const res = await this.prisma.credential.updateMany({
      where: { subject: cred.subject, version: cred.version },
      data: { totpPendingEnc: encryptSecret(secret, keys.encryption), version: { increment: 1 } },
    });
    if (res.count !== 1) throw this.expired();
    return {
      secret,
      otpauthUrl: otpauthUrl(secret, cred.username),
      challenge: await signChallenge(keys.signing, cred.subject, 'enrol_totp', cred.version + 1),
    };
  }

  async verifyCode(input: CodeInput): Promise<SignInStepDto> {
    const keys = this.requireKeys();
    const claim = await verifyChallenge(keys.signing, input.challenge);
    if (!claim || (claim.next !== 'totp' && claim.next !== 'enrol_totp')) throw this.expired();
    const cred = await this.fromChallenge(keys, input.challenge, claim.next);
    const enrolling = claim.next === 'enrol_totp';
    const sealed = enrolling ? cred.totpPendingEnc : cred.totpSecretEnc;
    if (!sealed) throw this.expired();
    const lastStep = cred.totpLastStep === null ? null : Number(cred.totpLastStep);
    const step = verifyTotp(decryptSecret(sealed, keys.encryption), input.code, Date.now(), lastStep);
    if (step === null) {
      await this.recordFailure(cred.subject);
      throw new UnauthorizedException('The code is not correct');
    }
    // Conditional on the version: of two concurrent submissions of one code, only one wins.
    const won = await this.prisma.$transaction(async (tx) => {
      const res = await tx.credential.updateMany({
        where: { subject: cred.subject, version: cred.version },
        data: {
          totpLastStep: BigInt(step),
          failedAttempts: 0,
          lockedUntil: null,
          version: { increment: 1 },
          ...(enrolling ? { totpSecretEnc: sealed, totpPendingEnc: null } : {}),
        },
      });
      if (res.count === 1 && enrolling)
        await this.audit(tx, cred.subject, 'iam.sign-in.authenticator-enrolled');
      return res.count === 1;
    });
    if (!won) throw new UnauthorizedException('The code is not correct');
    return this.done(keys, cred);
  }

  // ── sessions ─────────────────────────────────────────────────────────────

  async refresh(refreshToken: string): Promise<SignInStepDto> {
    const keys = this.requireKeys();
    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash: hashOpaqueToken(refreshToken) },
      include: { credential: true },
    });
    const now = new Date();
    if (!session || session.revokedAt || session.expiresAt <= now || !session.credential.enabled)
      throw this.sessionEnded();
    const claimed = await this.prisma.authSession.updateMany({
      where: { id: session.id, rotatedAt: null, revokedAt: null },
      data: { rotatedAt: now },
    });
    if (claimed.count !== 1) {
      const rotatedAt = session.rotatedAt ?? now;
      if (now.getTime() - rotatedAt.getTime() > REUSE_GRACE_MS) {
        // An old refresh token came back: it may have been stolen. End every sign-in of the person.
        await this.revokeAll(session.subject);
        this.logger.warn(`refresh token reuse: all sessions of ${session.subject} ended`);
      }
      throw this.sessionEnded();
    }
    return this.issue(keys, session.credential, session.familyId, session.expiresAt);
  }

  async logout(refreshToken: string): Promise<void> {
    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash: hashOpaqueToken(refreshToken) },
    });
    if (!session) return;
    await this.prisma.authSession.updateMany({
      where: { familyId: session.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAll(subject: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { subject, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // ── first owner ──────────────────────────────────────────────────────────

  /**
   * Creates the first platform administrator of a new cloud installation. Needs the server's
   * AUTH_SETUP_TOKEN and works only while no platform administrator exists.
   */
  async setup(
    input: SetupInput,
    ctx: AuditContext,
  ): Promise<{ username: string; temporaryPassword: string }> {
    this.requireKeys();
    const expected = this.env.AUTH_SETUP_TOKEN;
    const a = Buffer.from(input.token);
    const b = Buffer.from(expected ?? '');
    if (!expected || a.length !== b.length || !timingSafeEqual(a, b))
      throw new DomainError(HttpStatus.FORBIDDEN, 'Setup is not available');
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('iam.builtin-setup'))`;
      if (await tx.user.count({ where: { isPlatformAdmin: true } }))
        throw new DomainError(HttpStatus.FORBIDDEN, 'Setup is not available');
      const subject = randomUUID();
      await tx.credential.create({
        data: {
          subject,
          username: input.username,
          email: input.email,
          firstName: input.firstName,
          lastName: input.lastName,
          passwordHash,
          mustChangePassword: true,
          totpRequired: true,
        },
      });
      const user = await tx.user.create({
        data: {
          oidcIssuer: BUILTIN_ISSUER,
          oidcSubject: subject,
          email: input.email,
          displayName: `${input.firstName} ${input.lastName}`,
          isPlatformAdmin: true,
        },
      });
      await writeAudit(tx, ctx, {
        action: 'iam.user.bootstrap-platform-admin',
        entityType: 'user',
        entityId: user.id,
        after: { email: user.email, username: input.username, temporaryPasswordIssued: true },
      });
    });
    return { username: input.username, temporaryPassword };
  }

  // ── helpers ──────────────────────────────────────────────────────────────

  private locked(cred: Credential): boolean {
    return !!cred.lockedUntil && cred.lockedUntil > new Date();
  }

  /** One atomic update: the fifth failure locks the account and starts the count again. */
  private async recordFailure(subject: string): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE iam.credential SET
        locked_until = CASE WHEN failed_attempts + 1 >= ${MAX_FAILURES}
                            THEN now() + make_interval(mins => ${LOCK_MINUTES}::int) ELSE locked_until END,
        failed_attempts = CASE WHEN failed_attempts + 1 >= ${MAX_FAILURES} THEN 0 ELSE failed_attempts + 1 END
      WHERE subject = ${subject}`;
  }

  private async fromChallenge(keys: AuthKeys, token: string, step: NextStep): Promise<Credential> {
    const claim = await verifyChallenge(keys.signing, token);
    if (!claim || claim.next !== step) throw this.expired();
    const cred = await this.prisma.credential.findUnique({ where: { subject: claim.subject } });
    if (!cred || cred.version !== claim.ver || !cred.enabled || this.locked(cred)) throw this.expired();
    return cred;
  }

  private async nextStep(keys: AuthKeys, cred: Credential): Promise<SignInStepDto> {
    const next: NextStep | null = cred.mustChangePassword
      ? 'change_password'
      : cred.totpSecretEnc
        ? 'totp'
        : cred.totpRequired
          ? 'enrol_totp'
          : null;
    if (!next) return this.done(keys, cred);
    return {
      status: next,
      challenge: await signChallenge(keys.signing, cred.subject, next, cred.version),
      locale: cred.locale === 'ar' ? 'ar' : 'en',
    };
  }

  private async done(keys: AuthKeys, cred: Credential): Promise<SignInStepDto> {
    const expiresAt = new Date(Date.now() + REFRESH_TTL_S * 1000);
    return this.issue(keys, cred, randomUUID(), expiresAt);
  }

  /** A new refresh token in the family; the sign-in itself never outlives its first expiry. */
  private async issue(
    keys: AuthKeys,
    cred: Credential,
    familyId: string,
    expiresAt: Date,
  ): Promise<SignInStepDto> {
    const refreshToken = newOpaqueToken();
    await this.prisma.authSession.create({
      data: { subject: cred.subject, familyId, tokenHash: hashOpaqueToken(refreshToken), expiresAt },
    });
    return {
      status: 'done',
      locale: cred.locale === 'ar' ? 'ar' : 'en',
      tokens: {
        accessToken: await signAccessToken(keys.signing, cred.subject, familyId),
        expiresIn: ACCESS_TTL_S,
        refreshToken,
        refreshExpiresIn: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
      },
    };
  }

  private async audit(tx: Prisma.TransactionClient, subject: string, action: string): Promise<void> {
    const user = await tx.user.findUnique({
      where: { oidcIssuer_oidcSubject: { oidcIssuer: BUILTIN_ISSUER, oidcSubject: subject } },
    });
    if (!user) return;
    await writeAudit(tx, { actorUserId: user.id }, { action, entityType: 'user', entityId: user.id });
  }

  private expired() {
    return new UnauthorizedException('This sign-in step has expired; start again');
  }
  private sessionEnded() {
    return new UnauthorizedException('The session has ended; sign in again');
  }
}
