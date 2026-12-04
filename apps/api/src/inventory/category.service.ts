import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CreatePartCategoryInput, UpdatePartCategoryInput } from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { conflict, forbidden, notFound } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import type { PartCategoryListDto } from './inventory.dto';

const unique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/**
 * Part categories: a company's grouping of its catalogue. Reading: inventory.read. Changing:
 * inventory.manage for the whole company, like the catalogue itself. Categories are deactivated,
 * never deleted.
 */
@Injectable()
export class CategoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  private async canManage(p: Principal, companyId: string) {
    const grants = await this.authz.grants(p.userId, companyId);
    return !!resolveScope(companyId, 'inventory.manage', grants)?.allBranches;
  }
  private async requireManage(p: Principal, companyId: string) {
    if (!(await this.canManage(p, companyId)))
      throw forbidden('Only stock managers for the whole company change part categories');
  }

  /** Parts and stock value per category, in the branches the caller sees. */
  private stockByCategory(scope: CompanyScope) {
    const branches = scope.allBranches
      ? Prisma.empty
      : Prisma.sql`AND s.branch_id = ANY(${scope.branchIds}::uuid[])`;
    return this.prisma.$queryRaw<
      { category_id: string | null; parts: number; held: number; value: Prisma.Decimal }[]
    >`
      SELECT p.category_id,
             count(DISTINCT p.id)::int AS parts,
             count(DISTINCT p.id) FILTER (WHERE s.on_hand > 0)::int AS held,
             coalesce(sum(s.value), 0) AS value
        FROM inventory.part p
        LEFT JOIN inventory.stock s ON s.company_id = p.company_id AND s.part_id = p.id ${branches}
       WHERE p.company_id = ${scope.companyId}::uuid
       GROUP BY p.category_id`;
  }

  async list(scope: CompanyScope, p: Principal): Promise<PartCategoryListDto> {
    const [rows, stock, company] = await Promise.all([
      this.prisma.partCategory.findMany({
        where: { companyId: scope.companyId },
        orderBy: { name: 'asc' },
      }),
      this.stockByCategory(scope),
      this.prisma.company.findUniqueOrThrow({ where: { id: scope.companyId } }),
    ]);
    const total = stock.reduce((s, r) => s.plus(r.value), new Prisma.Decimal(0));
    const figures = (categoryId: string | null) => {
      const r = stock.find((x) => x.category_id === categoryId);
      const value = new Prisma.Decimal(r?.value ?? 0);
      return {
        partCount: r?.parts ?? 0,
        inStockCount: r?.held ?? 0,
        stockValue: value.toFixed(2),
        sharePct: total.greaterThan(0) ? value.times(100).dividedBy(total).toFixed(1) : '0.0',
      };
    };
    return {
      categories: rows.map((c) => ({
        id: c.id,
        name: c.name,
        nameAr: c.nameAr,
        active: c.active,
        version: c.version,
        ...figures(c.id),
      })),
      uncategorised: figures(null),
      totalValue: total.toFixed(2),
      currency: company.baseCurrency,
      canManage: await this.canManage(p, scope.companyId),
    };
  }

  async create(scope: CompanyScope, p: Principal, input: CreatePartCategoryInput, ctx: AuditContext) {
    await this.requireManage(p, scope.companyId);
    try {
      await this.prisma.$transaction(async (tx) => {
        const c = await tx.partCategory.create({ data: { companyId: scope.companyId, ...input } });
        await writeAudit(tx, ctx, {
          action: 'inventory.category.create',
          entityType: 'part_category',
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
    input: UpdatePartCategoryInput,
    ctx: AuditContext,
  ) {
    await this.requireManage(p, scope.companyId);
    try {
      await this.prisma.$transaction(async (tx) => {
        const where = { id: categoryId, companyId: scope.companyId };
        const before = await tx.partCategory.findFirst({ where });
        if (!before) throw notFound('Category');
        const n = await tx.partCategory.updateMany({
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
          action: 'inventory.category.update',
          entityType: 'part_category',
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
