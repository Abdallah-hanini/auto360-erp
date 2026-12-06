import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  WASH_VEHICLE_CLASSES,
  type CreateWashServiceInput,
  type CreateWashStationInput,
  type UpdateWashServiceInput,
  type UpdateWashStationInput,
  type WashSettingInput,
} from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { conflict, forbidden, notFound, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import type { WashServiceListDto } from './carwash.dto';
import { ON_STATION } from './lifecycle';

const duplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const changed = (what: string) => conflict(`This ${what} was changed by someone else; reload and try again`);

/**
 * What the car wash sells and where it works: services with a price per vehicle class (company
 * wide), wash stations and the quality check rule (per branch).
 */
@Injectable()
export class WashSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  private async canManageCatalog(p: Principal, companyId: string) {
    const grants = await this.authz.grants(p.userId, companyId);
    return !!resolveScope(companyId, 'carwash.setup.manage', grants)?.allBranches;
  }
  private async requireCatalog(p: Principal, companyId: string) {
    if (!(await this.canManageCatalog(p, companyId)))
      throw forbidden('Only car wash managers for the whole company change services and prices');
  }

  async list(scope: CompanyScope, p: Principal): Promise<WashServiceListDto> {
    const [company, rows] = await Promise.all([
      this.prisma.company.findUniqueOrThrow({ where: { id: scope.companyId } }),
      this.prisma.washService.findMany({
        where: { companyId: scope.companyId },
        include: { prices: true, includes: true },
        orderBy: [{ kind: 'desc' }, { name: 'asc' }],
      }),
    ]);
    return {
      currency: company.baseCurrency,
      canManage: await this.canManageCatalog(p, scope.companyId),
      services: rows.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        nameAr: s.nameAr,
        kind: s.kind,
        durationMinutes: s.durationMinutes,
        sheetRow: s.sheetRow,
        active: s.active,
        version: s.version,
        prices: WASH_VEHICLE_CLASSES.flatMap((c) => {
          const found = s.prices.find((x) => x.vehicleClass === c);
          return found ? [{ vehicleClass: c, price: found.price.toFixed(2) }] : [];
        }),
        includes: s.includes.map((i) => i.serviceId),
      })),
    };
  }

  private async checkIncludes(
    tx: Prisma.TransactionClient,
    companyId: string,
    kind: string,
    includes: string[],
  ) {
    if (!includes.length) return;
    if (kind !== 'package') throw unprocessable('Only a package holds other services');
    const n = await tx.washService.count({
      where: { companyId, id: { in: includes }, kind: { not: 'package' } },
    });
    if (n !== includes.length) throw unprocessable('A package holds washes and add-ons of this company');
  }

  async create(scope: CompanyScope, p: Principal, input: CreateWashServiceInput, ctx: AuditContext) {
    await this.requireCatalog(p, scope.companyId);
    const { prices, includes, ...data } = input;
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.checkIncludes(tx, scope.companyId, input.kind, includes);
        const s = await tx.washService.create({ data: { companyId: scope.companyId, ...data } });
        await tx.washServicePrice.createMany({
          data: prices.map((x) => ({ ...x, companyId: scope.companyId, serviceId: s.id })),
        });
        await tx.washPackageItem.createMany({
          data: includes.map((serviceId) => ({ companyId: scope.companyId, packageId: s.id, serviceId })),
        });
        await writeAudit(tx, ctx, {
          action: 'carwash.service.create',
          entityType: 'wash_service',
          entityId: s.id,
          companyId: scope.companyId,
          after: input,
        });
      });
    } catch (e) {
      if (duplicate(e)) throw conflict(`A service with code ${input.code} already exists`);
      throw e;
    }
    return this.list(scope, p);
  }

  async update(
    scope: CompanyScope,
    p: Principal,
    serviceId: string,
    input: UpdateWashServiceInput,
    ctx: AuditContext,
  ) {
    await this.requireCatalog(p, scope.companyId);
    const before = await this.prisma.washService.findFirst({
      where: { id: serviceId, companyId: scope.companyId },
      include: { prices: true, includes: true },
    });
    if (!before) throw notFound('Service');
    const { version, prices, includes, ...data } = input;
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.washService.updateMany({
        where: { id: serviceId, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (n.count === 0) throw changed('service');
      await this.checkIncludes(tx, scope.companyId, before.kind, includes);
      await tx.washServicePrice.deleteMany({ where: { serviceId } });
      await tx.washServicePrice.createMany({
        data: prices.map((x) => ({ ...x, companyId: scope.companyId, serviceId })),
      });
      await tx.washPackageItem.deleteMany({ where: { packageId: serviceId } });
      await tx.washPackageItem.createMany({
        data: includes.map((id) => ({ companyId: scope.companyId, packageId: serviceId, serviceId: id })),
      });
      await writeAudit(tx, ctx, {
        action: 'carwash.service.update',
        entityType: 'wash_service',
        entityId: serviceId,
        companyId: scope.companyId,
        before: {
          name: before.name,
          active: before.active,
          prices: before.prices.map((x) => ({ vehicleClass: x.vehicleClass, price: x.price.toFixed(2) })),
          includes: before.includes.map((i) => i.serviceId),
        },
        after: input,
      });
    });
    return this.list(scope, p);
  }

  /** Refuses unless the caller sees the branch and may set it up. */
  private async setupBranch(scope: CompanyScope, p: Principal, branchId: string) {
    if (!scope.allBranches && !scope.branchIds.includes(branchId)) throw notFound('Branch');
    const b = await this.prisma.branch.findUnique({
      where: { companyId_id: { companyId: scope.companyId, id: branchId } },
    });
    if (!b) throw notFound('Branch');
    const grants = await this.authz.grants(p.userId, scope.companyId);
    const s = resolveScope(scope.companyId, 'carwash.setup.manage', grants);
    if (!s || (!s.allBranches && !s.branchIds.includes(branchId)))
      throw forbidden('Only car wash managers set up this branch');
  }

  async createStation(
    scope: CompanyScope,
    p: Principal,
    branchId: string,
    input: CreateWashStationInput,
    ctx: AuditContext,
  ) {
    await this.setupBranch(scope, p, branchId);
    try {
      await this.prisma.$transaction(async (tx) => {
        const b = await tx.bay.create({
          data: { companyId: scope.companyId, branchId, kind: 'wash', ...input },
        });
        await writeAudit(tx, ctx, {
          action: 'carwash.station.create',
          entityType: 'bay',
          entityId: b.id,
          companyId: scope.companyId,
          branchId,
          after: input,
        });
      });
    } catch (e) {
      if (duplicate(e))
        throw conflict(`Code ${input.code} is already used by a bay or station at this branch`);
      throw e;
    }
  }

  /** Returns the station's branch. */
  async updateStation(
    scope: CompanyScope,
    p: Principal,
    stationId: string,
    input: UpdateWashStationInput,
    ctx: AuditContext,
  ): Promise<string> {
    const bay = await this.prisma.bay.findFirst({
      where: { id: stationId, companyId: scope.companyId, kind: 'wash' },
    });
    if (!bay) throw notFound('Station');
    await this.setupBranch(scope, p, bay.branchId);
    await this.prisma.$transaction(async (tx) => {
      // The update locks the station first, so no car can be given to it while we look.
      const n = await tx.bay.updateMany({
        where: { id: stationId, version: input.version },
        data: { name: input.name, version: { increment: 1 } },
      });
      if (n.count === 0) throw changed('station');
      if (!input.active) {
        const busy = await tx.washOrder.findFirst({
          where: { stationId, status: { in: [...ON_STATION] } },
          select: { number: true },
        });
        if (busy) throw conflict(`Station ${bay.code} has ${busy.number} on it; move the car first`);
      }
      await tx.bay.update({ where: { id: stationId }, data: { active: input.active } });
      await writeAudit(tx, ctx, {
        action: 'carwash.station.update',
        entityType: 'bay',
        entityId: stationId,
        companyId: scope.companyId,
        branchId: bay.branchId,
        before: { name: bay.name, active: bay.active },
        after: { name: input.name, active: input.active },
      });
    });
    return bay.branchId;
  }

  async saveSetting(
    scope: CompanyScope,
    p: Principal,
    branchId: string,
    input: WashSettingInput,
    ctx: AuditContext,
  ) {
    await this.setupBranch(scope, p, branchId);
    try {
      await this.prisma.$transaction(async (tx) => {
        if (input.version === 0) {
          await tx.washBranchSetting.create({
            data: { companyId: scope.companyId, branchId, qcMode: input.qcMode },
          });
        } else {
          const n = await tx.washBranchSetting.updateMany({
            where: { branchId, version: input.version },
            data: { qcMode: input.qcMode, version: { increment: 1 } },
          });
          if (n.count === 0) throw changed('setting');
        }
        await writeAudit(tx, ctx, {
          action: 'carwash.setting.update',
          entityType: 'branch',
          entityId: branchId,
          companyId: scope.companyId,
          branchId,
          after: { qcMode: input.qcMode },
        });
      });
    } catch (e) {
      if (duplicate(e)) throw changed('setting');
      throw e;
    }
  }
}
