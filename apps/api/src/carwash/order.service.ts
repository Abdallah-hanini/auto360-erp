import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  CreateWashOrderInput,
  WashActionInput,
  WashHistoryQuery,
  WashQcMode,
  WashStatus,
} from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { requestHash } from '../common/canonical-hash';
import { conflict, forbidden, notFound, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import { formatDocumentNumber, nextDocumentNumber } from '../platform/sequence';
import type {
  WashBoardDto,
  WashCardDto,
  WashHistoryDto,
  WashOrderDto,
  WashStaffDto,
  WashStationDto,
} from './carwash.dto';
import { WashOfferService } from './offer.service';
import { WashCommissionService } from './commission.service';
import {
  ACTION_STATUSES,
  ON_STATION,
  OPEN_WASH_STATUSES,
  washActions,
  type WashActor,
  type WashState,
} from './lifecycle';
import { WashMaterialsService } from './materials.service';

type Tx = Prisma.TransactionClient;

const include = {
  vehicle: { select: { plate: true, make: true, model: true } },
  customer: { select: { name: true, phone: true } },
  station: { select: { code: true, name: true } },
  staff: { select: { userId: true } },
  lines: { orderBy: { seq: 'asc' } },
  events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  discount: true,
  invoices: {
    where: { kind: 'invoice', credited: false },
    include: { payments: { select: { amount: true } } },
  },
} satisfies Prisma.WashOrderInclude;
type Row = Prisma.WashOrderGetPayload<{ include: typeof include }>;

const PAGE_SIZE = 50;

/** Paid in full, or discounted to nothing with the approval that needs (the database agrees). */
function cleared(o: Row, discountLimit: Prisma.Decimal): boolean {
  const invoice = o.invoices[0];
  if (invoice)
    return invoice.payments.reduce((owed, p) => owed.minus(p.amount), invoice.total).lessThanOrEqualTo(0);
  const d = o.discount;
  return !!d && d.pct.equals(100) && (!!d.approvedBy || discountLimit.greaterThanOrEqualTo(100));
}

const state = (o: Row, discountLimit: Prisma.Decimal): WashState => ({
  status: o.status as WashStatus,
  paused: o.paused,
  qcMode: o.qcMode as WashQcMode,
  staffIds: o.staff.map((s) => s.userId),
  finishedBy: [...o.events].reverse().find((e) => e.kind === 'finished')?.actorId ?? null,
  cleared: cleared(o, discountLimit),
});

/** Wash orders: taken at the counter, moved along by the washers, shown on the live board. */
@Injectable()
export class WashOrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
    private readonly materials: WashMaterialsService,
    private readonly commissions: WashCommissionService,
    private readonly offers: WashOfferService,
  ) {}

  private async actor(p: Principal, companyId: string, branchId: string): Promise<WashActor> {
    const grants = await this.authz.grants(p.userId, companyId);
    const can = (permission: string) => {
      const s = resolveScope(companyId, permission, grants);
      return !!s && (s.allBranches || s.branchIds.includes(branchId));
    };
    return {
      userId: p.userId,
      manage: can('carwash.order.manage'),
      work: can('carwash.order.work'),
      qc: can('carwash.order.qc'),
      setup: can('carwash.setup.manage'),
    };
  }

  private async discountLimit(db: Tx | PrismaService, companyId: string) {
    const s = await db.pricingSettings.findUnique({ where: { companyId } });
    return s?.managerDiscountLimitPct ?? new Prisma.Decimal(0);
  }

  private sees(scope: CompanyScope, branchId: string) {
    return scope.allBranches || scope.branchIds.includes(branchId);
  }

  private async load(db: Tx | PrismaService, scope: CompanyScope, id: string): Promise<Row> {
    const o = await db.washOrder.findFirst({ where: { id, companyId: scope.companyId }, include });
    if (!o || !this.sees(scope, o.branchId)) throw notFound('Wash order');
    return o;
  }

  /** Active people whose roles allow washing at this branch. */
  private async washers(
    db: Tx | PrismaService,
    companyId: string,
    branchId: string,
  ): Promise<WashStaffDto[]> {
    const rows = await db.roleAssignment.findMany({
      where: {
        companyId,
        OR: [{ branchId: null }, { branchId }],
        role: { permissions: { has: 'carwash.order.work' } },
        user: { status: 'active' },
      },
      select: { user: { select: { id: true, displayName: true } } },
    });
    const byId = new Map(rows.map((r) => [r.user.id, r.user.displayName]));
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }

  private async names(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, displayName: true },
    });
    return new Map(users.map((u) => [u.id, u.displayName]));
  }

  private card(o: Row, actor: WashActor, names: Map<string, string>, limit: Prisma.Decimal): WashCardDto {
    const s = state(o, limit);
    return {
      cleared: s.cleared,
      id: o.id,
      number: o.number,
      status: o.status,
      paused: o.paused,
      version: o.version,
      plate: o.vehicle.plate,
      vehicleName: `${o.vehicle.make} ${o.vehicle.model}`,
      customerName: o.customer.name,
      vehicleClass: o.vehicleClass,
      stationId: o.stationId,
      stationLabel: o.station ? `${o.station.code} · ${o.station.name}` : null,
      staffIds: o.staff.map((s) => s.userId),
      staffNames: o.staff.map((s) => names.get(s.userId) ?? '—').sort(),
      serviceNames: o.lines.map((l) => l.name),
      serviceNamesAr: o.lines.map((l) => l.nameAr ?? l.name),
      total: o.total.toFixed(2),
      currency: o.currency,
      createdAt: o.createdAt.toISOString(),
      startedAt: o.startedAt?.toISOString() ?? null,
      actions: washActions(s, actor),
    };
  }

  private async stations(
    db: Tx | PrismaService,
    companyId: string,
    branchId: string,
  ): Promise<WashStationDto[]> {
    const [bays, busy] = await Promise.all([
      db.bay.findMany({ where: { companyId, branchId, kind: 'wash' }, orderBy: { code: 'asc' } }),
      db.washOrder.findMany({
        where: { companyId, branchId, status: { in: [...ON_STATION] } },
        select: { stationId: true, number: true },
      }),
    ]);
    return bays.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      active: b.active,
      version: b.version,
      orderNumber: busy.find((o) => o.stationId === b.id)?.number ?? null,
    }));
  }

  private async branch(scope: CompanyScope, branchId: string) {
    if (!this.sees(scope, branchId)) throw notFound('Branch');
    const b = await this.prisma.branch.findUnique({
      where: { companyId_id: { companyId: scope.companyId, id: branchId } },
    });
    if (!b) throw notFound('Branch');
  }

  async board(scope: CompanyScope, p: Principal, branchId: string): Promise<WashBoardDto> {
    await this.branch(scope, branchId);
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: scope.companyId } });
    // "Today" on the company's clock.
    const [midnight] = await this.prisma.$queryRaw<{ at: Date }[]>`
      SELECT date_trunc('day', now() AT TIME ZONE ${company.timezone}) AT TIME ZONE ${company.timezone} AS at`;
    const actor = await this.actor(p, scope.companyId, branchId);
    const [setting, stations, rows] = await Promise.all([
      this.prisma.washBranchSetting.findUnique({ where: { branchId } }),
      this.stations(this.prisma, scope.companyId, branchId),
      this.prisma.washOrder.findMany({
        where: {
          companyId: scope.companyId,
          branchId,
          OR: [{ status: { in: [...OPEN_WASH_STATUSES] } }, { closedAt: { gte: midnight!.at } }],
        },
        include,
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const names = await this.names(rows.flatMap((o) => o.staff.map((s) => s.userId)));
    const limit = await this.discountLimit(this.prisma, scope.companyId);
    return {
      branchId,
      currency: company.baseCurrency,
      qcMode: setting?.qcMode ?? 'anyone',
      settingVersion: setting?.version ?? 0,
      canOrder: actor.manage,
      canSetup: actor.setup,
      stations: stations.filter((s) => actor.setup || s.active),
      staff: actor.manage ? await this.washers(this.prisma, scope.companyId, branchId) : [],
      orders: rows.map((o) => this.card(o, actor, names, limit)),
    };
  }

  async history(
    scope: CompanyScope,
    p: Principal,
    branchId: string,
    query: WashHistoryQuery,
  ): Promise<WashHistoryDto> {
    await this.branch(scope, branchId);
    const contains = { contains: query.q ?? '', mode: 'insensitive' as const };
    const where: Prisma.WashOrderWhereInput = {
      companyId: scope.companyId,
      branchId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? { OR: [{ number: contains }, { vehicle: { plate: contains } }, { customer: { name: contains } }] }
        : {}),
    };
    const [total, rows, actor] = await Promise.all([
      this.prisma.washOrder.count({ where }),
      this.prisma.washOrder.findMany({
        where,
        include,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.actor(p, scope.companyId, branchId),
    ]);
    const names = await this.names(rows.flatMap((o) => o.staff.map((s) => s.userId)));
    const limit = await this.discountLimit(this.prisma, scope.companyId);
    return {
      orders: rows.map((o) => this.card(o, actor, names, limit)),
      page: query.page,
      pageSize: PAGE_SIZE,
      total,
    };
  }

  async get(scope: CompanyScope, p: Principal, id: string): Promise<WashOrderDto> {
    const o = await this.load(this.prisma, scope, id);
    const actor = await this.actor(p, scope.companyId, o.branchId);
    const names = await this.names([...o.staff.map((s) => s.userId), ...o.events.map((e) => e.actorId)]);
    const card = this.card(o, actor, names, await this.discountLimit(this.prisma, scope.companyId));
    const canAssign = card.actions.includes('assign');
    return {
      ...card,
      branchId: o.branchId,
      vehicleId: o.vehicleId,
      customerPhone: o.customer.phone,
      qcMode: o.qcMode,
      notes: o.notes,
      releaseReason: o.releaseReason,
      cancelReason: o.cancelReason,
      lines: o.lines.map((l) => ({
        name: l.name,
        nameAr: l.nameAr,
        kind: l.kind,
        price: l.price.toFixed(2),
        sheetRow: l.sheetRow,
      })),
      events: o.events.map((e) => ({
        kind: e.kind,
        toStatus: e.toStatus,
        note: e.note,
        actorName: names.get(e.actorId) ?? '—',
        at: e.createdAt.toISOString(),
      })),
      staffOptions: canAssign ? await this.washers(this.prisma, scope.companyId, o.branchId) : [],
      stationOptions: canAssign
        ? (await this.stations(this.prisma, scope.companyId, o.branchId)).filter(
            (s) => s.id === o.stationId || (s.active && !s.orderNumber),
          )
        : [],
    };
  }

  /**
   * Locks the branch's stations until the transaction ends, so two people cannot give the same one
   * away, then returns the station asked for ("auto": the first free one by code).
   */
  private async takeStation(tx: Tx, companyId: string, branchId: string, wanted: string, orderId: string) {
    await tx.$queryRaw`SELECT id FROM workshop.bay
      WHERE company_id = ${companyId}::uuid AND branch_id = ${branchId}::uuid AND kind = 'wash'
      ORDER BY id FOR UPDATE`;
    const bays = await tx.bay.findMany({
      where: { companyId, branchId, kind: 'wash', active: true },
      orderBy: { code: 'asc' },
    });
    const busy = await tx.washOrder.findMany({
      where: { companyId, branchId, status: { in: [...ON_STATION] }, id: { not: orderId } },
      select: { stationId: true, number: true },
    });
    if (wanted === 'auto') {
      const free = bays.find((b) => !busy.some((o) => o.stationId === b.id));
      if (!free) throw conflict('No wash station is free');
      return free.id;
    }
    const bay = bays.find((b) => b.id === wanted);
    if (!bay) throw unprocessable('stationId is not an active wash station of this branch');
    const taken = busy.find((o) => o.stationId === bay.id);
    if (taken) throw conflict(`Station ${bay.code} has ${taken.number} on it`);
    return bay.id;
  }

  private async setStaff(tx: Tx, companyId: string, branchId: string, orderId: string, ids: string[]) {
    const eligible = await this.washers(tx, companyId, branchId);
    if (ids.some((id) => !eligible.some((w) => w.id === id)))
      throw unprocessable('staffIds must be people who can wash at this branch');
    await tx.washOrderStaff.deleteMany({ where: { orderId } });
    await tx.washOrderStaff.createMany({ data: ids.map((userId) => ({ companyId, orderId, userId })) });
  }

  private event(
    tx: Tx,
    o: { id: string; companyId: string },
    actorId: string,
    kind: string,
    fromStatus: string | null,
    toStatus: string,
    note?: string,
  ) {
    return tx.washOrderEvent.create({
      data: {
        companyId: o.companyId,
        orderId: o.id,
        kind,
        fromStatus,
        toStatus,
        note: note ?? null,
        actorId,
        // The clock at this statement, so events made in one transaction keep their order.
        createdAt: new Date(),
      },
    });
  }

  /** Writes a new order inside the caller's transaction; the caller has checked permission. */
  async take(
    tx: Tx,
    scope: CompanyScope,
    p: Principal,
    branchId: string,
    input: Omit<CreateWashOrderInput, 'idempotencyKey'>,
    key: { idempotencyKey: string; requestHash: string },
    ctx: AuditContext,
  ): Promise<string> {
    const branch = await tx.branch.findUniqueOrThrow({
      where: { companyId_id: { companyId: scope.companyId, id: branchId } },
    });
    if (branch.status !== 'active') throw unprocessable('branchId is not an active branch of this company');
    const vehicle = await tx.vehicle.findUnique({
      where: { companyId_id: { companyId: scope.companyId, id: input.vehicleId } },
    });
    if (!vehicle || vehicle.status !== 'active')
      throw unprocessable('vehicleId is not an active vehicle of this company');
    const company = await tx.company.findUniqueOrThrow({ where: { id: scope.companyId } });
    const services = await tx.washService.findMany({
      where: { companyId: scope.companyId, id: { in: input.serviceIds }, active: true },
      include: { prices: { where: { vehicleClass: input.vehicleClass } } },
    });
    const setting = await tx.washBranchSetting.findUnique({ where: { branchId } });
    // Names and prices come from the catalog, never from the request.
    const lines = input.serviceIds.map((serviceId, i) => {
      const s = services.find((x) => x.id === serviceId);
      if (!s) throw unprocessable('serviceIds must be active services of this company');
      const price = s.prices[0]?.price;
      if (!price) throw unprocessable(`${s.name} has no price for this vehicle class`);
      return {
        companyId: scope.companyId,
        serviceId,
        seq: i + 1,
        name: s.name,
        nameAr: s.nameAr,
        kind: s.kind,
        sheetRow: s.sheetRow,
        price,
      };
    });
    const total = lines.reduce((sum, l) => sum.plus(l.price), new Prisma.Decimal(0));
    const year = new Intl.DateTimeFormat('en-CA', { timeZone: company.timezone, year: 'numeric' }).format(
      new Date(),
    );
    const number = formatDocumentNumber(
      'CW',
      year,
      await nextDocumentNumber(tx, scope.companyId, 'wash_order', year),
    );
    const o = await tx.washOrder.create({
      data: {
        companyId: scope.companyId,
        branchId,
        number,
        customerId: vehicle.customerId,
        vehicleId: vehicle.id,
        vehicleClass: input.vehicleClass,
        qcMode: setting?.qcMode ?? 'anyone',
        total,
        currency: company.baseCurrency,
        notes: input.notes,
        ...key,
        createdBy: p.userId,
      },
    });
    await tx.washOrderLine.createMany({ data: lines.map((l) => ({ ...l, orderId: o.id })) });
    await this.materials.plan(tx, scope.companyId, o.id, input.serviceIds);
    await this.event(tx, o, p.userId, 'created', null, 'waiting');
    if (input.staffIds.length) await this.setStaff(tx, scope.companyId, branchId, o.id, input.staffIds);
    if (input.stationId) {
      const stationId = await this.takeStation(tx, scope.companyId, branchId, input.stationId, o.id);
      await tx.washOrder.update({ where: { id: o.id }, data: { status: 'assigned', stationId } });
      await this.event(tx, o, p.userId, 'assigned', 'waiting', 'assigned');
    }
    if (vehicle.washClass !== input.vehicleClass)
      await tx.vehicle.update({ where: { id: vehicle.id }, data: { washClass: input.vehicleClass } });
    await writeAudit(tx, ctx, {
      action: 'carwash.order.create',
      entityType: 'wash_order',
      entityId: o.id,
      companyId: scope.companyId,
      branchId,
      after: { number, total: total.toFixed(2), ...input },
    });
    return o.id;
  }

  async create(
    scope: CompanyScope,
    p: Principal,
    branchId: string,
    input: CreateWashOrderInput,
    ctx: AuditContext,
  ): Promise<WashOrderDto> {
    await this.branch(scope, branchId);
    const actor = await this.actor(p, scope.companyId, branchId);
    if (!actor.manage) throw forbidden('You cannot create wash orders for this branch');
    const { idempotencyKey, ...body } = input;
    const hash = requestHash({ branchId, ...body });
    const replay = async () => {
      const found = await this.prisma.washOrder.findUnique({
        where: { companyId_idempotencyKey: { companyId: scope.companyId, idempotencyKey } },
      });
      if (!found) return null;
      if (found.requestHash !== hash)
        throw conflict('This request key was already used for a different order');
      return this.get(scope, p, found.id);
    };
    const before = await replay();
    if (before) return before;

    let id: string;
    try {
      id = await this.prisma.$transaction((tx) =>
        this.take(tx, scope, p, branchId, body, { idempotencyKey, requestHash: hash }, ctx),
      );
    } catch (e) {
      // The same request sent twice at once: the second finds the first one's order.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const again = await replay();
        if (again) return again;
      }
      throw e;
    }
    return this.get(scope, p, id);
  }

  async act(
    scope: CompanyScope,
    p: Principal,
    id: string,
    input: WashActionInput,
    ctx: AuditContext,
  ): Promise<WashOrderDto> {
    const seen = await this.load(this.prisma, scope, id);
    const actor = await this.actor(p, scope.companyId, seen.branchId);
    const action = input.action;
    await this.prisma.$transaction(async (tx) => {
      // Claiming the version first locks the row until the transaction ends.
      const claimed = await tx.washOrder.updateMany({
        where: { id, version: input.version, status: { in: [...ACTION_STATUSES[action]] } },
        data: { version: { increment: 1 } },
      });
      const o = await this.load(tx, scope, id);
      if (claimed.count === 0) {
        if (o.version !== input.version)
          throw conflict('This order was changed by someone else; reload and try again');
        throw conflict(`This is not possible while the order is ${o.status.replace('_', ' ')}`);
      }
      const limit = await this.discountLimit(tx, scope.companyId);
      if (!washActions(state(o, limit), actor).includes(action)) {
        if (action === 'collect' && !cleared(o, limit))
          throw conflict('The wash is not paid; take the payment or ask the owner to release the car');
        if ((action === 'pause' || action === 'finish') && o.paused)
          throw conflict('The washing is paused; resume it first');
        if (action === 'resume' && !o.paused) throw conflict('The washing is not paused');
        throw forbidden(
          action === 'pass' || action === 'fail'
            ? 'You cannot check this car'
            : 'You cannot do this on this order',
        );
      }
      const from = o.status as WashStatus;
      const move = async (
        kind: string,
        to: WashStatus,
        data: Prisma.WashOrderUncheckedUpdateInput = {},
        note?: string,
      ) => {
        await tx.washOrder.update({ where: { id }, data: { status: to, ...data } });
        await this.event(tx, o, p.userId, kind, from, to, note);
      };
      switch (input.action) {
        case 'assign': {
          await this.setStaff(tx, scope.companyId, o.branchId, id, input.staffIds);
          const stationId = await this.takeStation(tx, scope.companyId, o.branchId, input.stationId, id);
          if (from === 'waiting') await move('assigned', 'assigned', { stationId });
          else await move('staff', from, { stationId });
          break;
        }
        case 'unassign':
          await move('unassigned', 'waiting', { stationId: null });
          await tx.washOrderStaff.deleteMany({ where: { orderId: id } });
          break;
        case 'start':
          await move('started', 'washing', { startedAt: o.startedAt ?? new Date() });
          break;
        case 'pause':
          await move('paused', 'washing', { paused: true });
          break;
        case 'resume':
          await move('resumed', 'washing', { paused: false });
          break;
        case 'finish':
          if (o.qcMode === 'none') await move('finished', 'ready', { readyAt: new Date() });
          else await move('finished', 'quality_check');
          break;
        case 'pass':
          await move('qc_passed', 'ready', { qcBy: p.userId, readyAt: new Date() });
          break;
        case 'fail':
          await move('qc_failed', 'washing', {}, input.reason);
          break;
        case 'collect':
          await move('collected', 'completed', {
            collectedBy: p.userId,
            collectedAt: new Date(),
            closedAt: new Date(),
          });
          break;
        case 'release':
          await move(
            'released',
            'completed',
            { releaseReason: input.reason, releasedBy: p.userId, closedAt: new Date() },
            input.reason,
          );
          break;
        case 'cancel':
          await move(
            'cancelled',
            'cancelled',
            { cancelReason: input.reason, paused: false, closedAt: new Date() },
            input.reason,
          );
          break;
      }
      // Rewards are earned by washes handed over paid, and given back by cancelled ones.
      if (action === 'collect') await this.offers.earn(tx, scope.companyId, id, p.userId);
      if (action === 'cancel')
        await this.offers.giveBack(
          tx,
          { id, companyId: scope.companyId, customerId: o.customerId },
          p.userId,
        );
      // Washes that are done earn their commission with them.
      if (action === 'collect' || action === 'release')
        await this.commissions.record(tx, scope.companyId, id);
      await writeAudit(tx, ctx, {
        action: `carwash.order.${action}`,
        entityType: 'wash_order',
        entityId: id,
        companyId: scope.companyId,
        branchId: o.branchId,
        reason: 'reason' in input ? input.reason : undefined,
        before: { status: from },
        after: input,
      });
    });
    if (action === 'finish') await this.materials.afterFinish(scope, p, id, ctx);
    return this.get(scope, p, id);
  }
}
