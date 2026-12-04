import 'dotenv/config';
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { postSystemJournal } from '../accounting/posting';
import { formatDocumentNumber, nextDocumentNumber } from '../platform/sequence';

const D = Prisma.Decimal;

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo seed is disabled in production');
  const databaseUrl = process.env.DATABASE_URL ?? '';
  if (!/localhost|127\.0\.0\.1/.test(databaseUrl)) {
    throw new Error('Demo seed requires a local database URL');
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(async (tx) => {
      const company = await tx.company.findFirst({ orderBy: { createdAt: 'asc' } });
      if (!company) throw new Error('Create a company first');
      const branch = await tx.branch.findFirst({ where: { companyId: company.id, status: 'active' } });
      if (!branch) throw new Error('Create an active branch first');
      const actor = await tx.user.findFirst({ where: { status: 'active' } });
      if (!actor) throw new Error('Create an active user first');
      const ctx = { actorUserId: actor.id, requestId: 'demo-seed' };
      const today = new Date().toISOString().slice(0, 10);

      let period = await tx.fiscalPeriod.findFirst({
        where: {
          companyId: company.id,
          status: 'open',
          startDate: { lte: new Date(`${today}T00:00:00Z`) },
          endDate: { gte: new Date(`${today}T00:00:00Z`) },
        },
      });
      if (!period) {
        period = await tx.fiscalPeriod.create({
          data: {
            companyId: company.id,
            name: 'DEMO-2026',
            startDate: new Date('2026-01-01T00:00:00Z'),
            endDate: new Date('2026-12-31T00:00:00Z'),
            status: 'open',
          },
        });
      }

      const accountSpecs = [
        ['1001', 'Demo Cash', 'asset'],
        ['1101', 'Demo Accounts Receivable', 'asset'],
        ['1201', 'Demo Inventory', 'asset'],
        ['2101', 'Demo Goods Received', 'liability'],
        ['4001', 'Demo Labour Revenue', 'revenue'],
        ['4002', 'Demo Parts Revenue', 'revenue'],
        ['5001', 'Demo Cost of Goods Sold', 'expense'],
        ['5002', 'Demo Stock Adjustment', 'expense'],
      ] as const;
      const accounts = new Map<string, string>();
      for (const [code, name, type] of accountSpecs) {
        const account = await tx.account.upsert({
          where: { companyId_code: { companyId: company.id, code } },
          update: { name, status: 'active', isPosting: true },
          create: {
            companyId: company.id,
            code,
            name,
            type,
            isPosting: true,
            reportingClass: null,
          },
        });
        accounts.set(code, account.id);
      }

      await tx.postingSettings.upsert({
        where: { companyId: company.id },
        // Settings someone already chose are theirs to keep.
        update: {},
        create: {
          companyId: company.id,
          labourRevenueAccountId: accounts.get('4001'),
          receivableAccountId: accounts.get('1101'),
          cashAccountId: accounts.get('1001'),
          cardAccountId: accounts.get('1001'),
          bankAccountId: accounts.get('1001'),
          inventoryAccountId: accounts.get('1201'),
          goodsReceivedAccountId: accounts.get('2101'),
          stockAdjustmentAccountId: accounts.get('5002'),
          cogsAccountId: accounts.get('5001'),
          partsRevenueAccountId: accounts.get('4002'),
        },
      });

      // Dated rates are history: add it once, never rewrite it.
      const rateFrom = new Date('2026-01-01T00:00:00Z');
      if (!(await tx.labourRate.findFirst({ where: { branchId: branch.id, effectiveFrom: rateFrom } }))) {
        await tx.labourRate.create({
          data: {
            companyId: company.id,
            branchId: branch.id,
            rate: new D(150),
            effectiveFrom: rateFrom,
            createdBy: actor.id,
          },
        });
      }
      await tx.pricingSettings.upsert({
        where: { companyId: company.id },
        update: { managerDiscountLimitPct: new D(10) },
        create: { companyId: company.id, managerDiscountLimitPct: new D(10) },
      });

      const customers = [
        ['Demo Customer - Ahmed', 'أحمد التجريبي', '+97450000001', 'ahmed.demo@example.com'],
        ['Demo Customer - Fatima', 'فاطمة التجريبية', '+97450000002', 'fatima.demo@example.com'],
        ['Demo Customer - Khalid', 'خالد التجريبي', '+97450000003', 'khalid.demo@example.com'],
      ] as const;
      const vehicles = [
        ['DEMO-A1', 'DEMVN0000000000A1', 'Toyota', 'Camry', 2024, 'White'],
        ['DEMO-B2', 'DEMVN0000000000B2', 'Honda', 'Civic', 2023, 'Black'],
        ['DEMO-C3', 'DEMVN0000000000C3', 'Nissan', 'Patrol', 2022, 'Silver'],
      ] as const;
      const demoCustomers: Array<{ id: string; name: string }> = [];
      const demoVehicles: Array<{ id: string }> = [];
      for (let i = 0; i < customers.length; i++) {
        const [name, nameAr, phone, email] = customers[i]!;
        const customer = await tx.customer.upsert({
          where: {
            companyId_id: {
              companyId: company.id,
              id:
                (await tx.customer.findFirst({ where: { companyId: company.id, phone } }))?.id ??
                '00000000-0000-0000-0000-000000000000',
            },
          },
          update: { name, nameAr, email, notes: 'Synthetic demo customer', status: 'active' },
          create: {
            companyId: company.id,
            kind: 'individual',
            name,
            nameAr,
            phone,
            email,
            notes: 'Synthetic demo customer',
            status: 'active',
          },
        });
        demoCustomers.push({ id: customer.id, name });
        const [plate, vin, make, model, year, color] = vehicles[i]!;
        const existing = await tx.vehicle.findFirst({ where: { companyId: company.id, plate } });
        const vehicle = existing
          ? await tx.vehicle.update({
              where: { companyId_id: { companyId: company.id, id: existing.id } },
              data: { customerId: customer.id, vin, make, model, year, color, status: 'active' },
            })
          : await tx.vehicle.create({
              data: {
                companyId: company.id,
                customerId: customer.id,
                plate,
                vin,
                make,
                model,
                year,
                color,
                status: 'active',
              },
            });
        demoVehicles.push({ id: vehicle.id });
      }

      const parts = [
        ['DEMO-OIL', 'Synthetic Engine Oil 5W-30', 'زيت محرك تجريبي', 'AUTO360', 'litre', 45, 8],
        ['DEMO-FLTR', 'Synthetic Oil Filter', 'فلتر زيت تجريبي', 'AUTO360', 'each', 22, 12],
        ['DEMO-BPAD', 'Synthetic Brake Pads', 'فحمات فرامل تجريبية', 'AUTO360', 'set', 95, 6],
        ['DEMO-BFLT', 'Synthetic Air Filter', 'فلتر هواء تجريبي', 'AUTO360', 'each', 38, 10],
        ['DEMO-SPRK', 'Synthetic Spark Plug', 'بواجي تجريبية', 'AUTO360', 'each', 18, 20],
        ['DEMO-WIPR', 'Synthetic Wiper Blade', 'مساحة زجاج تجريبية', 'AUTO360', 'set', 55, 8],
      ] as const;
      const demoParts: Array<{ id: string; salePrice: Prisma.Decimal }> = [];
      for (const [sku, name, nameAr, brand, unit, salePrice, quantity] of parts) {
        const existing = await tx.part.findFirst({ where: { companyId: company.id, sku } });
        const part = existing
          ? await tx.part.update({
              where: { companyId_id: { companyId: company.id, id: existing.id } },
              data: { name, nameAr, brand, unit, salePrice: new D(salePrice), active: true },
            })
          : await tx.part.create({
              data: {
                companyId: company.id,
                sku,
                name,
                nameAr,
                brand,
                unit,
                salePrice: new D(salePrice),
                active: true,
              },
            });
        demoParts.push({ id: part.id, salePrice: new D(salePrice) });
        const stock = await tx.stock.findUnique({
          where: { branchId_partId: { branchId: branch.id, partId: part.id } },
        });
        if (!stock) {
          const value = new D(salePrice).times(0.55).times(quantity).toDecimalPlaces(2);
          const unitCost = new D(salePrice).times(0.55).toDecimalPlaces(4);
          const id = (await tx.$queryRaw<{ id: string }[]>`SELECT gen_random_uuid()::text AS id`)[0]!.id;
          const movementNumber = formatDocumentNumber(
            'SM',
            '2026',
            await nextDocumentNumber(tx, company.id, 'stock_movement', '2026'),
          );
          const journal = await postSystemJournal(tx, ctx, {
            companyId: company.id,
            branchId: branch.id,
            postingDate: '2026-01-15',
            description: `Synthetic opening stock · ${sku}`,
            currency: company.baseCurrency,
            sourceType: 'stock',
            sourceId: id,
            lines: [
              {
                accountId: accounts.get('1201')!,
                debit: value,
                credit: new D(0),
                description: 'Synthetic inventory received',
              },
              {
                accountId: accounts.get('2101')!,
                debit: new D(0),
                credit: value,
                description: 'Synthetic goods received',
              },
            ],
          });
          // A balance starts empty and only changes together with its movement.
          await tx.stock.create({ data: { companyId: company.id, branchId: branch.id, partId: part.id } });
          await tx.stockMovement.create({
            data: {
              id,
              companyId: company.id,
              branchId: branch.id,
              partId: part.id,
              number: movementNumber,
              kind: 'adjustment_in',
              quantity: new D(quantity),
              unitCost,
              value,
              onHandAfter: new D(quantity),
              valueAfter: value,
              reference: 'DEMO-SEED',
              reason: 'Synthetic opening stock',
              idempotencyKey: `demo-seed:${sku}:opening`,
              journalId: journal.id,
              createdBy: actor.id,
            },
          });
          await tx.stock.update({
            where: { branchId_partId: { branchId: branch.id, partId: part.id } },
            data: { onHand: new D(quantity), value },
          });
        }
      }

      // Jobs follow the workshop's own order, which the database enforces: tasks and the priced quote
      // while the job is a draft, then authorisation, work, invoice, payment and handover.
      const work = [
        ['Synthetic oil service and filter replacement', 'Synthetic oil and filter service', 1.5],
        ['Synthetic brake inspection and pads replacement', 'Synthetic brake pad replacement', 2],
        ['Synthetic vehicle health check', 'Synthetic diagnostic inspection', 1.5],
      ] as const;
      for (const [i, [complaint, task, hours]] of work.entries()) {
        const number = `JC-DEMO-${i + 1}`;
        if (await tx.jobCard.findFirst({ where: { companyId: company.id, number } })) continue;
        const customer = demoCustomers[i]!;
        const delivered = i < 2;
        const rate = new D(150);
        const total = rate.times(hours);
        const job = await tx.jobCard.create({
          data: {
            companyId: company.id,
            branchId: branch.id,
            number,
            customerId: customer.id,
            vehicleId: demoVehicles[i]!.id,
            status: 'draft',
            complaint,
            odometerIn: 45000 + i * 12500,
            fuelLevel: 'half',
            promisedAt: new Date('2026-11-30T12:00:00Z'),
            createdBy: actor.id,
            inspectedAt: new Date('2026-11-27T09:00:00Z'),
            inspectedBy: actor.id,
          },
        });
        const jobTask = await tx.jobTask.create({
          data: {
            companyId: company.id,
            jobId: job.id,
            lineNo: 1,
            description: task,
            estimatedHours: new D(hours),
          },
        });
        const amounts = {
          subtotal: total,
          discountAmount: new D(0),
          netAmount: total,
          taxAmount: new D(0),
          total,
        };
        const quote = await tx.quote.create({
          data: {
            companyId: company.id,
            branchId: branch.id,
            jobId: job.id,
            revision: 1,
            status: 'draft',
            currency: company.baseCurrency,
            ...amounts,
            createdBy: actor.id,
          },
        });
        const line = {
          lineNo: 1,
          kind: 'labour',
          description: task,
          hours: new D(hours),
          rate,
          amount: total,
        };
        await tx.quoteLine.create({
          data: { quoteId: quote.id, jobId: job.id, taskId: jobTask.id, ...line },
        });
        await tx.quote.update({
          where: { id: quote.id },
          data: {
            status: 'issued',
            number: `Q-DEMO-${i + 1}`,
            quoteDate: new Date('2026-11-27T00:00:00Z'),
            issuedAt: new Date('2026-11-27T09:30:00Z'),
            issuedBy: actor.id,
          },
        });
        await tx.quote.update({
          where: { id: quote.id },
          data: {
            status: 'approved',
            decidedAt: new Date('2026-11-27T10:00:00Z'),
            decidedBy: actor.id,
            authorizedByName: customer.name,
            authorizedVia: 'in_person',
          },
        });
        await tx.jobCard.update({
          where: { id: job.id },
          data: {
            status: delivered ? 'in_progress' : 'approved',
            authorizedByName: customer.name,
            authorizedVia: 'in_person',
            authorizedAt: new Date('2026-11-27T10:00:00Z'),
            authorizationRecordedBy: actor.id,
          },
        });
        if (!delivered) continue;

        await tx.jobTask.update({
          where: { id: jobTask.id },
          data: { status: 'done', doneAt: new Date('2026-11-28T12:00:00Z'), doneBy: actor.id },
        });
        await tx.jobCard.update({ where: { id: job.id }, data: { status: 'ready' } });

        const post = (
          sourceType: 'invoice' | 'payment',
          sourceId: string,
          description: string,
          debit: string,
          credit: string,
        ) =>
          postSystemJournal(tx, ctx, {
            companyId: company.id,
            branchId: branch.id,
            postingDate: '2026-11-28',
            description,
            currency: company.baseCurrency,
            sourceType,
            sourceId,
            lines: [
              { accountId: accounts.get(debit)!, debit: total, credit: new D(0), description },
              { accountId: accounts.get(credit)!, debit: new D(0), credit: total, description },
            ],
          });
        const invoiceId = randomUUID();
        const invoiceNumber = `INV-DEMO-${i + 1}`;
        const journal = await post('invoice', invoiceId, `${invoiceNumber} · ${number}`, '1101', '4001');
        await tx.invoice.create({
          data: {
            id: invoiceId,
            companyId: company.id,
            branchId: branch.id,
            jobId: job.id,
            quoteId: quote.id,
            kind: 'invoice',
            number: invoiceNumber,
            invoiceDate: new Date('2026-11-28T00:00:00Z'),
            currency: company.baseCurrency,
            customerId: customer.id,
            customerName: customer.name,
            ...amounts,
            pricesIncludeTax: false,
            journalId: journal.id,
            createdBy: actor.id,
          },
        });
        await tx.invoiceLine.create({ data: { invoiceId, ...line } });
        const paymentId = randomUUID();
        const receipt = `RC-DEMO-${i + 1}`;
        const paid = await post('payment', paymentId, `${receipt} · ${invoiceNumber}`, '1001', '1101');
        await tx.payment.create({
          data: {
            id: paymentId,
            companyId: company.id,
            branchId: branch.id,
            invoiceId,
            number: receipt,
            method: i === 0 ? 'cash' : 'card',
            amount: total,
            reference: 'DEMO-ONLY',
            idempotencyKey: `demo-seed:payment:${i + 1}`,
            journalId: paid.id,
            receivedBy: actor.id,
            receivedAt: new Date('2026-11-28T15:00:00Z'),
          },
        });
        await tx.jobCard.update({
          where: { id: job.id },
          data: {
            status: 'delivered',
            deliveredToName: customer.name,
            deliveredAt: new Date('2026-11-28T16:00:00Z'),
            odometerOut: 45040 + i * 12500,
          },
        });
      }
    });
  } finally {
    await prisma.$disconnect();
  }
  process.stdout.write('Synthetic demo sales data seeded successfully.\n');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
