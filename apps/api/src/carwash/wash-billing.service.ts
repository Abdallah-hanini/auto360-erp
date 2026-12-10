import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  CreditNoteInput,
  RecordPaymentInput,
  WashDiscountApprovalInput,
  WashDiscountInput,
  WashInvoiceInput,
} from '@erp/validation';
import { postSystemJournal } from '../accounting/posting';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope } from '../authz/scope';
import { balanceOf, invoiceLines } from '../billing/billing-math';
import { BillingService, invoiceInclude } from '../billing/billing.service';
import { salesPricing } from '../billing/sales-pricing';
import { conflict, forbidden, notFound, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import { formatDocumentNumber, nextDocumentNumber } from '../platform/sequence';
import { quoteTotals } from '../quotes/quote-math';
import { localTime } from '../workshop/scheduling';
import type { WashBillingDto } from './carwash.dto';
import { WashOfferService } from './offer.service';

type Tx = Prisma.TransactionClient;
const money = (d: Prisma.Decimal) => d.toFixed(2);

const include = {
  lines: { orderBy: { seq: 'asc' } },
  discount: true,
  company: { select: { timezone: true, baseCurrency: true } },
  customer: { select: { name: true } },
} satisfies Prisma.WashOrderInclude;
type Order = Prisma.WashOrderGetPayload<{ include: typeof include }>;

/**
 * Money for a wash order (docs/CAR_WASH.md, slice 2). Invoices, payments and credit notes are the
 * same records and journals as the workshop's; only the source differs. Car wash invoices have
 * their own number series (CWI). Discounts follow the company's limit: above it someone with
 * pricing permission, other than whoever entered it, approves. A wash discounted to nothing posts
 * no invoice: there is no money to record.
 */
@Injectable()
export class WashBillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
    private readonly billing: BillingService,
    private readonly offers: WashOfferService,
  ) {}

  private async can(p: Principal, companyId: string, permission: string, branchId: string) {
    const s = resolveScope(companyId, permission, await this.authz.grants(p.userId, companyId));
    return !!s && (s.allBranches || s.branchIds.includes(branchId));
  }

  private async order(db: Tx | PrismaService, scope: CompanyScope, id: string, lock = false): Promise<Order> {
    if (lock) await db.$queryRaw`SELECT 1 FROM carwash.wash_order WHERE id = ${id}::uuid FOR UPDATE`;
    const o = await db.washOrder.findFirst({ where: { id, companyId: scope.companyId }, include });
    if (!o || (!scope.allBranches && !scope.branchIds.includes(o.branchId))) throw notFound('Wash order');
    return o;
  }

  private liveInvoice(db: Tx | PrismaService, orderId: string) {
    return db.invoice.findFirst({
      where: { washOrderId: orderId, kind: 'invoice', credited: false },
      include: { payments: { select: { amount: true } } },
    });
  }

  /** The order priced today: catalog prices frozen on the order, less discount, with sales tax. */
  private async price(db: Tx | PrismaService, o: Order) {
    const today = localTime(new Date(), o.company.timezone).date;
    const pr = await salesPricing(db, o.companyId, today);
    const lines = o.lines.filter((l) => l.price.greaterThan(0));
    const pct = o.discount?.pct ?? new Prisma.Decimal(0);
    const totals = quoteTotals(
      lines.map((l) => ({ hours: new Prisma.Decimal(1), rate: l.price, override: null })),
      pct,
      pr.taxPct,
      pr.pricesIncludeTax,
    );
    const needsApproval = pct.greaterThan(pr.limit) && !o.discount?.approvedBy;
    return { today, pr, lines, pct, totals, needsApproval };
  }

  async get(scope: CompanyScope, p: Principal, orderId: string): Promise<WashBillingDto> {
    const o = await this.order(this.prisma, scope, orderId);
    const [docs, price, settings, bill, manage, approve] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { washOrderId: orderId },
        include: invoiceInclude,
        orderBy: { createdAt: 'desc' },
      }),
      this.price(this.prisma, o),
      this.prisma.postingSettings.findUnique({ where: { companyId: scope.companyId } }),
      this.can(p, scope.companyId, 'billing.invoice.manage', o.branchId),
      this.can(p, scope.companyId, 'carwash.order.manage', o.branchId),
      this.can(p, scope.companyId, 'workshop.pricing.manage', o.branchId),
    ]);
    const names = await this.billing.names([
      ...docs.flatMap((d) => [d.createdBy, ...d.payments.map((x) => x.receivedBy)]),
      o.discount?.setBy ?? null,
      o.discount?.approvedBy ?? null,
    ]);
    const journals = await this.prisma.journal.findMany({
      where: { id: { in: docs.flatMap((d) => [d.journalId, ...d.payments.map((x) => x.journalId)]) } },
      select: { id: true, number: true },
    });
    const jn = (id: string) => journals.find((j) => j.id === id)?.number ?? '—';
    const live = docs.find((d) => d.kind === 'invoice' && !d.credited) ?? null;
    const open = !live && o.status !== 'cancelled' && !o.collectedBy;
    const free = !live && price.totals.total.isZero() && !price.needsApproval;
    const missing = (['washRevenue', 'receivable', 'cash', 'card', 'bank'] as const).filter(
      (k) => !settings?.[`${k}AccountId`],
    );
    const t = price.totals;
    return {
      orderId,
      currency: o.currency,
      subtotal: money(t.subtotal),
      discountAmount: money(t.discount),
      taxAmount: money(t.tax),
      total: money(t.total),
      taxCode: price.pr.taxCode,
      pricesIncludeTax: price.pr.pricesIncludeTax,
      discountPct: price.pct.toFixed(4),
      discountReason: o.discount?.reason ?? null,
      discountVersion: o.discount?.version ?? 0,
      discountLimitPct: price.pr.limit.toFixed(4),
      discountSetByName: o.discount ? (names.get(o.discount.setBy) ?? '—') : null,
      discountApprovedByName: o.discount?.approvedBy ? (names.get(o.discount.approvedBy) ?? '—') : null,
      discountNeedsApproval: open && price.needsApproval,
      free,
      canDiscount: open && (bill || manage),
      canApproveDiscount: open && price.needsApproval && approve && o.discount?.setBy !== p.userId,
      canInvoice:
        bill &&
        open &&
        !price.needsApproval &&
        t.total.greaterThan(0) &&
        ['ready', 'completed'].includes(o.status),
      canPay: bill,
      missingAccounts: [...missing],
      balance: live
        ? money(
            balanceOf(
              live.total,
              live.payments.map((x) => x.amount),
            ),
          )
        : null,
      documents: docs.map((d) => this.billing.toDto(d, names, jn, bill)),
    };
  }

  private async event(
    tx: Tx,
    o: { id: string; companyId: string; status: string },
    actorId: string,
    kind: string,
    note: string,
  ) {
    await tx.washOrderEvent.create({
      data: {
        companyId: o.companyId,
        orderId: o.id,
        kind,
        fromStatus: o.status,
        toStatus: o.status,
        note,
        actorId,
        createdAt: new Date(),
      },
    });
    // The order's screen is stale once money moves: make an action taken on it reload first.
    if (o.status !== 'completed' && o.status !== 'cancelled')
      await tx.washOrder.update({ where: { id: o.id }, data: { version: { increment: 1 } } });
  }

  private async changeable(tx: Tx, o: Order) {
    if (o.status === 'cancelled') throw conflict('The order is cancelled');
    if (o.collectedBy) throw conflict('The car has been handed over');
    if (await this.liveInvoice(tx, o.id))
      throw conflict('The order is invoiced; issue a credit note before changing the discount');
  }

  async setDiscount(
    scope: CompanyScope,
    p: Principal,
    orderId: string,
    input: WashDiscountInput,
    ctx: AuditContext,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const o = await this.order(tx, scope, orderId, true);
      if (
        !(await this.can(p, scope.companyId, 'billing.invoice.manage', o.branchId)) &&
        !(await this.can(p, scope.companyId, 'carwash.order.manage', o.branchId))
      )
        throw forbidden('You cannot give a discount on this order');
      await this.changeable(tx, o);
      if ((o.discount?.version ?? 0) !== input.version)
        throw conflict('The discount was changed by someone else; reload and try again');
      const pct = new Prisma.Decimal(input.discountPct);
      const reason = pct.isZero() ? null : (input.reason ?? null);
      // A discount typed by hand replaces an offer, and returns what the offer cost.
      await this.offers.giveBack(tx, o, p.userId);
      const data = { pct, reason, setBy: p.userId, approvedBy: null, approvedAt: null, offerId: null };
      if (o.discount)
        await tx.washDiscount.update({
          where: { orderId },
          data: { ...data, version: { increment: 1 } },
        });
      else await tx.washDiscount.create({ data: { orderId, companyId: scope.companyId, ...data } });
      await this.event(tx, o, p.userId, 'discount_set', `${pct.toFixed(2)} %${reason ? ` · ${reason}` : ''}`);
      await writeAudit(tx, ctx, {
        action: 'carwash.discount.set',
        entityType: 'wash_order',
        entityId: orderId,
        companyId: scope.companyId,
        branchId: o.branchId,
        reason: reason ?? undefined,
        after: { discountPct: pct.toFixed(4) },
      });
    });
    return this.get(scope, p, orderId);
  }

  async approveDiscount(
    scope: CompanyScope,
    p: Principal,
    orderId: string,
    input: WashDiscountApprovalInput,
    ctx: AuditContext,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const o = await this.order(tx, scope, orderId, true);
      if (!(await this.can(p, scope.companyId, 'workshop.pricing.manage', o.branchId)))
        throw forbidden('Only the owner (pricing permission) approves discounts above the limit');
      await this.changeable(tx, o);
      const d = o.discount;
      if (!d || d.version !== input.version)
        throw conflict('The discount was changed by someone else; reload and try again');
      const { pr } = await this.price(tx, o);
      if (!d.pct.greaterThan(pr.limit))
        throw conflict('This discount is within the managers’ limit; no approval is needed');
      if (d.approvedBy) throw conflict('This discount is already approved');
      if (d.setBy === p.userId)
        throw forbidden('You set this discount; another owner-level person must approve it');
      await tx.washDiscount.update({
        where: { orderId },
        data: { approvedBy: p.userId, approvedAt: new Date(), version: { increment: 1 } },
      });
      await this.event(tx, o, p.userId, 'discount_approved', `${d.pct.toFixed(2)} %`);
      await writeAudit(tx, ctx, {
        action: 'carwash.discount.approve',
        entityType: 'wash_order',
        entityId: orderId,
        companyId: scope.companyId,
        branchId: o.branchId,
        after: { discountPct: d.pct.toFixed(4) },
      });
    });
    return this.get(scope, p, orderId);
  }

  async createInvoice(
    scope: CompanyScope,
    p: Principal,
    orderId: string,
    input: WashInvoiceInput,
    ctx: AuditContext,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const o = await this.order(tx, scope, orderId, true);
      await this.billing.mustBill(p, scope.companyId, o.branchId);
      if (!['ready', 'completed'].includes(o.status))
        throw conflict('A wash is invoiced once the car is ready');
      if (o.collectedBy) throw conflict('This car was handed over without an invoice');
      if (await this.liveInvoice(tx, orderId))
        throw conflict('This order already has an invoice; issue a credit note first to replace it');
      const { today, pr, lines, totals, needsApproval } = await this.price(tx, o);
      if (needsApproval)
        throw unprocessable(
          `The discount is above the managers’ limit (${Number(pr.limit)} %); the owner must approve it first`,
        );
      if (totals.total.isZero())
        throw unprocessable('There is nothing to invoice: the wash is free. Hand the car over.');
      // The screen's total is only compared, never used: a changed price or tax asks to reload.
      if (!totals.total.equals(input.total))
        throw conflict(`The total is now ${money(totals.total)}; reload and check it`);
      const settings = await tx.postingSettings.findUnique({ where: { companyId: scope.companyId } });
      if (!settings?.washRevenueAccountId || !settings.receivableAccountId)
        throw unprocessable(
          'The accountant must choose the car wash revenue and receivable accounts first (Posting accounts)',
        );
      let taxAccount: string | null = null;
      if (totals.tax.greaterThan(0)) {
        const code = pr.taxCodeId ? await tx.taxCode.findUnique({ where: { id: pr.taxCodeId } }) : null;
        if (!code?.outputAccountId)
          throw unprocessable(
            `Tax ${pr.taxCode ?? ''} has no tax payable account; the accountant must set it`,
          );
        taxAccount = code.outputAccountId;
      }
      const year = today.slice(0, 4);
      const number = formatDocumentNumber(
        'CWI',
        year,
        await nextDocumentNumber(tx, scope.companyId, 'wash_invoice', year),
      );
      const id = (await tx.$queryRaw<{ id: string }[]>`SELECT gen_random_uuid()::text AS id`)[0]!.id;
      const journal = await postSystemJournal(
        tx,
        { ...ctx, actorUserId: p.userId },
        {
          companyId: scope.companyId,
          branchId: o.branchId,
          postingDate: today,
          description: `${number} · ${o.number} · ${o.customer.name}`,
          currency: o.currency,
          sourceType: 'invoice',
          sourceId: id,
          lines: invoiceLines(
            { total: totals.total, tax: totals.tax },
            {
              receivable: settings.receivableAccountId,
              revenue: settings.washRevenueAccountId,
              tax: taxAccount,
            },
            number,
          ),
        },
      );
      await tx.invoice.create({
        data: {
          id,
          companyId: scope.companyId,
          branchId: o.branchId,
          washOrderId: orderId,
          kind: 'invoice',
          number,
          invoiceDate: new Date(`${today}T00:00:00Z`),
          currency: o.currency,
          customerId: o.customerId,
          customerName: o.customer.name,
          subtotal: totals.subtotal,
          discountAmount: totals.discount,
          netAmount: totals.net,
          taxAmount: totals.tax,
          total: totals.total,
          taxCode: pr.taxCode,
          taxPct: pr.taxPct,
          pricesIncludeTax: pr.pricesIncludeTax,
          journalId: journal.id,
          createdBy: p.userId,
          lines: {
            create: lines.map((l, i) => ({
              lineNo: i + 1,
              kind: 'wash',
              description: l.name,
              hours: 1,
              rate: l.price,
              amount: l.price,
            })),
          },
        },
      });
      await this.event(tx, o, p.userId, 'invoiced', `${number} · ${money(totals.total)} ${o.currency}`);
      await writeAudit(tx, ctx, {
        action: 'billing.invoice.post',
        entityType: 'invoice',
        entityId: id,
        companyId: scope.companyId,
        branchId: o.branchId,
        after: { number, washOrder: o.number, total: money(totals.total), journal: journal.number },
      });
    });
    return this.get(scope, p, orderId);
  }

  private async orderOf(scope: CompanyScope, invoiceId: string) {
    const inv = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, companyId: scope.companyId, washOrderId: { not: null } },
      select: { washOrderId: true },
    });
    if (!inv) throw notFound('Invoice');
    return inv.washOrderId!;
  }

  async pay(
    scope: CompanyScope,
    p: Principal,
    invoiceId: string,
    input: RecordPaymentInput,
    ctx: AuditContext,
  ) {
    const orderId = await this.orderOf(scope, invoiceId);
    // Permission first: a replayed payment answers only to someone who may take payments.
    await this.billing.mustBillInvoice(p, scope, invoiceId);
    if (!(await this.billing.repeatedPayment(scope, invoiceId, input))) {
      await this.prisma.$transaction(async (tx) => {
        const o = await this.order(tx, scope, orderId, true);
        const { number, amount, inv } = await this.billing.payInTx(
          tx,
          scope,
          p,
          invoiceId,
          'wash',
          input,
          ctx,
        );
        await this.event(
          tx,
          o,
          p.userId,
          'paid',
          `${number} · ${money(amount)} ${inv.currency} · ${input.method}`,
        );
      });
    }
    return this.get(scope, p, orderId);
  }

  async creditNote(
    scope: CompanyScope,
    p: Principal,
    invoiceId: string,
    input: CreditNoteInput,
    ctx: AuditContext,
  ) {
    const orderId = await this.orderOf(scope, invoiceId);
    await this.prisma.$transaction(async (tx) => {
      const o = await this.order(tx, scope, orderId, true);
      const { number, inv } = await this.billing.creditInTx(tx, scope, p, invoiceId, 'wash', input, ctx);
      await this.event(tx, o, p.userId, 'credited', `${number} · ${inv.number} · ${input.reason}`);
    });
    return this.get(scope, p, orderId);
  }
}
