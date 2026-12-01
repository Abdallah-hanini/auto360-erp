import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../infra/prisma.service';
import {
  ProvisioningConflict,
  type IdentityProvisioner,
  type NewIdentity,
} from '../iam/identity-provisioner';
import { hashPassword } from './crypto';
import { BUILTIN_ISSUER } from './tokens';

/** Staff sign-in accounts kept by the API itself (AUTH_MODE=builtin). */
export class BuiltInProvisioner implements IdentityProvisioner {
  readonly issuer = BUILTIN_ISSUER;

  constructor(private readonly prisma: PrismaService) {}

  async createUser(i: NewIdentity): Promise<string> {
    const subject = randomUUID();
    const taken = await this.prisma.credential.findFirst({
      where: {
        OR: [{ username: i.username.toLowerCase() }, { email: { equals: i.email, mode: 'insensitive' } }],
      },
      select: { subject: true },
    });
    if (taken) throw new ProvisioningConflict();
    try {
      await this.prisma.credential.create({
        data: {
          subject,
          username: i.username.toLowerCase(),
          email: i.email,
          firstName: i.firstName,
          lastName: i.lastName,
          locale: i.locale,
          mustChangePassword: i.requiredActions.includes('UPDATE_PASSWORD'),
          totpRequired: i.requiredActions.includes('CONFIGURE_TOTP'),
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ProvisioningConflict();
      throw e;
    }
    return subject;
  }

  /** Also unlocks the account; the caller ends its sessions (logoutSessions). */
  async setTemporaryPassword(subject: string, password: string): Promise<void> {
    const passwordHash = await hashPassword(password);
    await this.prisma.credential.update({
      where: { subject },
      data: {
        passwordHash,
        mustChangePassword: true,
        failedAttempts: 0,
        lockedUntil: null,
        version: { increment: 1 },
      },
    });
  }

  async setEnabled(subject: string, enabled: boolean): Promise<void> {
    await this.prisma.credential.update({
      where: { subject },
      data: { enabled, version: { increment: 1 } },
    });
  }

  async logoutSessions(subject: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { subject, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async deleteUser(subject: string): Promise<void> {
    await this.prisma.credential.deleteMany({ where: { subject } });
  }
}
