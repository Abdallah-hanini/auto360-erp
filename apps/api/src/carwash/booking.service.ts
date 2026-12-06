import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { CreateWashBookingInput, WashBookingActionInput, WashHoursInput } from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { requestHash } from '../common/canonical-hash';
import { conflict, forbidden, notFound, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import { clock, localTime, weekOf, zonedInstant } from '../workshop/scheduling';
import type { WashCalendarDto } from './carwash.dto';
import { WashOrderService } from './order.service';

type Tx = Prisma.TransactionClient;

/** Bookings start on this grid and last a whole number of steps. */
const SLOT = 15;
const LONGEST = 8 * 60;
/** Bookings that hold their station. */
const HOLDS = ['booked', 'arrived'];
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

const include = {
  vehicle: { select: { plate: true, make: true, model: true } },
  customer: { select: { name: true, phone: true } },
  station: { select: { code: true, name: true } },
  services: { include: { service: { select: { name: true, nameAr: true } } } },
  washOrder: { select: { number: true } },
} satisfies Prisma.WashBookingInclude;
type Row = Prisma.WashBookingGetPayload<{ include: typeof include }>;

/**
 * Car wash bookings (docs/CAR_WASH.md, slice 4). A booking holds one wash station for the length
 * of its services, inside the branch's wash hours. A station and a car are never booked twice for
 * the same time (checked here under a lock on the branch's stations, and again by the database).
 * "Arrived" turns the booking into a wash order, once.
 */
@Injectable()
export class WashBookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
    private readonly orders: WashOrderService,
  ) {}

  private async can(p: Principal, companyId: string, branchId: string, permission: string) {
    const s = resolveScope(companyId, permission, await this.authz.grants(p.userId, companyId));
    return !!s && (s.allBranches || s.branchIds.includes(branchId));
  }

  private async branch(scope: CompanyScope, branchId: string) {
    if (!scope.allBranches && !scope.branchIds.includes(branchId)) throw notFound('Branch');
    const [branch, company] = await Promise.all([
      this.prisma.branch.findUnique({
        where: { companyId_id: { companyId: scope.companyId, id: branchId } },
      }),
      this.prisma.company.findUniqueOrThrow({ where: { id: scope.companyId } }),
    ]);
    if (!branch) throw notFound('Branch');
    return { branch, company };
  }

  async calendar(
    scope: CompanyScope,
    p: Principal,
    branchId: string,
    date?: string,
  ): Promise<WashCalendarDto> {
    const { company } = await this.branch(scope, branchId);
    const zone = company.timezone;
    const day = date ?? localTime(new Date(), zone).date;
    const days = weekOf(day);
    const [canBook, canSetup, setting, bays, rows] = await Promise.all([
      this.can(p, scope.companyId, branchId, 'carwash.order.manage'),
      this.can(p, scope.companyId, branchId, 'carwash.setup.manage'),
      this.prisma.washBranchSetting.findUnique({ where: { branchId } }),
      this.prisma.bay.findMany({
        where: { companyId: scope.companyId, branchId, kind: 'wash', active: true },
        orderBy: { code: 'asc' },
      }),
      this.prisma.washBooking.findMany({
        where: {
          companyId: scope.companyId,
          branchId,
          startsAt: {
            gte: zonedInstant(days[0]!.date, 0, zone),
            lt: zonedInstant(days[6]!.date, 24 * 60, zone),
          },
        },
        include,
        orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);
    const today = localTime(new Date(), zone).date;
    const dateOf = (r: Row) => localTime(r.startsAt, zone).date;
    const hours =
      setting?.opensMinute != null && setting.closesMinute != null
        ? {
            opens: clock(setting.opensMinute),
            closes: clock(setting.closesMinute),
            closedDays: setting.closedDays,
          }
        : null;
    return {
      branchId,
      date: day,
      today,
      currency: company.baseCurrency,
      settingVersion: setting?.version ?? 0,
      hours,
      canBook,
      canSetup,
      stations: bays.map((b) => ({ id: b.id, label: `${b.code} · ${b.name}` })),
      week: days.map((d) => ({
        date: d.date,
        open: !!hours && !hours.closedDays.includes(d.weekday),
        booked: rows.filter((r) => dateOf(r) === d.date && HOLDS.includes(r.status)).length,
      })),
      bookings: rows
        .filter((r) => dateOf(r) === day)
        .map((r) => {
          const open = canBook && r.status === 'booked';
          return {
            id: r.id,
            status: r.status,
            version: r.version,
            time: clock(localTime(r.startsAt, zone).minute),
            minutes: Math.round((r.endsAt.getTime() - r.startsAt.getTime()) / 60_000),
            plate: r.vehicle.plate,
            vehicleName: `${r.vehicle.make} ${r.vehicle.model}`,
            customerName: r.customer.name,
            customerPhone: r.customer.phone,
            vehicleClass: r.vehicleClass,
            serviceNames: r.services.map((s) => s.service.name),
            serviceNamesAr: r.services.map((s) => s.service.nameAr ?? s.service.name),
            stationId: r.stationId,
            stationLabel: `${r.station.code} · ${r.station.name}`,
            notes: r.notes,
            cancelledReason: r.cancelledReason,
            washOrderId: r.washOrderId,
            washOrderNumber: r.washOrder?.number ?? null,
            actions: open
              ? [
                  ...(dateOf(r) === today ? ['arrive'] : []),
                  'reschedule',
                  'cancel',
                  ...(r.startsAt.getTime() <= Date.now() ? ['no_show'] : []),
                ]
              : [],
          };
        }),
    };
  }

  async saveHours(
    scope: CompanyScope,
    p: Principal,
    branchId: string,
    input: WashHoursInput,
    ctx: AuditContext,
  ) {
    await this.branch(scope, branchId);
    if (!(await this.can(p, scope.companyId, branchId, 'carwash.setup.manage')))
      throw forbidden('Only car wash managers set up this branch');
    const data = {
      opensMinute: toMinutes(input.opens),
      closesMinute: toMinutes(input.closes),
      closedDays: input.closedDays,
    };
    const changed = () => conflict('This setting was changed by someone else; reload and try again');
    try {
      await this.prisma.$transaction(async (tx) => {
        if (input.version === 0) {
          await tx.washBranchSetting.create({ data: { companyId: scope.companyId, branchId, ...data } });
        } else {
          const n = await tx.washBranchSetting.updateMany({
            where: { branchId, version: input.version },
            data: { ...data, version: { increment: 1 } },
          });
          if (n.count === 0) throw changed();
        }
        // Bookings already made stay; new bookings and moves follow the new hours.
        await writeAudit(tx, ctx, {
          action: 'carwash.hours.update',
          entityType: 'branch',
          entityId: branchId,
          companyId: scope.companyId,
          branchId,
          after: { opens: input.opens, closes: input.closes, closedDays: input.closedDays },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw changed();
      throw e;
    }
    return this.calendar(scope, p, branchId);
  }

  /**
   * Inside a transaction: locks the branch's wash stations, checks the time against the wash hours
   * and returns the station that is free for the whole time ("auto": the first by code).
   */
  private async hold(
    tx: Tx,
    companyId: string,
    branchId: string,
    zone: string,
    want: { date: string; time: string; minutes: number; stationId: string; vehicleId: string },
    exceptId?: string,
  ) {
    await tx.$queryRaw`SELECT id FROM workshop.bay
      WHERE company_id = ${companyId}::uuid AND branch_id = ${branchId}::uuid AND kind = 'wash'
      ORDER BY id FOR UPDATE`;
    const setting = await tx.washBranchSetting.findUnique({ where: { branchId } });
    if (setting?.opensMinute == null || setting.closesMinute == null)
      throw unprocessable('Set the car wash hours of this branch before booking');
    const minute = toMinutes(want.time);
    const start = zonedInstant(want.date, minute, zone);
    const end = new Date(start.getTime() + want.minutes * 60_000);
    if (start.getTime() < Date.now() - 60_000) throw unprocessable('That time has already passed');
    if (setting.closedDays.includes(localTime(start, zone).weekday))
      throw unprocessable('The car wash is closed on that day');
    if (minute % SLOT !== 0) throw unprocessable(`Bookings start every ${SLOT} minutes`);
    if (minute < setting.opensMinute || minute + want.minutes > setting.closesMinute)
      throw unprocessable(
        `Outside the car wash hours (${clock(setting.opensMinute)}–${clock(setting.closesMinute)})`,
      );
    const overlapping = await tx.washBooking.findMany({
      where: {
        companyId,
        status: { in: HOLDS },
        startsAt: { lt: end },
        endsAt: { gt: start },
        OR: [{ branchId }, { vehicleId: want.vehicleId }],
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { vehicleId: true, stationId: true },
    });
    if (overlapping.some((o) => o.vehicleId === want.vehicleId))
      throw conflict('This car already has a wash booked at that time');
    const bays = await tx.bay.findMany({
      where: { companyId, branchId, kind: 'wash', active: true },
      orderBy: { code: 'asc' },
    });
    const free = bays.filter((b) => !overlapping.some((o) => o.stationId === b.id));
    if (want.stationId === 'auto') {
      if (!free[0]) throw conflict('Every wash station is booked for part of that time');
      return { start, end, stationId: free[0].id };
    }
    if (!bays.some((b) => b.id === want.stationId))
      throw unprocessable('stationId is not an active wash station of this branch');
    if (!free.some((b) => b.id === want.stationId))
      throw conflict('That station is booked for part of that time');
    return { start, end, stationId: want.stationId };
  }

  async create(
    scope: CompanyScope,
    p: Principal,
    branchId: string,
    input: CreateWashBookingInput,
    ctx: AuditContext,
  ) {
    const { branch, company } = await this.branch(scope, branchId);
    if (!(await this.can(p, scope.companyId, branchId, 'carwash.order.manage')))
      throw forbidden('You cannot book washes for this branch');
    if (branch.status !== 'active') throw unprocessable('branchId is not an active branch of this company');
    const [vehicle, services] = await Promise.all([
      this.prisma.vehicle.findUnique({
        where: { companyId_id: { companyId: scope.companyId, id: input.vehicleId } },
      }),
      this.prisma.washService.findMany({
        where: { companyId: scope.companyId, id: { in: input.serviceIds }, active: true },
        include: { prices: { where: { vehicleClass: input.vehicleClass } } },
      }),
    ]);
    if (!vehicle || vehicle.status !== 'active')
      throw unprocessable('vehicleId is not an active vehicle of this company');
    if (services.length !== input.serviceIds.length)
      throw unprocessable('serviceIds must be active services of this company');
    const unpriced = services.find((s) => !s.prices.length);
    if (unpriced) throw unprocessable(`${unpriced.name} has no price for this vehicle class`);
    const minutes = Math.ceil(services.reduce((n, s) => n + s.durationMinutes, 0) / SLOT) * SLOT;
    if (minutes > LONGEST) throw unprocessable('A booking cannot be longer than 8 hours');
    await this.prisma.$transaction(async (tx) => {
      const held = await this.hold(tx, scope.companyId, branchId, company.timezone, {
        date: input.date,
        time: input.time,
        minutes,
        stationId: input.stationId,
        vehicleId: vehicle.id,
      });
      const b = await tx.washBooking.create({
        data: {
          companyId: scope.companyId,
          branchId,
          customerId: vehicle.customerId,
          vehicleId: vehicle.id,
          vehicleClass: input.vehicleClass,
          stationId: held.stationId,
          startsAt: held.start,
          endsAt: held.end,
          notes: input.notes,
          createdBy: p.userId,
        },
      });
      await tx.washBookingService.createMany({
        data: input.serviceIds.map((serviceId) => ({
          companyId: scope.companyId,
          bookingId: b.id,
          serviceId,
        })),
      });
      await writeAudit(tx, ctx, {
        action: 'carwash.booking.create',
        entityType: 'wash_booking',
        entityId: b.id,
        companyId: scope.companyId,
        branchId,
        after: input,
      });
    });
    return this.calendar(scope, p, branchId, input.date);
  }

  async act(
    scope: CompanyScope,
    p: Principal,
    bookingId: string,
    input: WashBookingActionInput,
    ctx: AuditContext,
  ) {
    const row = await this.prisma.washBooking.findFirst({
      where: { id: bookingId, companyId: scope.companyId },
      include: { services: true },
    });
    if (!row || (!scope.allBranches && !scope.branchIds.includes(row.branchId))) throw notFound('Booking');
    const { company } = await this.branch(scope, row.branchId);
    const zone = company.timezone;
    if (!(await this.can(p, scope.companyId, row.branchId, 'carwash.order.manage')))
      throw forbidden('You cannot change bookings of this branch');
    let date = localTime(row.startsAt, zone).date;
    await this.prisma.$transaction(async (tx) => {
      // Claiming the version first locks the booking until the transaction ends.
      const n = await tx.washBooking.updateMany({
        where: { id: bookingId, version: input.version, status: 'booked' },
        data: { version: { increment: 1 } },
      });
      if (n.count === 0) throw conflict('This booking was changed by someone else; reload and try again');
      let data: Prisma.WashBookingUncheckedUpdateInput;
      switch (input.action) {
        case 'reschedule': {
          const held = await this.hold(
            tx,
            scope.companyId,
            row.branchId,
            zone,
            {
              date: input.date,
              time: input.time,
              minutes: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
              stationId: input.stationId,
              vehicleId: row.vehicleId,
            },
            row.id,
          );
          date = input.date;
          data = { startsAt: held.start, endsAt: held.end, stationId: held.stationId };
          break;
        }
        case 'cancel':
          data = { status: 'cancelled', cancelledReason: input.reason };
          break;
        case 'no_show':
          if (row.startsAt.getTime() > Date.now())
            throw unprocessable('A customer is marked as not shown only after the booked time');
          data = { status: 'no_show' };
          break;
        case 'arrive': {
          if (date !== localTime(new Date(), zone).date)
            throw unprocessable('A booking is checked in on its day');
          const body = {
            vehicleId: row.vehicleId,
            vehicleClass: row.vehicleClass as CreateWashBookingInput['vehicleClass'],
            serviceIds: row.services.map((s) => s.serviceId),
            staffIds: [],
            stationId: null,
            notes: row.notes,
          };
          const washOrderId = await this.orders.take(
            tx,
            scope,
            p,
            row.branchId,
            body,
            { idempotencyKey: randomUUID(), requestHash: requestHash({ bookingId }) },
            ctx,
          );
          data = { status: 'arrived', washOrderId };
          break;
        }
      }
      await tx.washBooking.update({ where: { id: bookingId }, data });
      await writeAudit(tx, ctx, {
        action: `carwash.booking.${input.action}`,
        entityType: 'wash_booking',
        entityId: bookingId,
        companyId: scope.companyId,
        branchId: row.branchId,
        reason: input.action === 'cancel' ? input.reason : undefined,
        before: { startsAt: row.startsAt, endsAt: row.endsAt, stationId: row.stationId },
        after: input,
      });
    });
    return this.calendar(scope, p, row.branchId, date);
  }
}
