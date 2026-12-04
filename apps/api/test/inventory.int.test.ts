import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { localTime } from '../src/workshop/scheduling';
import { api, bootApp, createUser, uid, type TestAuth } from './helpers';

// T-74 parts and stock: catalogue; receipts and adjustments at weighted average posted to the
// ledger; no negative stock (also under concurrency); repeated forms record once; stock value
// reconciles to the inventory account; database guarantees; branch scope.

let app: INestApplication;
let auth: TestAuth;
let prisma: PrismaClient;
let companyId: string;
const ids: Record<string, string> = {};
const tok: Record<string, string> = {};
const base = () => `/companies/${companyId}`;
type Part = {
  id: string;
  onHand: string;
  value: string;
  averageCost: string | null;
  branches: {
    branchCode: string;
    onHand: string;
    value: string;
    averageCost: string | null;
    canReceive: boolean;
    canAdjust: boolean;
  }[];
  movements: { number: string; kind: string; value: string; journalNumber: string }[];
};

async function person(name: string, permissions: string[], branch: string | null) {
  const role = (
    await api(app, tok.admin)
      .post(`${base()}/roles`, { code: `r-${uid()}`, name, permissions })
      .expect(201)
  ).body.id;
  const u = await createUser(prisma);
  await prisma.user.update({ where: { id: u.id }, data: { displayName: name } });
  await api(app, tok.admin)
    .post(`${base()}/role-assignments`, { userId: u.id, roleId: role, branchId: branch })
    .expect(201);
  tok[name] = await auth.sign(u.sub);
}
const a = (t: string) => api(app, tok[t]);
const receive = (
  t: string,
  part: string,
  branch: string,
  quantity: string,
  unitCost: string,
  key = randomUUID(),
) =>
  a(t).post(`${base()}/parts/${part}/receipts`, {
    branchId: ids[branch],
    quantity,
    unitCost,
    reference: 'DN-100',
    idempotencyKey: key,
  });
const adjust = (t: string, part: string, branch: string, body: object) =>
  a(t).post(`${base()}/parts/${part}/adjustments`, {
    branchId: ids[branch],
    idempotencyKey: randomUUID(),
    reason: 'Counted',
    ...body,
  });
const branchOf = (p: Part, code: string) => p.branches.find((b) => b.branchCode === code)!;

beforeAll(async () => {
  ({ app, auth, prisma } = await bootApp());
  const admin = await createUser(prisma, { platformAdmin: true });
  tok.admin = await auth.sign(admin.sub);
  companyId = (
    await api(app, tok.admin)
      .post('/companies', {
        code: `I${uid()}`,
        legalName: 'Stock fixture',
        baseCurrency: 'QAR',
        timezone: 'Asia/Qatar',
        initialAdminUserId: admin.id,
      })
      .expect(201)
  ).body.id;
  for (const code of ['DOH', 'WAK'])
    ids[code] = (await a('admin').post(`${base()}/branches`, { code, name: code }).expect(201)).body.id;
  await person('storekeeper', ['inventory.read', 'inventory.manage'], ids.DOH!);
  await person('counter', ['inventory.read', 'inventory.adjust'], ids.DOH!);
  await person('viewer', ['inventory.read'], ids.WAK!);
  const acct = async (code: string, type: string) =>
    (
      await a('admin')
        .post(`${base()}/accounts`, { code, name: `A${code}`, type, isPosting: true })
        .expect(201)
    ).body.id as string;
  ids.inv = await acct('1400', 'asset');
  ids.grni = await acct('2200', 'liability');
  ids.adj = await acct('5900', 'expense');
  const y = localTime(new Date(), 'Asia/Qatar').date.slice(0, 4);
  await a('admin')
    .post(`${base()}/fiscal-periods`, { name: `FY${y}`, startDate: `${y}-01-01`, endDate: `${y}-12-31` })
    .expect(201);
});

