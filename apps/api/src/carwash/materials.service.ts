import { HttpException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { WashMaterialsInput } from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { conflict, forbidden, notFound, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { applyMovement } from '../inventory/movement';
import { stockOut } from '../inventory/stock-math';
import { writeAudit, type AuditContext } from '../platform/audit';
import type { WashMaterialsDto, WashRulesDto } from './carwash.dto';

type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;

const include = {
  materials: { include: { part: true, movement: { select: { number: true } } } },
  events: { select: { kind: true } },
} satisfies Prisma.WashOrderInclude;
type Row = Prisma.WashOrderGetPayload<{ include: typeof include }>;

/** Materials are used once the washing has been finished at least once. */
const used = (o: Row) => o.events.some((e) => e.kind === 'finished');

/**
 * Consumables (docs/CAR_WASH.md, slice 3): what each service uses, frozen on the order, taken out of
 * the branch's stock once at weighted average cost when the washing is first finished. Finishing a
 * car never waits for stock: what cannot be recorded stays pending, with the reason shown.
 */
@Injectable()
export class WashMaterialsService {
  private readonly log = new Logger(WashMaterialsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  private async can(p: Principal, companyId: string, permission: string, branchId?: string) {
    const grants = await this.authz.grants(p.userId, companyId);
    const s = resolveScope(companyId, permission, grants);
    return !!s && (s.allBranches || (!!branchId && s.branchIds.includes(branchId)));
  }

  async rules(scope: CompanyScope, p: Principal): Promise<WashRulesDto> {
    const canManage = await this.can(p, scope.companyId, 'carwash.setup.manage');
    const [services, parts] = await Promise.all([
      this.prisma.washService.findMany({
        where: { companyId: scope.companyId },
        include: { materials: { include: { part: true }, orderBy: { part: { sku: 'asc' } } } },
      }),
      canManage
        ? this.prisma.part.findMany({
            where: { companyId: scope.companyId, active: true },
            orderBy: { sku: 'asc' },
          })
        : [],
    ]);
    const option = (x: { sku: string; name: string; nameAr: string | null; unit: string }) => ({
      sku: x.sku,
      name: x.name,
      nameAr: x.nameAr,
      unit: x.unit,
    });
    return {
      canManage,
      parts: parts.map(option),
      services: services.map((s) => ({
        serviceId: s.id,
        version: s.version,
        materials: s.materials.map((m) => ({ ...option(m.part), quantity: m.quantity.toFixed(3) })),
      })),
    };
  }

  async saveRules(
    scope: CompanyScope,
    p: Principal,
    serviceId: string,
    input: WashMaterialsInput,
    ctx: AuditContext,
  ) {
    if (!(await this.can(p, scope.companyId, 'carwash.setup.manage')))
      throw forbidden('Only car wash managers for the whole company change services and prices');
    const service = await this.prisma.washService.findFirst({
      where: { id: serviceId, companyId: scope.companyId },
      include: { materials: { include: { part: true } } },
    });
    if (!service) throw notFound('Service');
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.washService.updateMany({
        where: { id: serviceId, version: input.version },
        data: { version: { increment: 1 } },
      });
      if (n.count === 0) throw conflict('This service was changed by someone else; reload and try again');
      const parts = await tx.part.findMany({
        where: { companyId: scope.companyId, active: true, sku: { in: input.materials.map((m) => m.sku) } },
      });
      const data = input.materials.map((m) => {
        const part = parts.find((x) => x.sku === m.sku);
        if (!part) throw unprocessable(`${m.sku} is not an active part of this company`);
        return { companyId: scope.companyId, serviceId, partId: part.id, quantity: m.quantity };
      });
      await tx.washServiceMaterial.deleteMany({ where: { serviceId } });
      await tx.washServiceMaterial.createMany({ data });
      await writeAudit(tx, ctx, {
        action: 'carwash.service.materials',
        entityType: 'wash_service',
        entityId: serviceId,
        companyId: scope.companyId,
        before: {
          materials: service.materials.map((m) => ({ sku: m.part.sku, quantity: m.quantity.toFixed(3) })),
        },
        after: { materials: input.materials },
      });
    });
    return this.rules(scope, p);
  }

  /**
   * Freezes what a new order will use: each line's own materials and, for a package, those of the
   * services it holds, added up per part.
   */
  async plan(tx: Tx, companyId: string, orderId: string, serviceIds: string[]) {
    const held = await tx.washPackageItem.findMany({
      where: { companyId, packageId: { in: serviceIds } },
    });
    const sold = [...serviceIds, ...held.map((h) => h.serviceId)];
    const rules = await tx.washServiceMaterial.findMany({ where: { companyId, serviceId: { in: sold } } });
    const total = new Map<string, Prisma.Decimal>();
    for (const id of sold)
      for (const r of rules.filter((x) => x.serviceId === id))
        total.set(r.partId, (total.get(r.partId) ?? new D(0)).plus(r.quantity));
    if (total.size)
      await tx.washOrderMaterial.createMany({
        data: [...total].map(([partId, quantity]) => ({ companyId, orderId, partId, quantity })),
      });
  }

  private async load(scope: CompanyScope, orderId: string): Promise<Row> {
    const o = await this.prisma.washOrder.findFirst({
      where: { id: orderId, companyId: scope.companyId },
      include,
    });
    if (!o || (!scope.allBranches && !scope.branchIds.includes(o.branchId))) throw notFound('Wash order');
    return o;
  }

  /** On hand at the branch, less what is reserved for workshop jobs. */
  private async available(db: Tx | PrismaService, branchId: string, partId: string) {
    const [stock, reserved] = await Promise.all([
      db.stock.findUnique({ where: { branchId_partId: { branchId, partId } } }),
      db.jobPart.aggregate({ where: { branchId, partId, status: 'reserved' }, _sum: { quantity: true } }),
    ]);
    return (stock?.onHand ?? new D(0)).minus(reserved._sum.quantity ?? 0);
  }

  async get(scope: CompanyScope, p: Principal, orderId: string): Promise<WashMaterialsDto> {
    const o = await this.load(scope, orderId);
    const [settings, costs, mayIssue] = await Promise.all([
      this.prisma.postingSettings.findUnique({ where: { companyId: scope.companyId } }),
      Promise.all([
        this.can(p, scope.companyId, 'carwash.setup.manage', o.branchId),
        this.can(p, scope.companyId, 'inventory.read', o.branchId),
      ]),
      this.can(p, scope.companyId, 'carwash.order.manage', o.branchId),
    ]);
    const seesCost = costs.some(Boolean);
    const ready = !!settings?.inventoryAccountId && !!settings.cogsAccountId;
    const rows = [...o.materials].sort((a, b) => a.part.sku.localeCompare(b.part.sku));
    const materials = await Promise.all(
      rows.map(async (m) => {
        const status = m.movementId ? 'issued' : used(o) ? 'pending' : 'planned';
        let problem: string | null = null;
        if (!m.movementId) {
          if (!ready) problem = 'accounts';
          else if ((await this.available(this.prisma, o.branchId, m.partId)).lessThan(m.quantity))
            problem = 'stock';
        }
        return {
          sku: m.part.sku,
          name: m.part.name,
          nameAr: m.part.nameAr,
          unit: m.part.unit,
          quantity: m.quantity.toFixed(3),
          status,
          problem,
          movementNumber: m.movement?.number ?? null,
          cost: seesCost ? (m.cost?.toFixed(2) ?? null) : null,
        };
      }),
    );
    return {
      currency: o.currency,
      canIssue: (mayIssue || costs[0]!) && materials.some((m) => m.status === 'pending'),
      totalCost:
        seesCost && o.materials.some((m) => m.cost)
          ? o.materials.reduce((sum, m) => sum.plus(m.cost ?? 0), new D(0)).toFixed(2)
          : null,
      materials,
    };
  }

  /** Takes one part of one order out of stock; does nothing when it already left. */
  private async issueOne(
    companyId: string,
    branchId: string,
    order: { id: string; number: string },
    partId: string,
    ctx: AuditContext & { actorUserId: string },
  ) {
    await this.prisma.$transaction(async (tx) => {
      // The row lock makes a second attempt wait, then find the movement.
      const [row] = await tx.$queryRaw<{ movement_id: string | null; quantity: Prisma.Decimal }[]>`
        SELECT movement_id, quantity FROM carwash.order_material
         WHERE order_id = ${order.id}::uuid AND part_id = ${partId}::uuid FOR UPDATE`;
      if (!row || row.movement_id) return;
      const quantity = new D(row.quantity);
      const settings = await tx.postingSettings.findUnique({ where: { companyId } });
      if (!settings?.inventoryAccountId || !settings.cogsAccountId)
        throw unprocessable(
          'The accountant must choose the inventory and cost of parts sold accounts first (Posting accounts)',
        );
      const part = await tx.part.findUniqueOrThrow({ where: { id: partId } });
      // Lock the stock row before counting reservations, as reserving a job part does.
      await tx.$queryRaw`SELECT 1 FROM inventory.stock
        WHERE branch_id = ${branchId}::uuid AND part_id = ${partId}::uuid FOR UPDATE`;
      const free = await this.available(tx, branchId, partId);
      if (free.lessThan(quantity))
        throw unprocessable(`Only ${free.toFixed(3)} ${part.unit} of ${part.sku} available at this branch`);
      const mv = await applyMovement(
        tx,
        ctx,
        {
          companyId,
          branchId,
          partId,
          washOrderId: order.id,
          idempotencyKey: `wash:${order.id}:${partId}`,
        },
        (level, acc) => {
          const c = stockOut(level, quantity);
          return {
            kind: 'issue',
            quantity,
            unitCost: c.unitCost,
            value: c.movementValue,
            after: c.after,
            debit: acc.cogs!,
            credit: acc.inventory,
            reference: order.number,
          };
        },
      );
      await tx.washOrderMaterial.update({
        where: { orderId_partId: { orderId: order.id, partId } },
        data: { movementId: mv.id, cost: mv.value, issuedBy: ctx.actorUserId, issuedAt: new Date() },
      });
    });
  }

  /** Records every pending part it can; returns the first refusal, if any. */
  private async issuePending(o: Row, ctx: AuditContext & { actorUserId: string }) {
    let refused: unknown = null;
    const pending = o.materials
      .filter((x) => !x.movementId)
      .sort((a, b) => a.part.sku.localeCompare(b.part.sku));
    for (const m of pending) {
      try {
        await this.issueOne(o.companyId, o.branchId, o, m.partId, ctx);
      } catch (e) {
        refused ??= e;
      }
    }
    return refused;
  }

  /** Called after the washing is finished; the finish itself has already happened. */
  async afterFinish(scope: CompanyScope, p: Principal, orderId: string, ctx: AuditContext) {
    const o = await this.load(scope, orderId);
    const refused = await this.issuePending(o, { ...ctx, actorUserId: p.userId });
    // A business refusal shows on the order as "pending"; anything else is also logged.
    if (refused && !(refused instanceof HttpException))
      this.log.error(`Materials of ${o.number} were not recorded: ${String(refused)}`);
  }

  async issue(scope: CompanyScope, p: Principal, orderId: string, ctx: AuditContext) {
    const o = await this.load(scope, orderId);
    const allowed =
      (await this.can(p, scope.companyId, 'carwash.order.manage', o.branchId)) ||
      (await this.can(p, scope.companyId, 'carwash.setup.manage', o.branchId));
    if (!allowed) throw forbidden('You cannot record materials for this order');
    if (!used(o)) throw conflict('Materials are recorded once the washing is finished');
    const refused = await this.issuePending(o, { ...ctx, actorUserId: p.userId });
    if (refused) throw refused;
    return this.get(scope, p, orderId);
  }
}
