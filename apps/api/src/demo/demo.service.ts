import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PERMISSION_GROUPS } from '@erp/validation';
import { DomainError, forbidden } from '../common/errors';
import { API_ENV, type ApiEnv } from '../config/env';
import { BUILTIN_ISSUER } from '../identity/tokens';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit } from '../platform/audit';
import { isDemoAccount, signDemoToken } from './demo-token';
import type { DemoSessionDto, DemoUsersDto } from './demo.dto';

const withRoles = {
  roleAssignments: {
    where: { company: { status: 'active' } },
    include: { role: true, company: true, branch: true },
    orderBy: [{ companyId: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.UserInclude;

type DemoCandidate = Prisma.UserGetPayload<{ include: typeof withRoles }>;

/**
 * Demo mode: lists the existing users named in DEMO_USER_EMAILS and signs one of them in. It reads
 * users and roles, writes only an audit event, and never touches credentials.
 */
@Injectable()
export class DemoService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  private requireEnabled(): void {
    if (!this.env.ENABLE_DEMO_MODE)
      throw new DomainError(HttpStatus.NOT_FOUND, 'Demo mode is not enabled on this server');
  }

  /** Active, listed users; a disabled built-in sign-in account rules a user out too. */
  private async candidates(where: Prisma.UserWhereInput = {}): Promise<DemoCandidate[]> {
    if (!this.env.DEMO_USER_EMAILS.length) return [];
    const users = await this.prisma.user.findMany({
      where: {
        ...where,
        status: 'active',
        OR: this.env.DEMO_USER_EMAILS.map((email) => ({ email: { equals: email, mode: 'insensitive' } })),
      },
      include: withRoles,
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
    });
    const builtin = users.filter((u) => u.oidcIssuer === BUILTIN_ISSUER).map((u) => u.oidcSubject);
    const disabled = new Set(
      (
        await this.prisma.credential.findMany({
          where: { enabled: false, subject: { in: builtin } },
          select: { subject: true },
        })
      ).map((c) => c.subject),
    );
    return users.filter(
      (u) => isDemoAccount(this.env, u) && !(u.oidcIssuer === BUILTIN_ISSUER && disabled.has(u.oidcSubject)),
    );
  }

  async list(): Promise<DemoUsersDto> {
    this.requireEnabled();
    const users = await this.candidates();
    return {
      users: users.map((u) => {
        const held = new Set<string>(u.roleAssignments.flatMap((a) => a.role.permissions));
        return {
          id: u.id,
          displayName: u.displayName,
          isPlatformAdmin: u.isPlatformAdmin,
          roles: u.roleAssignments.map((a) => ({
            name: a.role.name,
            nameAr: a.role.nameAr,
            companyName: a.company.legalName,
            companyNameAr: a.company.legalNameAr,
            branchName: a.branch?.name ?? null,
            branchNameAr: a.branch?.nameAr ?? null,
          })),
          areas: PERMISSION_GROUPS.filter((g) => g.permissions.some((p) => held.has(p))).map((g) => g.id),
        };
      }),
    };
  }

  async signIn(userId: string, requestId?: string): Promise<DemoSessionDto> {
    this.requireEnabled();
    const [user] = await this.candidates({ id: userId });
    // One answer for unknown, inactive and unlisted users.
    if (!user) throw forbidden('This account is not available for demo sign-in');
    await this.prisma.$transaction((tx) =>
      writeAudit(
        tx,
        { actorUserId: user.id, requestId },
        { action: 'iam.demo.sign-in', entityType: 'user', entityId: user.id },
      ),
    );
    return {
      accessToken: await signDemoToken(this.env, user.id),
      expiresIn: this.env.DEMO_SESSION_MINUTES * 60,
      subject: user.id,
      companyIds: [...new Set(user.roleAssignments.map((a) => a.companyId))],
      locale: user.locale === 'ar' ? 'ar' : 'en',
    };
  }
}