afterAll(async () => {
  await prisma.$disconnect();
  await app.close();
});

describe('catalogue', () => {
  it('company-wide stock managers add parts; SKUs are unique; SKU and unit never change', async () => {
    const body = { sku: 'oil-5w30', name: 'Engine oil 5W-30', unit: 'litre', brand: 'Mobil' };
    await a('storekeeper').post(`${base()}/parts`, body).expect(403); // branch-limited
    const p: Part = (await a('admin').post(`${base()}/parts`, body).expect(201)).body;
    expect(p).toMatchObject({ sku: 'OIL-5W30', onHand: '0.000', value: '0.00', averageCost: null });
    ids.oil = p.id;
    await a('admin').post(`${base()}/parts`, body).expect(409);
    ids.pad = (
      await a('admin')
        .post(`${base()}/parts`, { sku: 'PAD-F', name: 'Front brake pads', unit: 'set' })
        .expect(201)
    ).body.id;
    const list = (await a('viewer').get(`${base()}/parts?q=oil`).expect(200)).body;
    expect(list.parts.map((x: { sku: string }) => x.sku)).toEqual(['OIL-5W30']);
    expect(list.canCreate).toBe(false);
    await expect(prisma.part.update({ where: { id: ids.oil }, data: { sku: 'X' } })).rejects.toThrow(
      /part_identity_immutable/,
    );
  });
});

describe('receipts and adjustments', () => {
  it('nothing moves until the accountant chooses the stock accounts', async () => {
    expect((await receive('storekeeper', ids.oil!, 'DOH', '10', '8').expect(422)).body.detail).toMatch(
      /inventory account/,
    );
    await a('admin')
      .put(`${base()}/posting-settings`, {
        version: 0,
        labourRevenueAccountId: null,
        receivableAccountId: null,
        cashAccountId: null,
        cardAccountId: null,
        bankAccountId: null,
        inventoryAccountId: ids.inv,
        goodsReceivedAccountId: ids.grni,
        stockAdjustmentAccountId: ids.adj,
      })
      .expect(200);
  });

  it('receipts at cost move the weighted average and post Dr inventory, Cr goods received', async () => {
    await receive('counter', ids.oil!, 'DOH', '10', '8').expect(403);
    await receive('storekeeper', ids.oil!, 'WAK', '10', '8').expect(404);
    await a('storekeeper')
      .post(`${base()}/parts/${ids.oil}/receipts`, {
        branchId: ids.DOH,
        quantity: '1',
        unitCost: '1',
        reference: '',
        idempotencyKey: randomUUID(),
      })
      .expect(400);
    const key = randomUUID();
    await receive('storekeeper', ids.oil!, 'DOH', '20', '8.20', key).expect(201);
    const again: Part = (await receive('storekeeper', ids.oil!, 'DOH', '20', '8.20', key).expect(201)).body;
    expect(again.movements).toHaveLength(1); // the same form twice records once
    const p: Part = (await receive('storekeeper', ids.oil!, 'DOH', '10', '9.10').expect(201)).body;
    expect(branchOf(p, 'DOH')).toMatchObject({
      onHand: '30.000',
      value: '255.00',
      averageCost: '8.5000',
      canReceive: true,
    });
    expect(p.movements[0]).toMatchObject({ kind: 'receipt', value: '91.00' });
    const j = await prisma.journal.findFirstOrThrow({
      where: { sourceType: 'stock', companyId },
      orderBy: { postedAt: 'desc' },
      include: { lines: { include: { account: true }, orderBy: { lineNo: 'asc' } } },
    });
    expect(j.lines.map((l) => [l.account.code, l.debit.toFixed(2), l.credit.toFixed(2)])).toEqual([
      ['1400', '91.00', '0.00'],
      ['2200', '0.00', '91.00'],
    ]);
  });

  it('counted differences: out at the average, in at a given cost, always with a reason; never below zero', async () => {
    await adjust('storekeeper', ids.oil!, 'DOH', { direction: 'out', quantity: '1' }).expect(403); // no adjust permission
    await adjust('counter', ids.oil!, 'DOH', { direction: 'out', quantity: '1', reason: '' }).expect(400);
    await adjust('counter', ids.oil!, 'DOH', { direction: 'in', quantity: '1' }).expect(400); // found stock needs a cost
    expect(
      (await adjust('counter', ids.oil!, 'DOH', { direction: 'out', quantity: '31' }).expect(422)).body
        .detail,
    ).toMatch(/Only 30.000 on hand/);
    let p: Part = (
      await adjust('counter', ids.oil!, 'DOH', {
        direction: 'out',
        quantity: '1.5',
        reason: 'Spilled',
      }).expect(201)
    ).body;
    expect(branchOf(p, 'DOH')).toMatchObject({ onHand: '28.500', value: '242.25' }); // 1.5 × 8.5 = 12.75
    p = (
      await adjust('counter', ids.oil!, 'DOH', {
        direction: 'in',
        quantity: '0.5',
        unitCost: '8.5',
        reason: 'Found a part bottle',
      }).expect(201)
    ).body;
    expect(branchOf(p, 'DOH')).toMatchObject({ onHand: '29.000', value: '246.50' });
    const out = await prisma.journal.findFirstOrThrow({
      where: { companyId, description: { contains: 'Spilled' } },
      include: { lines: { include: { account: true }, orderBy: { lineNo: 'asc' } } },
    });
    expect(out.lines.map((l) => [l.account.code, l.debit.toFixed(2), l.credit.toFixed(2)])).toEqual([
      ['5900', '12.75', '0.00'],
      ['1400', '0.00', '12.75'],
    ]);
  });

  it('two people taking the last units at the same moment: one succeeds, stock stays at zero', async () => {
    await receive('storekeeper', ids.pad!, 'DOH', '1', '120').expect(201);
    const r = await Promise.all([
      adjust('counter', ids.pad!, 'DOH', { direction: 'out', quantity: '1', reason: 'Damaged box' }),
      adjust('counter', ids.pad!, 'DOH', { direction: 'out', quantity: '1', reason: 'Damaged box' }),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 422]);
    const s = await prisma.stock.findUniqueOrThrow({
      where: { branchId_partId: { branchId: ids.DOH!, partId: ids.pad! } },
    });
    expect([s.onHand.toFixed(3), s.value.toFixed(2)]).toEqual(['0.000', '0.00']);
  });
});

