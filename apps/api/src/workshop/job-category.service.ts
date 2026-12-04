import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CreateJobCategoryInput, UpdateJobCategoryInput } from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { conflict, forbidden, notFound } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import type { JobCategoryListDto } from './job-category.dto';
import { OPEN_STATUSES } from './lifecycle';

const unique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/**
 * Job categories: the kinds of work a company's job cards are grouped by. Reading:
 * workshop.job.read. Changing: workshop.job.manage for the whole company. Categories are
 * deactivated, never deleted.
 */
@Injectable()
export class JobCategoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  private async canManage(p: Principal, companyId: string) {
    const grants = await this.authz.grants(p.userId, companyId);
    return !!resolveScope(companyId, 'workshop.job.manage', grants)?.allBranches;
  }
  private async requireManage(p: Principal, companyId: string) {
    if (!(await this.canManage(p, companyId)))
      throw forbidden('Only workshop managers for the whole company change job categories');
  }

  /** Job counts are of the branches the caller sees. */
  async list(scope: CompanyScope, p: Principal): Promise<JobCategoryListDto> {
    const [rows, jobs] = await Promise.all([
      this.prisma.jobCategory.findMany({ where: { companyId: scope.companyId }, orderBy: { name: 'asc' } }),
      this.prisma.jobCard.groupBy({
        by: ['categoryId', 'status'],
        where: {
          companyId: scope.companyId,
          ...(scope.allBranches ? {} : { branchId: { in: scope.branchIds } }),
        },
        _count: { _all: true },
      }),
    ]);
    const counts = (categoryId: string | null) => {
      const mine = jobs.filter((j) => j.categoryId === categoryId);
      const sum = (xs: typeof mine) => xs.reduce((n, j) => n + j._count._all, 0);
      return {
        openCount: sum(mine.filter((j) => (OPEN_STATUSES as readonly string[]).includes(j.status))),
        totalCount: sum(mine),
      };
    };
    return {
      categories: rows.map((c) => ({
        id: c.id,
        name: c.name,
        nameAr: c.nameAr,
        active: c.active,
        version: c.version,
        ...counts(c.id),
      })),
      uncategorised: counts(null),
      canManage: await this.canManage(p, scope.companyId),
    };
  }

  async create(scope: CompanyScope, p: Principal, input: CreateJobCategoryInput, ctx: AuditContext) {
    await this.requireManage(p, scope.companyId);
    try {
      await this.prisma.$transaction(async (tx) => {
        const c = await tx.jobCategory.create({ data: { companyId: scope.companyId, ...input } });
        await writeAudit(tx, ctx, {
          action: 'workshop.job_category.create',
          entityType: 'job_category',
          entityId: c.id,
          companyId: scope.companyId,
          after: input,
        });
      });
    } catch (e) {
      if (unique(e)) throw conflict(`Category ${input.name} already exists`);
      throw e;
    }
    return this.list(scope, p);
  }

  async update(
    scope: CompanyScope,
    p: Principal,
    categoryId: string,
    input: UpdateJobCategoryInput,
    ctx: AuditContext,
  ) {
    await this.requireManage(p, scope.companyId);
    try {
      await this.prisma.$transaction(async (tx) => {
        const where = { id: categoryId, companyId: scope.companyId };
        const before = await tx.jobCategory.findFirst({ where });
        if (!before) throw notFound('Category');
        const n = await tx.jobCategory.updateMany({
          where: { ...where, version: input.version },
          data: {
            name: input.name,
            nameAr: input.nameAr,
            active: input.active,
            version: { increment: 1 },
          },
        });
        if (n.count === 0) throw conflict('This category was changed by someone else; reload and try again');
        await writeAudit(tx, ctx, {
          action: 'workshop.job_category.update',
          entityType: 'job_category',
          entityId: categoryId,
          companyId: scope.companyId,
          before: { name: before.name, nameAr: before.nameAr, active: before.active },
          after: input,
        });
      });
    } catch (e) {
      if (unique(e)) throw conflict(`Category ${input.name} already exists`);
      throw e;
    }
    return this.list(scope, p);
  }
}