describe('valuation and guarantees', () => {
  it('stock value reconciles to the inventory account', async () => {
    const v = (await a('admin').get(`${base()}/inventory/valuation`).expect(200)).body;
    expect(v).toMatchObject({ totalValue: '246.50', ledgerBalance: '246.50', reconciled: true });
    expect(v.rows).toEqual([
      expect.objectContaining({ sku: 'OIL-5W30', onHand: '29.000', averageCost: '8.5000', value: '246.50' }),
    ]);
    const wak = (await a('viewer').get(`${base()}/inventory/valuation`).expect(200)).body;
    expect(wak).toMatchObject({ totalValue: '0.00', rows: [] });
    await a('viewer').get(`${base()}/inventory/valuation?branchId=${ids.DOH}`).expect(404);
  });

  it('balances change only with a movement; movements never change; no negative stock', async () => {
    await expect(
      prisma.$executeRaw`UPDATE inventory.stock SET on_hand = 100 WHERE part_id = ${ids.oil}::uuid`,
    ).rejects.toThrow(/stock_change_without_movement/);
    await expect(
      prisma.$executeRaw`UPDATE inventory.stock_movement SET value = 1 WHERE part_id = ${ids.oil}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`DELETE FROM inventory.stock WHERE part_id = ${ids.oil}::uuid`,
    ).rejects.toThrow(/stock_immutable/);
    await expect(
      prisma.$executeRaw`INSERT INTO inventory.stock (company_id, branch_id, part_id, on_hand, value) VALUES (${companyId}::uuid, ${ids.WAK}::uuid, ${ids.oil}::uuid, 5, 10)`,
    ).rejects.toThrow(/stock_starts_empty/);
  });
});

describe('part categories', () => {
  type Category = { id: string; name: string; active: boolean; version: number; partCount: number };
  const categories = async (t: string) =>
    (await a(t).get(`${base()}/part-categories`).expect(200)).body as {
      categories: Category[];
      canManage: boolean;
    };

  it('are added by company-wide stock managers only, once per name', async () => {
    await a('viewer').post(`${base()}/part-categories`, { name: 'Brakes' }).expect(403);
    await a('storekeeper').post(`${base()}/part-categories`, { name: 'Brakes' }).expect(403);
    await a('admin').post(`${base()}/part-categories`, { name: 'Brakes', nameAr: 'الفرامل' }).expect(201);
    await a('admin').post(`${base()}/part-categories`, { name: 'BRAKES' }).expect(409);
    await a('admin').post(`${base()}/part-categories`, { name: '  ' }).expect(400);
    const seen = await categories('viewer');
    expect(seen.canManage).toBe(false);
    expect(seen.categories).toHaveLength(1);
    ids.brakes = seen.categories[0]!.id;
  });

  it('group parts, filter the list and are checked on assignment', async () => {
    const part = (
      await a('admin')
        .post(`${base()}/parts`, { sku: 'CAT-1', name: 'Brake pad', unit: 'set', categoryId: ids.brakes })
        .expect(201)
    ).body;
    expect(part.categoryName).toBe('Brakes');
    await a('admin').post(`${base()}/parts`, { sku: 'CAT-2', name: 'Loose', unit: 'each' }).expect(201);
    const skus = async (query: string) =>
      (await a('admin').get(`${base()}/parts?${query}`).expect(200)).body.parts.map(
        (x: { sku: string }) => x.sku,
      );
    expect(await skus(`categoryId=${ids.brakes}`)).toEqual(['CAT-1']);
    expect(await skus('categoryId=none')).toContain('CAT-2');
    expect(await skus('categoryId=none')).not.toContain('CAT-1');
    await a('admin')
      .post(`${base()}/parts`, { sku: 'CAT-3', name: 'x', unit: 'each', categoryId: randomUUID() })
      .expect(422);

    // Left out: unchanged. Null: removed.
    const patch = (body: object) => a('admin').patch(`${base()}/parts/${part.id}`, body);
    const kept = (await patch({ version: 1, name: 'Brake pad', active: true }).expect(200)).body;
    expect(kept.categoryId).toBe(ids.brakes);

    // Switched off: the part keeps it, but it cannot be chosen again.
    const [brakes] = (await categories('admin')).categories;
    expect(brakes!.partCount).toBe(1);
    await a('admin')
      .patch(`${base()}/part-categories/${ids.brakes}`, {
        version: brakes!.version,
        name: 'Brakes',
        active: false,
      })
      .expect(200);
    await patch({ version: 2, name: 'Brake pad', active: true, categoryId: ids.brakes }).expect(200);
    const removed = (
      await patch({ version: 3, name: 'Brake pad', active: true, categoryId: null }).expect(200)
    ).body;
    expect(removed.categoryId).toBeNull();
    await patch({ version: 4, name: 'Brake pad', active: true, categoryId: ids.brakes }).expect(422);
    await a('admin')
      .patch(`${base()}/part-categories/${ids.brakes}`, {
        version: brakes!.version,
        name: 'Stale',
        active: true,
      })
      .expect(409);
  });

  it('filter by brand, stock and reorder point, and count each choice', async () => {
    const add = async (sku: string, brand: string) =>
      (await a('admin').post(`${base()}/parts`, { sku, name: 'Filtered', brand, unit: 'each' }).expect(201))
        .body.id as string;
    const held = await add('FAC-1', 'Nordfil');
    const empty = await add('FAC-2', 'Nordfil');
    await add('FAC-3', 'Voltix');
    await receive('admin', held, 'DOH', '4', '10').expect(201);
    await a('admin')
      .put(`${base()}/parts/${held}/reorder-levels/${ids.DOH}`, { minQuantity: '5', reorderQuantity: '5' })
      .expect(200);
    const list = async (query: string, t = 'admin') =>
      (await a(t).get(`${base()}/parts?q=Filtered&${query}`).expect(200)).body;
    const skus = async (query: string, t = 'admin') =>
      (await list(query, t)).parts.map((x: { sku: string }) => x.sku);

    expect(await skus('brand=Nordfil')).toEqual(['FAC-1', 'FAC-2']);
    expect(await skus('stock=in')).toEqual(['FAC-1']);
    expect(await skus('stock=none')).toEqual(['FAC-2', 'FAC-3']);
    expect(await skus('stock=reorder')).toEqual(['FAC-1']);
    expect(await skus(`stock=in&branchId=${ids.WAK}`)).toEqual([]);
    // A viewer at the other branch sees no stock there, and cannot ask about this one.
    expect(await skus('stock=in', 'viewer')).toEqual([]);
    await a('viewer').get(`${base()}/parts?branchId=${ids.DOH}`).expect(404);
    await a('admin').get(`${base()}/parts?stock=plenty`).expect(400);

    // Each count applies every other filter, not its own.
    const nordfil = await list('brand=Nordfil&stock=none');
    expect(nordfil.total).toBe(1);
    expect(nordfil.parts[0].id).toBe(empty);
    expect(nordfil.facets.stock).toEqual({ all: 2, in: 1, none: 1, reorder: 1 });
    expect(nordfil.facets.brands).toEqual([
      { brand: 'Nordfil', count: 1 },
      { brand: 'Voltix', count: 1 },
    ]);
    expect(nordfil.facets.categories).toEqual([{ categoryId: null, count: 1 }]);
    expect((await list('stock=reorder')).parts[0].needsReorder).toBe(true);
  });

  it('add up their stock to the valuation, within the caller’s branches', async () => {
    const read = async (path: string, t = 'admin') => (await a(t).get(`${base()}/${path}`).expect(200)).body;
    const cats = await read('part-categories');
    const value = await read('inventory/valuation');
    const sum = (xs: string[]) => xs.reduce((n, x) => n + Number(x), 0).toFixed(2);
    expect(cats.totalValue).toBe(value.totalValue);
    expect(
      sum([
        cats.uncategorised.stockValue,
        ...cats.categories.map((c: { stockValue: string }) => c.stockValue),
      ]),
    ).toBe(value.totalValue);
    expect(sum(value.categories.map((c: { value: string }) => c.value))).toBe(value.totalValue);
    expect((await read('part-categories', 'viewer')).totalValue).toBe(
      (await read('inventory/valuation', 'viewer')).totalValue,
    );
  });

  it('stay inside their company, also in the database', async () => {
    const owner = await createUser(prisma);
    const other = (
      await api(app, tok.admin)
        .post('/companies', {
          code: `J${uid()}`,
          legalName: 'Other company',
          baseCurrency: 'QAR',
          timezone: 'Asia/Qatar',
          initialAdminUserId: owner.id,
        })
        .expect(201)
    ).body.id as string;
    const foreign = await prisma.partCategory.create({ data: { companyId: other, name: 'Foreign' } });
    await a('admin')
      .post(`${base()}/parts`, { sku: 'CAT-4', name: 'x', unit: 'each', categoryId: foreign.id })
      .expect(422);
    await expect(
      prisma.part.create({
        data: { companyId, sku: 'CAT-5', name: 'x', unit: 'each', categoryId: foreign.id },
      }),
    ).rejects.toThrow();
  });
});
