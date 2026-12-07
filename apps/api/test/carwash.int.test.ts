import { ExportService } from '../src/exports/export.service';
import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { localTime } from '../src/workshop/scheduling';
import { api, bootApp, createUser, uid, type TestAuth } from './helpers';

// Car wash slice 1 (docs/CAR_WASH.md): catalog and prices, wash stations, orders through every
// status, the branch quality check, permissions and branch scope, repeated and simultaneous
// requests, and the database's own guarantees.

let app: INestApplication;
let auth: TestAuth;
let prisma: PrismaClient;
let companyId: string;
const ids: Record<string, string> = {};
const tok: Record<string, string> = {};
const base = () => `/companies/${companyId}`;

type Order = {
  id: string;
  number: string;
  status: string;
  paused: boolean;
  version: number;
  total: string;
  stationId: string | null;
  staffIds: string[];
  actions: string[];
  lines: { name: string; price: string }[];
  events: { kind: string; note: string | null }[];
};
type Board = {
  qcMode: string;
  settingVersion: number;
  canOrder: boolean;
  canSetup: boolean;
  stations: { id: string; code: string; version: number; orderNumber: string | null }[];
  staff: { id: string }[];
  orders: { number: string; status: string; actions: string[] }[];
};
type Services = { services: { id: string; code: string; version: number; prices: unknown[] }[] };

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
  ids[name] = u.id;
  tok[name] = await auth.sign(u.sub);
}
const post = (t: string, path: string, body: object) => api(app, tok[t]).post(`${base()}${path}`, body);
const get = (t: string, path: string) => api(app, tok[t]).get(`${base()}${path}`);
const board = async (t = 'cashier', branch = ids.DOH): Promise<Board> =>
  (await get(t, `/branches/${branch}/wash-board`).expect(200)).body;
const order = async (id: string, t = 'cashier'): Promise<Order> =>
  (await get(t, `/wash-orders/${id}`).expect(200)).body;
/** Sends an action with the order's current version and checks the response status. */
async function act(t: string, id: string, action: string, status = 200, extra: object = {}) {
  const { version } = await order(id);
  return post(t, `/wash-orders/${id}/actions`, { action, version, ...extra }).expect(status);
}
const request = (extra: object = {}) => ({
  idempotencyKey: randomUUID(),
  vehicleId: ids.vehicle,
  vehicleClass: 'suv_small',
  serviceIds: [ids.BODY],
  ...extra,
});
async function newOrder(extra: object = {}): Promise<Order> {
  return (await post('cashier', `/branches/${ids.DOH}/wash-orders`, request(extra)).expect(201)).body;
}
async function setQc(qcMode: string) {
  const b = await board('boss');
  await api(app, tok.boss)
    .put(`${base()}/branches/${ids.DOH}/wash-setting`, { version: b.settingVersion, qcMode })
    .expect(200);
}

beforeAll(async () => {
  ({ app, auth, prisma } = await bootApp());
  const admin = await createUser(prisma, { platformAdmin: true });
  tok.admin = await auth.sign(admin.sub);
  companyId = (
    await api(app, tok.admin)
      .post('/companies', {
        code: `W${uid()}`,
        legalName: 'Car wash fixture',
        baseCurrency: 'QAR',
        timezone: 'Asia/Qatar',
        initialAdminUserId: admin.id,
      })
      .expect(201)
  ).body.id;
  for (const code of ['DOH', 'WAK'])
    ids[code] = (
      await api(app, tok.admin).post(`${base()}/branches`, { code, name: code }).expect(201)
    ).body.id;
  const read = ['carwash.read'];
  const cashier = [...read, 'carwash.order.manage', 'crm.customer.read', 'crm.customer.manage'];
  await person('boss', [...cashier, 'carwash.setup.manage'], null);
  await person('cashier', cashier, ids.DOH!);
  await person('ali', [...read, 'carwash.order.work'], ids.DOH!);
  await person('sam', [...read, 'carwash.order.work'], ids.DOH!);
  await person('checker', [...read, 'carwash.order.qc'], ids.DOH!);
  await person('branchSetup', [...read, 'carwash.setup.manage'], ids.DOH!);
  await person('wak', cashier, ids.WAK!);
  await person('outsider', ['crm.customer.read'], ids.DOH!);
  const c = (await post('cashier', '/customers', { name: 'Walk In', phone: '+97455550707' }).expect(201)).body
    .id;
  ids.vehicle = (
    await post('cashier', '/vehicles', {
      customerId: c,
      plate: `CW ${uid().slice(0, 4)}`,
      make: 'Nissan',
      model: 'X-Terra',
    }).expect(201)
  ).body.id;
});

afterAll(async () => {
  await prisma.$disconnect();
  await app.close();
});

describe('services and stations', () => {
  it('only company-wide car wash managers keep the catalog; prices are per vehicle class', async () => {
    const body = {
      code: 'body',
      kind: 'wash',
      name: 'Body wash',
      nameAr: 'غسيل خارجي',
      durationMinutes: 20,
      prices: [
        { vehicleClass: 'saloon', price: '25' },
        { vehicleClass: 'suv_small', price: '30' },
      ],
    };
    await post('cashier', '/wash-services', body).expect(403);
    await post('branchSetup', '/wash-services', body).expect(403);
    await get('outsider', '/wash-services').expect(403);
    await post('boss', '/wash-services', body).expect(201);
    expect((await post('boss', '/wash-services', body).expect(409)).body.detail).toMatch(/already exists/);
    await post('boss', '/wash-services', {
      code: 'VAC',
      kind: 'addon',
      name: 'Vacuum',
      durationMinutes: 10,
      prices: [{ vehicleClass: 'suv_small', price: '10.50' }],
    }).expect(201);
    let list: Services = (await get('boss', '/wash-services').expect(200)).body;
    ids.BODY = list.services.find((s) => s.code === 'BODY')!.id;
    ids.VAC = list.services.find((s) => s.code === 'VAC')!.id;
    await post('boss', '/wash-services', {
      code: 'FULL',
      kind: 'package',
      name: 'Full wash',
      durationMinutes: 30,
      prices: [{ vehicleClass: 'suv_small', price: '35' }],
      includes: [ids.BODY, ids.VAC],
    }).expect(201);
    list = (await get('boss', '/wash-services').expect(200)).body;
    ids.FULL = list.services.find((s) => s.code === 'FULL')!.id;
    // A package never holds a package; only a package holds services.
    for (const [kind, includes] of [
      ['package', [ids.FULL]],
      ['wash', [ids.BODY]],
    ] as const)
      await post('boss', '/wash-services', {
        code: `X-${uid().slice(0, 4)}`,
        kind,
        name: 'Wrong',
        durationMinutes: 5,
        prices: [],
        includes,
      }).expect(422);
  });

  it('branch car wash managers add stations; they are not workshop bays', async () => {
    const station = { code: 'W1', name: 'Wash 1' };
    await post('cashier', `/branches/${ids.DOH}/wash-stations`, station).expect(403);
    await post('wak', `/branches/${ids.DOH}/wash-stations`, station).expect(404);
    await post('branchSetup', `/branches/${ids.DOH}/wash-stations`, station).expect(201);
    await post('branchSetup', `/branches/${ids.DOH}/wash-stations`, { code: 'W2', name: 'Wash 2' }).expect(
      201,
    );
    const b = await board();
    expect(b.stations.map((s) => s.code)).toEqual(['W1', 'W2']);
    expect([b.canOrder, b.canSetup, b.qcMode, b.settingVersion]).toEqual([true, false, 'anyone', 0]);
    expect(b.staff.map((s) => s.id)).toEqual(expect.arrayContaining([ids.ali, ids.sam]));
    expect(b.staff.map((s) => s.id)).not.toContain(ids.cashier);
    ids.W1 = b.stations[0]!.id;
    ids.W2 = b.stations[1]!.id;
    const bays = (await get('admin', `/branches/${ids.DOH}/bays`).expect(200)).body;
    expect(bays.bays).toEqual([]);
    await api(app, tok.admin)
      .patch(`${base()}/bays/${ids.W1}`, { version: 1, name: 'Not a bay', active: false })
      .expect(404);
  });
});

describe('a wash from the counter to hand-over', () => {
  it('prices come from the catalog; the same request makes one order', async () => {
    const body = request({ serviceIds: [ids.BODY, ids.VAC] });
    await post('ali', `/branches/${ids.DOH}/wash-orders`, body).expect(403);
    await post('wak', `/branches/${ids.DOH}/wash-orders`, body).expect(404);
    const [a, b] = await Promise.all(
      [0, 1].map(() => post('cashier', `/branches/${ids.DOH}/wash-orders`, { ...body, total: '1.00' })),
    );
    expect([a!.status, b!.status]).toEqual([201, 201]);
    expect(a!.body.id).toBe(b!.body.id);
    const o: Order = a!.body;
    expect(o.number).toMatch(/^CW-\d{4}-000001$/);
    expect([o.status, o.total]).toEqual(['waiting', '40.50']);
    expect(o.lines.map((l) => [l.name, l.price])).toEqual([
      ['Body wash', '30.00'],
      ['Vacuum', '10.50'],
    ]);
    await post('cashier', `/branches/${ids.DOH}/wash-orders`, { ...body, serviceIds: [ids.BODY] }).expect(
      409,
    );
    expect(await prisma.washOrder.count({ where: { companyId } })).toBe(1);
    ids.first = o.id;
    const none = await post(
      'cashier',
      `/branches/${ids.DOH}/wash-orders`,
      request({ vehicleClass: 'truck' }),
    ).expect(422);
    expect(none.body.detail).toMatch(/no price/);
  });

  it('moves through every status, with the washer on their own order only', async () => {
    const id = ids.first!;
    await act('ali', id, 'assign', 403, { staffIds: [ids.ali], stationId: 'auto' });
    await act('cashier', id, 'assign', 422, { staffIds: [ids.cashier], stationId: 'auto' });
    await act('cashier', id, 'assign', 200, { staffIds: [ids.ali], stationId: 'auto' });
    expect((await order(id)).stationId).toBe(ids.W1);
    await act('sam', id, 'start', 403);
    await act('ali', id, 'start');
    await act('ali', id, 'pause');
    expect((await act('ali', id, 'finish', 409)).body.detail).toMatch(/paused/);
    await act('ali', id, 'resume');
    await act('ali', id, 'finish');
    expect((await order(id)).status).toBe('quality_check');
    await act('checker', id, 'fail', 400);
    await act('checker', id, 'fail', 200, { reason: 'Wheels still dirty' });
    expect((await order(id)).status).toBe('washing');
    await act('ali', id, 'finish');
    await act('ali', id, 'pass'); // the branch lets any washer approve
    expect((await order(id)).status).toBe('ready');
    expect((await board()).stations[0]!.orderNumber).toBeNull();
    await act('cashier', id, 'release', 403, { reason: 'Pays tomorrow' });
    await act('boss', id, 'release', 200, { reason: 'Pays tomorrow' });
    const done = await order(id);
    expect([done.status, done.actions]).toEqual(['completed', []]);
    expect(done.events.map((e) => e.kind)).toEqual([
      'created',
      'assigned',
      'started',
      'paused',
      'resumed',
      'finished',
      'qc_failed',
      'finished',
      'qc_passed',
      'released',
    ]);
    await act('boss', id, 'cancel', 409, { reason: 'Too late' });
    const audit = await prisma.auditEvent.count({
      where: { companyId, entityType: 'wash_order', entityId: id },
    });
    expect(audit).toBeGreaterThanOrEqual(9);
  });

  it('a second-person branch refuses whoever washed or finished the car', async () => {
    await setQc('second_person');
    const o = await newOrder({ staffIds: [ids.sam], stationId: ids.W1 });
    expect(o.status).toBe('assigned');
    await act('sam', o.id, 'start');
    await act('boss', o.id, 'finish');
    await act('sam', o.id, 'pass', 403);
    await act('boss', o.id, 'pass', 403);
    await act('checker', o.id, 'pass');
    await act('boss', o.id, 'release', 200, { reason: 'Staff car' });
  });

  it('a branch without a check goes straight to ready; orders keep the rule they were made under', async () => {
    const before = await newOrder();
    await setQc('none');
    const o = await newOrder({ staffIds: [ids.ali], stationId: 'auto' });
    await act('ali', o.id, 'start');
    await act('ali', o.id, 'finish');
    expect((await order(o.id)).status).toBe('ready');
    await act('cashier', before.id, 'assign', 200, { staffIds: [ids.ali], stationId: 'auto' });
    await act('ali', before.id, 'start');
    await act('ali', before.id, 'finish');
    expect((await order(before.id)).status).toBe('quality_check');
    await act('checker', before.id, 'pass');
    await setQc('anyone');
  });

  it('cancels before washing ends, freeing the station; stale versions are refused', async () => {
    const o = await newOrder({ staffIds: [ids.ali], stationId: ids.W2 });
    await act('cashier', o.id, 'unassign');
    expect([(await order(o.id)).staffIds, (await order(o.id)).stationId]).toEqual([[], null]);
    await post('cashier', `/wash-orders/${o.id}/actions`, {
      action: 'cancel',
      version: 1,
      reason: 'Left',
    }).expect(409);
    await act('cashier', o.id, 'cancel', 200, { reason: 'Customer left' });
    expect((await order(o.id)).status).toBe('cancelled');
    await get('wak', `/wash-orders/${o.id}`).expect(404);
    const history = (await get('cashier', `/branches/${ids.DOH}/wash-orders?status=cancelled`).expect(200))
      .body;
    expect(history.total).toBe(1);
  });
});

describe('stations under pressure', () => {
  it('never puts two cars on one station, however many ask at once', async () => {
    const waiting = [await newOrder(), await newOrder(), await newOrder()];
    const results = await Promise.all(
      waiting.map((o) =>
        post('cashier', `/wash-orders/${o.id}/actions`, {
          action: 'assign',
          version: o.version,
          staffIds: [ids.ali],
          stationId: 'auto',
        }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 409]);
    const on = results.filter((r) => r.status === 200).map((r) => r.body.stationId);
    expect(new Set(on).size).toBe(2);
    const b = await board('branchSetup');
    const w1 = b.stations[0]!;
    await api(app, tok.branchSetup)
      .patch(`${base()}/wash-stations/${w1.id}`, { version: w1.version, name: 'Wash 1', active: false })
      .expect(409);
    // The same action twice at once changes the order once.
    const assigned: Order = results.find((r) => r.status === 200)!.body;
    const twice = await Promise.all(
      [0, 1].map(() =>
        post('ali', `/wash-orders/${assigned.id}/actions`, { action: 'start', version: assigned.version }),
      ),
    );
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});

describe('invoice, payment and hand-over', () => {
  const today = localTime(new Date(), 'Asia/Qatar').date;
  const year = today.slice(0, 4);
  type Money = {
    total: string;
    taxAmount: string;
    discountAmount: string;
    discountVersion: number;
    discountNeedsApproval: boolean;
    free: boolean;
    canInvoice: boolean;
    canApproveDiscount: boolean;
    balance: string | null;
    missingAccounts: string[];
    documents: { id: string; number: string; kind: string; credited: boolean; total: string }[];
  };
  const money = async (id: string, t = 'till'): Promise<Money> =>
    (await get(t, `/wash-orders/${id}/billing`).expect(200)).body;
  const discount = async (id: string, pct: string, t = 'till', status = 200, reason = 'Staff car') => {
    const { discountVersion } = await money(id);
    return api(app, tok[t])
      .put(`${base()}/wash-orders/${id}/discount`, { version: discountVersion, discountPct: pct, reason })
      .expect(status);
  };
  const invoice = (id: string, total: string, t = 'till') =>
    post(t, `/wash-orders/${id}/invoices`, { total });
  const pay = (invoiceId: string, amount: string, key = randomUUID(), t = 'till') =>
    post(t, `/wash-invoices/${invoiceId}/payments`, { method: 'cash', amount, idempotencyKey: key });
  /** An order for one body wash taken to "ready" on its own station. */
  async function readyOrder(): Promise<Order> {
    const o = await newOrder({ staffIds: [ids.ali], stationId: ids.till });
    await act('ali', o.id, 'start');
    await act('ali', o.id, 'finish');
    return order(o.id);
  }

  beforeAll(async () => {
    const counter = ['carwash.read', 'carwash.order.manage', 'billing.invoice.manage'];
    await person('till', counter, ids.DOH!);
    await person('owner', [...counter, 'workshop.pricing.manage', 'carwash.setup.manage'], null);
    ids.till = (
      await post('boss', `/branches/${ids.DOH}/wash-stations`, { code: 'W7', name: 'Till bay' }).expect(201)
    ).body.stations.find((x: { code: string }) => x.code === 'W7').id;
    await setQc('none');
    const acct = async (code: string, type: string) =>
      (await post('admin', '/accounts', { code, name: `A${code}`, type, isPosting: true }).expect(201)).body
        .id as string;
    for (const [k, code, type] of [
      ['cash', '1100', 'asset'],
      ['card', '1150', 'asset'],
      ['ar', '1200', 'asset'],
      ['bank', '1300', 'asset'],
      ['tax', '2100', 'liability'],
      ['labour', '4000', 'revenue'],
      ['washRev', '4200', 'revenue'],
    ] as const)
      ids[k] = await acct(code, type);
    await post('admin', '/fiscal-periods', {
      name: `FY${year}`,
      startDate: `${year}-01-01`,
      endDate: `${year}-12-31`,
    }).expect(201);
    const t5 = (
      await post('admin', '/tax/codes', { code: 'T5', name: 'Test 5 %', outputAccountId: ids.tax }).expect(
        201,
      )
    ).body.codes[0].id;
    await post('admin', `/tax/codes/${t5}/rates`, { rate: '5', effectiveFrom: today }).expect(201);
    await api(app, tok.admin)
      .put(`${base()}/tax/settings`, { version: 0, pricesIncludeTax: false, defaultTaxCodeId: t5 })
      .expect(200);
    await api(app, tok.admin)
      .put(`${base()}/pricing/settings`, { version: 0, managerDiscountLimitPct: '10' })
      .expect(200);
  });

  it('invoices a ready wash in its own series, posts it, takes payment once, then hands over', async () => {
    const o = await readyOrder();
    const price = Number(o.total);
    const gross = (price * 1.05).toFixed(2);
    let m = await money(o.id);
    expect(m).toMatchObject({ total: gross, canInvoice: true, balance: null });
    expect(m.missingAccounts).toContain('washRevenue');
    expect((await invoice(o.id, gross).expect(422)).body.detail).toMatch(/accountant/);
    await api(app, tok.admin)
      .put(`${base()}/posting-settings`, {
        version: 0,
        labourRevenueAccountId: ids.labour,
        receivableAccountId: ids.ar,
        cashAccountId: ids.cash,
        cardAccountId: ids.card,
        bankAccountId: ids.bank,
        washRevenueAccountId: ids.washRev,
      })
      .expect(200);
    // Not paid: the counter cannot hand it over.
    await act('till', o.id, 'collect', 409);
    await invoice(o.id, gross, 'cashier').expect(403);
    await invoice(o.id, '1.00').expect(409);
    const both = await Promise.all([invoice(o.id, gross), invoice(o.id, gross)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    m = await money(o.id);
    const inv = m.documents[0]!;
    expect(inv).toMatchObject({ number: `CWI-${year}-000001`, kind: 'invoice', total: gross });
    const row = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(row.jobId).toBeNull();
    const lines = await prisma.journalLine.findMany({ where: { journalId: row.journalId } });
    const net = (acc: string) =>
      lines.filter((l) => l.accountId === acc).reduce((n, l) => n + Number(l.debit) - Number(l.credit), 0);
    expect(net(ids.ar!)).toBeCloseTo(Number(gross), 2);
    expect(net(ids.washRev!)).toBeCloseTo(-price, 2);
    expect(net(ids.tax!)).toBeCloseTo(price - Number(gross), 2);
    await discount(o.id, '5', 'till', 409);
    // The job endpoints never touch a wash invoice.
    await post('admin', `/invoices/${inv.id}/payments`, {
      method: 'cash',
      amount: '1.00',
      idempotencyKey: randomUUID(),
    }).expect(404);
    const key = randomUUID();
    await pay(inv.id, '10.00').expect(200);
    await act('till', o.id, 'collect', 409);
    const rest = (Number(gross) - 10).toFixed(2);
    const twice = await Promise.all([pay(inv.id, rest, key), pay(inv.id, rest, key)]);
    expect(twice.map((r) => r.status).filter((x) => x === 200).length).toBeGreaterThan(0);
    expect((await pay(inv.id, rest, key).expect(200)).body.balance).toBe('0.00');
    expect(await prisma.payment.count({ where: { invoiceId: inv.id } })).toBe(2);
    await pay(inv.id, '1.00').expect(422);
    await post('till', `/wash-invoices/${inv.id}/credit-note`, { reason: 'Mistake' }).expect(409);
    const done: Order = (await act('till', o.id, 'collect')).body;
    expect(done.status).toBe('completed');
    expect(done.events.map((e) => e.kind)).toEqual(expect.arrayContaining(['invoiced', 'paid', 'collected']));
    const report = (await get('admin', `/reports/sales?from=${today}&to=${today}`).expect(200)).body;
    expect(report).toMatchObject({
      washRevenue: price.toFixed(2),
      sales: price.toFixed(2),
      otherRevenue: '0.00',
    });
  });

  it('applies the discount limit: a second owner-level person approves what is above it', async () => {
    const o = await readyOrder();
    await discount(o.id, '10');
    expect(await money(o.id)).toMatchObject({ discountNeedsApproval: false, canInvoice: true });
    await discount(o.id, '5', 'till', 400, '');
    await discount(o.id, '100', 'owner');
    let m = await money(o.id, 'owner');
    expect(m).toMatchObject({
      discountNeedsApproval: true,
      canInvoice: false,
      canApproveDiscount: false,
      free: false,
    });
    await act('till', o.id, 'collect', 409);
    const approve = (t: string, status: number) =>
      post(t, `/wash-orders/${o.id}/discount/approval`, { version: m.discountVersion }).expect(status);
    await approve('till', 403);
    await approve('owner', 403);
    await discount(o.id, '100', 'till');
    m = await money(o.id, 'owner');
    expect(m.canApproveDiscount).toBe(true);
    await approve('owner', 200);
    m = await money(o.id);
    expect(m).toMatchObject({ free: true, total: '0.00', canInvoice: false });
    await invoice(o.id, '0.00').expect(422);
    const done: Order = (await act('till', o.id, 'collect')).body;
    expect(done.status).toBe('completed');
    expect(await prisma.invoice.count({ where: { washOrderId: o.id } })).toBe(0);
    await discount(o.id, '0', 'till', 409);
  });

  it('releases unpaid, invoices later, cancels by credit note and invoices again', async () => {
    const o = await readyOrder();
    const gross = (Number(o.total) * 1.05).toFixed(2);
    await act('owner', o.id, 'release', 200, { reason: 'Pays on Friday' });
    await invoice(o.id, gross).expect(201);
    const first = (await money(o.id)).documents[0]!;
    await post('till', `/wash-invoices/${first.id}/credit-note`, { reason: 'Wrong name' }).expect(200);
    await invoice(o.id, gross).expect(201);
    const m = await money(o.id);
    expect(m.documents.map((d) => d.kind).sort()).toEqual(['credit_note', 'invoice', 'invoice']);
    expect(m.balance).toBe(gross);
  });

  it('is also enforced by the database', async () => {
    const o = await readyOrder();
    const sql = (q: string) => prisma.$executeRawUnsafe(q);
    await expect(
      sql(`UPDATE carwash.wash_order SET status = 'completed', collected_by = '${ids.till}'::uuid,
           collected_at = now(), closed_at = now() WHERE id = '${o.id}'`),
    ).rejects.toThrow(/wash_collect_unpaid/);
    await discount(o.id, '50', 'till');
    await expect(
      sql(`UPDATE carwash.discount SET approved_by = set_by, approved_at = now() WHERE order_id = '${o.id}'`),
    ).rejects.toThrow(/discount_not_self_approved/);
    await expect(sql(`DELETE FROM carwash.discount WHERE order_id = '${o.id}'`)).rejects.toThrow(
      /discount_delete_forbidden/,
    );
    const inv = await prisma.invoice.findFirstOrThrow({ where: { companyId, washOrderId: { not: null } } });
    await expect(
      sql(`UPDATE workshop.invoice SET wash_order_id = '${o.id}' WHERE id = '${inv.id}'`),
    ).rejects.toThrow(/invoice_immutable/);
  });

  describe('consumables', () => {
    type Materials = {
      canIssue: boolean;
      totalCost: string | null;
      materials: {
        sku: string;
        quantity: string;
        status: string;
        problem: string | null;
        movementNumber: string | null;
        cost: string | null;
      }[];
    };
    const materials = async (id: string, t = 'owner'): Promise<Materials> =>
      (await get(t, `/wash-orders/${id}/materials`).expect(200)).body;
    const record = (id: string, t = 'till') => post(t, `/wash-orders/${id}/materials/issue`, {});
    const saveRules = async (service: string, list: object[], t = 'boss') => {
      const rules = (await get('boss', '/wash-materials').expect(200)).body;
      const { version } = rules.services.find((x: { serviceId: string }) => x.serviceId === service);
      return api(app, tok[t]).put(`${base()}/wash-services/${service}/materials`, {
        version,
        materials: list,
      });
    };
    const receive = (part: string, quantity: string) =>
      post('admin', `/parts/${part}/receipts`, {
        branchId: ids.DOH,
        quantity,
        unitCost: '8',
        reference: 'DN-1',
        idempotencyKey: randomUUID(),
      }).expect(201);
    const onHand = async (part: string) =>
      (
        await prisma.stock.findUnique({ where: { branchId_partId: { branchId: ids.DOH!, partId: part } } })
      )?.onHand.toFixed(3) ?? '0.000';
    const run = async (id: string) => {
      await act('ali', id, 'start');
      await act('ali', id, 'finish');
    };
    const washing = (serviceIds: string[]) =>
      newOrder({ serviceIds, staffIds: [ids.ali], stationId: ids.till });

    beforeAll(async () => {
      for (const [k, sku, unit] of [
        ['shampoo', 'CW-SHAM', 'litre'],
        ['towel', 'CW-TOWEL', 'each'],
      ] as const)
        ids[k] = (await post('admin', '/parts', { sku, name: sku, unit }).expect(201)).body.id;
    });

    it('a company-wide car wash manager lists what each service uses', async () => {
      const list = [{ sku: 'cw-sham', quantity: '0.25' }];
      expect((await saveRules(ids.BODY!, list, 'cashier')).status).toBe(403);
      expect((await saveRules(ids.BODY!, list, 'branchSetup')).status).toBe(403);
      expect((await saveRules(ids.BODY!, [{ sku: 'NOPE', quantity: '1' }])).status).toBe(422);
      expect((await saveRules(ids.BODY!, [{ sku: 'CW-SHAM', quantity: '0' }])).status).toBe(400);
      expect((await saveRules(ids.BODY!, list)).status).toBe(200);
      expect((await saveRules(ids.VAC!, [{ sku: 'CW-SHAM', quantity: '0.1' }])).status).toBe(200);
      expect((await saveRules(ids.FULL!, [{ sku: 'CW-TOWEL', quantity: '1' }])).status).toBe(200);
      const seen = (await get('cashier', '/wash-materials').expect(200)).body;
      expect([seen.canManage, seen.parts]).toEqual([false, []]);
    });

    it('finishing never waits for stock; what is missing stays pending and is recorded later, once', async () => {
      // A package uses its own materials and those of the services it holds.
      const o = await washing([ids.FULL!]);
      expect((await materials(o.id)).materials.map((m) => [m.sku, m.quantity, m.status])).toEqual([
        ['CW-SHAM', '0.350', 'planned'],
        ['CW-TOWEL', '1.000', 'planned'],
      ]);
      await record(o.id).expect(409);
      await run(o.id);
      expect((await order(o.id)).status).toBe('ready');
      let m = await materials(o.id);
      expect(m.materials.map((x) => [x.status, x.problem])).toEqual([
        ['pending', 'accounts'],
        ['pending', 'accounts'],
      ]);
      expect((await record(o.id).expect(422)).body.detail).toMatch(/accountant/);

      const current = (await get('admin', '/posting-settings').expect(200)).body;
      for (const [k, code, type] of [
        ['inv', '1400', 'asset'],
        ['grni', '2200', 'liability'],
        ['cogs', '5000', 'expense'],
      ] as const)
        ids[k] = (
          await post('admin', '/accounts', { code, name: `A${code}`, type, isPosting: true }).expect(201)
        ).body.id;
      await api(app, tok.admin)
        .put(`${base()}/posting-settings`, {
          version: current.version,
          labourRevenueAccountId: ids.labour,
          receivableAccountId: ids.ar,
          cashAccountId: ids.cash,
          cardAccountId: ids.card,
          bankAccountId: ids.bank,
          washRevenueAccountId: ids.washRev,
          inventoryAccountId: ids.inv,
          goodsReceivedAccountId: ids.grni,
          cogsAccountId: ids.cogs,
        })
        .expect(200);
      await receive(ids.shampoo!, '10');
      m = await materials(o.id);
      expect(m.materials.map((x) => x.problem)).toEqual([null, 'stock']);
      expect((await materials(o.id, 'till')).canIssue).toBe(true);
      await record(o.id, 'ali').expect(403);
      // The shampoo leaves; the towel is still missing.
      expect((await record(o.id).expect(422)).body.detail).toMatch(/CW-TOWEL/);
      expect(await onHand(ids.shampoo!)).toBe('9.650');
      await receive(ids.towel!, '3');
      const both = await Promise.all([record(o.id), record(o.id)]);
      expect(both.map((r) => r.status)).toEqual([200, 200]);
      m = await materials(o.id);
      expect(m.materials.map((x) => [x.status, x.cost])).toEqual([
        ['issued', '2.80'],
        ['issued', '8.00'],
      ]);
      expect(m.totalCost).toBe('10.80');
      expect(await onHand(ids.shampoo!)).toBe('9.650');
      expect(await onHand(ids.towel!)).toBe('2.000');
      // The washer sees quantities, not costs.
      expect((await materials(o.id, 'ali')).totalCost).toBeNull();
      const moves = await prisma.stockMovement.findMany({ where: { washOrderId: o.id } });
      expect(moves.map((x) => [x.kind, x.reference])).toEqual([
        ['issue', o.number],
        ['issue', o.number],
      ]);
      const lines = await prisma.journalLine.findMany({
        where: { journalId: { in: moves.map((x) => x.journalId) }, accountId: ids.cogs },
      });
      expect(lines.reduce((n, l) => n + Number(l.debit), 0)).toBeCloseTo(10.8, 2);
    });

    it('leaves stock when washing is finished, not again after a failed check; a cancelled car uses nothing', async () => {
      await setQc('anyone');
      const o = await washing([ids.BODY!]);
      const before = Number(await onHand(ids.shampoo!));
      await run(o.id);
      expect(Number(await onHand(ids.shampoo!))).toBeCloseTo(before - 0.25, 3);
      await act('ali', o.id, 'fail', 200, { reason: 'Wheels' });
      await act('ali', o.id, 'finish');
      expect(Number(await onHand(ids.shampoo!))).toBeCloseTo(before - 0.25, 3);
      expect(await prisma.stockMovement.count({ where: { washOrderId: o.id } })).toBe(1);
      await act('ali', o.id, 'pass');
      await setQc('none');
      const gone = await washing([ids.BODY!]);
      await act('till', gone.id, 'cancel', 200, { reason: 'Customer left' });
      await record(gone.id).expect(409);
      expect((await materials(gone.id)).materials[0]!.status).toBe('planned');
    });

    it('is also enforced by the database', async () => {
      const done = await prisma.washOrderMaterial.findFirstOrThrow({ where: { movementId: { not: null } } });
      const sql = (q: string) => prisma.$executeRawUnsafe(q);
      await expect(
        sql(`UPDATE carwash.order_material SET quantity = 9 WHERE movement_id = '${done.movementId}'`),
      ).rejects.toThrow(/order_material_immutable/);
      await expect(
        sql(`DELETE FROM carwash.order_material WHERE order_id = '${done.orderId}'`),
      ).rejects.toThrow(/order_material_immutable/);
      await expect(
        sql(`INSERT INTO carwash.order_material (company_id, order_id, part_id, quantity)
             VALUES ('${companyId}', '${done.orderId}', '${ids.towel}', 1)`),
      ).rejects.toThrow(/order_material_frozen|duplicate key/);
    });
  });
});

describe('bookings', () => {
  type Booking = {
    id: string;
    status: string;
    version: number;
    plate: string;
    time: string;
    minutes: number;
    stationId: string;
    washOrderId: string | null;
    actions: string[];
  };
  type Calendar = { date: string; settingVersion: number; stations: { id: string }[]; bookings: Booking[] };
  const day = (n: number) => localTime(new Date(Date.now() + n * 86_400_000), 'Asia/Qatar').date;
  const weekday = (n: number) => localTime(new Date(Date.now() + n * 86_400_000), 'Asia/Qatar').weekday;
  const cars: string[] = [];
  const calendar = async (date: string, t = 'cashier'): Promise<Calendar> =>
    (await get(t, `/branches/${ids.DOH}/wash-bookings?date=${date}`).expect(200)).body;
  const book = (vehicleId: string, extra: object = {}, t = 'cashier') =>
    post(t, `/branches/${ids.DOH}/wash-bookings`, {
      vehicleId,
      vehicleClass: 'suv_small',
      serviceIds: [ids.BODY],
      date: day(2),
      time: '10:00',
      ...extra,
    });
  const change = (b: Booking, action: string, extra: object = {}, t = 'cashier') =>
    post(t, `/wash-bookings/${b.id}/actions`, { action, version: b.version, ...extra });
  const find = async (id: string, date: string) => (await calendar(date)).bookings.find((b) => b.id === id)!;
  /** A booking that is already due, written directly: the API only books ahead. */
  const due = async (vehicleId: string, stationId: string) => {
    const v = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleId } });
    const start = new Date();
    const b = await prisma.washBooking.create({
      data: {
        companyId,
        branchId: ids.DOH!,
        customerId: v.customerId,
        vehicleId,
        vehicleClass: 'suv_small',
        stationId,
        startsAt: start,
        endsAt: new Date(start.getTime() + 30 * 60_000),
        createdBy: ids.cashier!,
      },
    });
    await prisma.washBookingService.create({ data: { companyId, bookingId: b.id, serviceId: ids.BODY! } });
    return find(b.id, day(0));
  };

  beforeAll(async () => {
    const customer = (
      await post('admin', '/customers', { name: 'Booker', phone: '+97455512121' }).expect(201)
    ).body.id;
    for (let i = 0; i < 12; i++)
      cars.push(
        (
          await post('admin', '/vehicles', {
            customerId: customer,
            plate: `BK ${i} ${uid().slice(0, 4)}`,
            make: 'Kia',
            model: 'Rio',
          }).expect(201)
        ).body.id,
      );
  });

  it('needs the branch’s wash hours, set by a car wash manager', async () => {
    expect((await book(cars[0]!).expect(422)).body.detail).toMatch(/hours/);
    const { settingVersion: version } = await calendar(day(2));
    const hours = { version, opens: '00:00', closes: '23:45', closedDays: [weekday(4)] };
    const put = (t: string, body: object) =>
      api(app, tok[t]).put(`${base()}/branches/${ids.DOH}/wash-hours`, body);
    await put('cashier', hours).expect(403);
    await put('wak', hours).expect(404);
    await put('boss', { ...hours, closes: '00:00' }).expect(400);
    await put('boss', hours).expect(200);
    await put('boss', hours).expect(409);
  });

  it('fits the hours and holds one station per car for the length of its services', async () => {
    await book(cars[0]!, {}, 'ali').expect(403);
    await book(cars[0]!, { date: day(-1) }).expect(422);
    await book(cars[0]!, { date: day(4) }).expect(422);
    await book(cars[0]!, { time: '10:05' }).expect(422);
    await book(cars[0]!, { time: '23:30' }).expect(422);
    await book(cars[0]!, { serviceIds: [] }).expect(400);
    const made: Calendar = (await book(cars[0]!).expect(201)).body;
    const first = made.bookings.find((b) => b.status === 'booked')!;
    expect(first.minutes % 15).toBe(0);
    expect((await book(cars[0]!, { time: '10:15' }).expect(409)).body.detail).toMatch(/already has/);
    await book(cars[1]!, { stationId: first.stationId }).expect(409);
    // Everyone else at once: only as many as there are stations left.
    const stations = made.stations.length;
    const results = await Promise.all(cars.slice(1, stations + 3).map((c) => book(c)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(stations - 1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    const taken = (await calendar(day(2))).bookings.filter((b) => b.status === 'booked');
    expect(new Set(taken.map((b) => b.stationId)).size).toBe(stations);
    // Right after is free again.
    const end = 600 + first.minutes;
    const after = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
    await book(cars[11]!, { time: after, stationId: first.stationId }).expect(201);
  });

  it('is moved or cancelled with the current version; a cancelled time is free again', async () => {
    const [one, two] = (await calendar(day(2))).bookings.filter((b) => b.time === '10:00');
    await change(one!, 'reschedule', { date: day(2), time: '14:00', stationId: 'auto' }).expect(200);
    await change(one!, 'cancel', { reason: 'Stale screen' }).expect(409);
    const moved = await find(one!.id, day(2));
    expect(moved.time).toBe('14:00');
    // The slot it left can be booked again.
    await book(cars[10]!, { stationId: one!.stationId }).expect(201);
    await change(two!, 'no_show').expect(422);
    await change(two!, 'arrive').expect(422);
    await change(two!, 'cancel', { reason: '' }).expect(400);
    await change(two!, 'cancel', { reason: 'Customer rang' }).expect(200);
    const gone = await find(two!.id, day(2));
    expect([gone.status, gone.actions]).toEqual(['cancelled', []]);
  });

  it('turns into one wash order when the car arrives; a missed one is marked', async () => {
    const { stations } = await calendar(day(0));
    const b = await due(cars[2]!, stations[0]!.id);
    expect(b.actions).toEqual(['arrive', 'reschedule', 'cancel', 'no_show']);
    const twice = await Promise.all([change(b, 'arrive'), change(b, 'arrive')]);
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
    const here = await find(b.id, day(0));
    expect(here.status).toBe('arrived');
    const o = await order(here.washOrderId!);
    const stored = await prisma.washOrder.findUniqueOrThrow({ where: { id: here.washOrderId! } });
    expect([o.status, stored.vehicleId, o.lines.length]).toEqual(['waiting', cars[2], 1]);
    expect(await prisma.washOrder.count({ where: { companyId, vehicleId: cars[2]! } })).toBe(1);
    const missed = await due(cars[3]!, stations[1]!.id);
    await change(missed, 'no_show').expect(200);
    expect((await find(missed.id, day(0))).status).toBe('no_show');
  });

  it('is also enforced by the database', async () => {
    const [held] = (await calendar(day(2))).bookings.filter((b) => b.status === 'booked');
    const row = await prisma.washBooking.findUniqueOrThrow({ where: { id: held!.id } });
    const { id: _id, createdAt: _c, updatedAt: _u, ...copy } = row;
    await expect(prisma.washBooking.create({ data: { ...copy, vehicleId: cars[9]! } })).rejects.toThrow(
      /booking_overlap/,
    );
    const sql = (q: string) => prisma.$executeRawUnsafe(q);
    await expect(sql(`DELETE FROM carwash.booking WHERE id = '${row.id}'`)).rejects.toThrow(
      /booking_delete_forbidden/,
    );
    await expect(
      sql(`UPDATE carwash.booking SET vehicle_id = '${cars[9]}' WHERE id = '${row.id}'`),
    ).rejects.toThrow(/booking_immutable/);
    await expect(sql(`UPDATE carwash.booking SET status = 'arrived' WHERE id = '${row.id}'`)).rejects.toThrow(
      /booking_arrived_has_order/,
    );
  });
});

describe('commissions', () => {
  type Report = {
    everyone: boolean;
    total: string;
    staff: { userId: string; washes: number; sentBack: number; amount: string }[];
    entries: {
      orderId: string;
      ruleKind: string;
      base: string;
      total: string;
      sharers: number;
      amount: string;
    }[];
  };
  type Rules = { canManage: boolean; today: string; rules: { inForce: boolean; value: string }[] };
  const report = async (t: string, q = ''): Promise<Report> =>
    (await get(t, `/wash-commissions${q}`).expect(200)).body;
  const rules = async (t = 'boss'): Promise<Rules> =>
    (await get(t, '/wash-commission-rules').expect(200)).body;
  const add = async (extra: object, t = 'boss', status = 201) =>
    post(t, '/wash-commission-rules', { effectiveFrom: (await rules()).today, ...extra }).expect(status);
  const released = async (serviceIds: string[], staffIds: string[]) => {
    // A station of its own, so earlier orders never get in the way.
    const code = `C${uid().slice(0, 5)}`.toUpperCase();
    const made: Board = (
      await post('boss', `/branches/${ids.DOH}/wash-stations`, { code, name: 'Commission' }).expect(201)
    ).body;
    const free = made.stations.find((x) => x.code === code)!.id;
    const o = await newOrder({ serviceIds, staffIds, stationId: free });
    await act(staffIds[0] === ids.sam ? 'sam' : 'ali', o.id, 'start');
    await act(staffIds[0] === ids.sam ? 'sam' : 'ali', o.id, 'finish');
    await act('boss', o.id, 'release', 200, { reason: 'Account customer' });
    return o.id;
  };

  beforeAll(async () => {
    await setQc('none');
  });

  it('only a company-wide manager adds rules, from today or later', async () => {
    await add({ kind: 'percent', value: '10' }, 'cashier', 403);
    await add({ kind: 'percent', value: '10' }, 'branchSetup', 403);
    await add({ kind: 'percent', value: '101' }, 'boss', 400);
    await add({ kind: 'percent', value: '10', effectiveFrom: '2020-01-01' }, 'boss', 422);
    await add({ kind: 'percent', value: '10' });
    await add({ kind: 'fixed', value: '5', serviceId: ids.VAC });
    const r = await rules();
    expect(r.rules.filter((x) => x.inForce)).toHaveLength(2);
    expect((await rules('cashier')).canManage).toBe(false);
  });

  it('writes the earnings when a wash is completed, shared to the cent, and never rewrites them', async () => {
    const id = await released([ids.BODY!, ids.VAC!], [ids.ali!, ids.sam!]);
    const o = await order(id);
    const body = Number(o.lines[0]!.price);
    const all = await report('boss');
    const mine = all.entries.filter((e) => e.orderId === id);
    expect(mine).toHaveLength(4);
    const sum = (list: typeof mine) => list.reduce((n, e) => n + Math.round(Number(e.amount) * 100), 0) / 100;
    expect(sum(mine.filter((e) => e.ruleKind === 'fixed'))).toBe(5);
    expect(sum(mine.filter((e) => e.ruleKind === 'percent'))).toBe(Math.round(body * 10) / 100);
    expect(mine.every((e) => e.sharers === 2)).toBe(true);
    // A new rule changes the next wash, not the last one.
    await add({ kind: 'percent', value: '50' });
    expect((await report('boss')).entries.filter((e) => e.orderId === id)).toEqual(mine);
    const next = await released([ids.BODY!], [ids.sam!]);
    const [earned] = (await report('boss')).entries.filter((e) => e.orderId === next);
    expect(Number(earned!.amount)).toBeCloseTo(body / 2, 2);
    // A washer sees only their own.
    const sam = await report('sam');
    expect(sam.everyone).toBe(false);
    expect(sam.staff.map((s) => s.userId)).toEqual([ids.sam]);
    expect(sam.total).toBe(sam.staff[0]!.amount);
    expect((await report('ali')).entries.some((e) => e.orderId === next)).toBe(false);
    await get('outsider', '/wash-commissions').expect(403);
    await get('wak', `/wash-commissions?branchId=${ids.DOH}`).expect(404);
    expect((await report('boss', '?from=2020-01-01&to=2020-01-31')).total).toBe('0.00');
  });

  it('is also enforced by the database', async () => {
    const e = await prisma.washCommissionEntry.findFirstOrThrow({ where: { companyId } });
    const sql = (q: string) => prisma.$executeRawUnsafe(q);
    await expect(
      sql(`UPDATE carwash.commission_entry SET amount = 0 WHERE order_id = '${e.orderId}'`),
    ).rejects.toThrow(/immutable/);
    await expect(sql(`DELETE FROM carwash.commission_rule WHERE id = '${e.ruleId}'`)).rejects.toThrow(
      /immutable/,
    );
    await expect(
      prisma.washCommissionEntry.create({ data: { ...e, userId: ids.cashier!, createdAt: new Date() } }),
    ).rejects.toThrow(/commission_entry_not_earned/);
  });
});

describe('dashboard and reports', () => {
  const today = localTime(new Date(), 'Asia/Qatar').date;
  type Sales = { name: string; amount: string };
  type Report = {
    now: {
      waiting: number;
      washing: number;
      quality: number;
      ready: number;
      vehicles: { orderId: string; status: string }[];
    };
    operations: { taken: number; completed: number; byDay: { taken: number }[] };
    services: { name: string; quantity: number }[];
    customers: { served: number; new: number; returning: number; top: { spent: string | null }[] };
    money: {
      sales: string;
      refunds: string;
      creditNotes: number;
      consumables: string | null;
      reconciled: boolean | null;
      otherEntries: string | null;
      ledgerRevenue: string | null;
      byDay: { sales: string }[];
      byService: Sales[];
      unassigned: string;
    } | null;
    staff: { userId: string; revenue: string | null; commission: string | null; washes: number }[];
  };
  const report = async (t = 'books', q = ''): Promise<Report> =>
    (await get(t, `/wash-report?from=${today}&to=${today}${q}`).expect(200)).body;
  const cents = (v: string) => Math.round(Number(v) * 100);
  const total = (list: string[]) => list.reduce((n, v) => n + cents(v), 0);
  /** Car wash sales without tax as the posted documents have them. */
  const posted = async () => {
    const docs = await prisma.invoice.findMany({ where: { companyId, washOrderId: { not: null } } });
    return docs.reduce(
      (n, d) => n + (d.kind === 'credit_note' ? -1 : 1) * cents(d.total.minus(d.taxAmount).toString()),
      0,
    );
  };

  beforeAll(async () => {
    await person('books', ['carwash.read', 'carwash.setup.manage', 'reports.financial.read'], null);
    await person('dohBooks', ['carwash.read', 'reports.financial.read'], ids.DOH!);
    await setQc('none');
  });

  it('adds up to the posted invoices, the revenue account, the services and the people', async () => {
    const r = await report();
    const m = r.money!;
    expect(cents(m.sales)).toBe(await posted());
    expect(m.reconciled).toBe(true);
    expect(cents(m.ledgerRevenue!) - cents(m.otherEntries!)).toBe(cents(m.sales));
    expect(total(m.byDay.map((d) => d.sales))).toBe(cents(m.sales));
    expect(total(m.byService.map((x) => x.amount))).toBe(cents(m.sales));
    expect(total([...r.staff.map((x) => x.revenue!), m.unassigned])).toBe(cents(m.sales));
    const orders = await prisma.washOrder.count({ where: { companyId } });
    expect(r.operations.taken).toBe(orders);
    expect(r.operations.byDay[0]!.taken).toBe(orders);
    expect(r.customers.served).toBe(r.customers.new + r.customers.returning);
    const open = await prisma.washOrder.count({
      where: { companyId, status: { in: ['waiting', 'assigned', 'washing', 'quality_check', 'ready'] } },
    });
    expect(r.now.waiting + r.now.washing + r.now.quality + r.now.ready).toBe(open);
    expect(r.now.vehicles).toHaveLength(open);
  });

  it('moves with an invoice and moves back with its credit note', async () => {
    const before = (await report()).money!;
    const station = 'R9';
    const made: Board = (
      await post('boss', `/branches/${ids.DOH}/wash-stations`, { code: station, name: 'Report bay' }).expect(
        201,
      )
    ).body;
    const o = await newOrder({
      staffIds: [ids.ali],
      stationId: made.stations.find((x) => x.code === station)!.id,
    });
    await act('ali', o.id, 'start');
    await act('ali', o.id, 'finish');
    const bill = (await get('till', `/wash-orders/${o.id}/billing`).expect(200)).body;
    const inv = (await post('till', `/wash-orders/${o.id}/invoices`, { total: bill.total }).expect(201)).body
      .documents[0];
    const net = cents(bill.total) - cents(bill.taxAmount);
    const during = (await report()).money!;
    expect(cents(during.sales) - cents(before.sales)).toBe(net);
    await post('till', `/wash-invoices/${inv.id}/credit-note`, { reason: 'Report check' }).expect(200);
    const after = (await report()).money!;
    expect(after.sales).toBe(before.sales);
    expect(cents(after.refunds) - cents(before.refunds)).toBe(net);
    expect(after.reconciled).toBe(true);
  });

  it('filters by service and person, and shows money only with financial reporting', async () => {
    const all = await report();
    const one = await report('books', `&serviceId=${ids.VAC}`);
    expect(one.services.map((s) => s.quantity).length).toBeLessThanOrEqual(1);
    expect(cents(one.money!.sales)).toBeLessThan(cents(all.money!.sales));
    expect(one.money!.reconciled).toBeNull();
    const sam = await report('books', `&staffId=${ids.sam}`);
    expect(sam.staff.map((s) => s.userId)).toEqual([ids.sam]);
    expect(sam.money!.sales).toBe(sam.staff[0]!.revenue);
    const counter = await report('cashier', `&branchId=${ids.DOH}`);
    expect(counter.money).toBeNull();
    expect(counter.staff).toEqual([]);
    expect(counter.customers.top.every((c) => c.spent === null)).toBe(true);
    const washer = await report('sam', `&branchId=${ids.DOH}`);
    expect(washer.staff.map((s) => s.userId)).toEqual([ids.sam]);
    expect(washer.staff[0]!.revenue).toBeNull();
    expect((await report('dohBooks', `&branchId=${ids.DOH}`)).money!.ledgerRevenue).toBeNull();
    await get('wak', `/wash-report?branchId=${ids.DOH}`).expect(404);
    await get('outsider', '/wash-report').expect(403);
    await get('books', '/wash-report?from=2020-01-01&to=2021-06-01').expect(422);
  });

  it('exports the same figures to a file, with financial reporting only', async () => {
    const body = { kind: 'car_wash', format: 'csv', params: { from: today, to: today } };
    await post('cashier', '/exports', body).expect(403);
    const job = (await post('books', '/exports', body).expect(202)).body;
    expect(await app.get(ExportService).process(job.id)).toBe('done');
    const file = await get('books', `/exports/${job.id}/download`).expect(200);
    const m = (await report()).money!;
    expect(file.text).toContain(m.sales);
    expect(file.headers['content-disposition']).toContain('car-wash');
    expect(file.text).toContain('Body wash');
  });
});

describe('promotions and rewards', () => {
  const today = localTime(new Date(), 'Asia/Qatar').date;
  type Offer = { id: string; name: string; status: string; canApprove: boolean };
  type Offers = { offers: Offer[]; balances: { offerId: string; customerId: string; units: number }[] };
  type ForOrder = {
    discountVersion: number;
    offers: {
      id: string;
      applied: boolean;
      blocked: string | null;
      canApply: boolean;
      balance: number | null;
    }[];
  };
  const list = async (t = 'owner'): Promise<Offers> => (await get(t, '/wash-offers').expect(200)).body;
  const make = async (extra: Record<string, unknown>, t = 'boss', status = 201) =>
    post(t, '/wash-offers', { kind: 'promotion', percent: '50', startsOn: today, ...extra }).expect(status);
  const approve = (id: string, t = 'owner', status = 200) =>
    post(t, `/wash-offers/${id}/actions`, { action: 'approve' }).expect(status);
  async function offer(extra: Record<string, unknown>) {
    const name = `O ${uid()}`;
    const made: Offers = (await make({ name, ...extra })).body;
    const o = made.offers.find((x) => x.name === name)!;
    await approve(o.id);
    return o.id;
  }
  const offersFor = async (orderId: string, t = 'till'): Promise<ForOrder> =>
    (await get(t, `/wash-orders/${orderId}/offers`).expect(200)).body;
  const use = async (orderId: string, offerId: string, status = 200, t = 'till') =>
    post(t, `/wash-orders/${orderId}/offer`, {
      version: (await offersFor(orderId)).discountVersion,
      offerId,
    }).expect(status);
  const bill = async (orderId: string) =>
    (await get('till', `/wash-orders/${orderId}/billing`).expect(200)).body;
  let station = '';
  const fresh = async (serviceIds = [ids.BODY!]) => {
    const o = await newOrder({ serviceIds, staffIds: [ids.ali], stationId: station });
    await act('ali', o.id, 'start');
    await act('ali', o.id, 'finish');
    return o.id;
  };
  const payAndCollect = async (orderId: string) => {
    const b = await bill(orderId);
    if (!b.free) {
      const inv = (await post('till', `/wash-orders/${orderId}/invoices`, { total: b.total }).expect(201))
        .body.documents[0];
      await post('till', `/wash-invoices/${inv.id}/payments`, {
        method: 'cash',
        amount: b.total,
        idempotencyKey: randomUUID(),
      }).expect(200);
    }
    await act('till', orderId, 'collect');
  };
  const balance = async (offerId: string, orderId: string) => {
    const o = await prisma.washOrder.findUniqueOrThrow({ where: { id: orderId } });
    const r = await prisma.washLoyaltyEntry.aggregate({
      where: { offerId, customerId: o.customerId },
      _sum: { units: true },
    });
    return r._sum.units ?? 0;
  };

  beforeAll(async () => {
    const code = 'P9';
    const made: Board = (
      await post('boss', `/branches/${ids.DOH}/wash-stations`, { code, name: 'Offer bay' }).expect(201)
    ).body;
    station = made.stations.find((x) => x.code === code)!.id;
    await setQc('none');
  });

  it('needs a second person with pricing permission before an offer works', async () => {
    await make({ name: 'Nope' }, 'cashier', 403);
    await make({ name: 'Nope' }, 'branchSetup', 403);
    await make({ name: 'Nope', percent: '101' }, 'boss', 400);
    await make({ name: 'Nope', kind: 'visits' }, 'boss', 400);
    await make({ name: 'Nope', startsOn: '2020-01-01' }, 'boss', 422);
    const mine: Offers = (await make({ name: 'Self made' }, 'owner')).body;
    const self = mine.offers.find((x) => x.name === 'Self made')!;
    expect(self.canApprove).toBe(false);
    await approve(self.id, 'owner', 403);
    await approve(self.id, 'boss', 403);
    const id = await fresh();
    await use(id, self.id, 422);
    expect((await offersFor(id)).offers.map((x) => x.id)).not.toContain(self.id);
    await act('boss', id, 'release', 200, { reason: 'Test car' });
  });

  it('puts an approved promotion on an order as its discount, without another approval', async () => {
    const half = await offer({ percent: '50' });
    const vacuum = await offer({ percent: '100', serviceId: ids.VAC });
    const id = await fresh([ids.BODY!]);
    const choices = (await offersFor(id)).offers;
    expect(choices.find((x) => x.id === vacuum)!.blocked).toBe('service');
    await use(id, vacuum, 422);
    const full = Number((await bill(id)).subtotal);
    await use(id, half);
    const b = await bill(id);
    expect(Number(b.discountAmount)).toBeCloseTo(full / 2, 2);
    expect(b.discountNeedsApproval).toBe(false);
    expect(b.canInvoice).toBe(true);
    await use(id, half, 409);
    await use(id, half, 403, 'sam');
    // Typing a discount replaces it.
    await api(app, tok.till)
      .put(`${base()}/wash-orders/${id}/discount`, {
        version: b.discountVersion,
        discountPct: '5',
        reason: 'Regular',
      })
      .expect(200);
    expect((await offersFor(id)).offers.some((x) => x.applied)).toBe(false);
    await use(id, half);
    await payAndCollect(id);
    await use(id, half, 409);
  });

  it('counts paid washes, gives the reward once, and returns what a cancelled order spent', async () => {
    const two = await offer({ kind: 'visits', percent: '100', threshold: 2, earnServiceId: ids.BODY });
    const first = await fresh();
    await use(first, two, 422);
    await payAndCollect(first);
    expect(await balance(two, first)).toBe(1);
    // A car released unpaid earns nothing.
    const unpaid = await fresh();
    await act('boss', unpaid, 'release', 200, { reason: 'Pays later' });
    expect(await balance(two, first)).toBe(1);
    await payAndCollect(await fresh());
    expect(await balance(two, first)).toBe(2);
    // Spend it, cancel, get it back.
    const waiting = await newOrder({ staffIds: [ids.ali], stationId: station });
    await use(waiting.id, two);
    expect(await balance(two, first)).toBe(0);
    await act('cashier', waiting.id, 'cancel', 200, { reason: 'Customer left' });
    expect(await balance(two, first)).toBe(2);
    // Spend it for a free wash: that wash earns nothing towards the next.
    const free = await fresh();
    await use(free, two);
    expect((await bill(free)).free).toBe(true);
    await payAndCollect(free);
    expect(await balance(two, first)).toBe(0);
  });

  it('gives points for money spent and lets a manager correct a balance once', async () => {
    const points = await offer({ kind: 'points', percent: '10', threshold: 100, pointsPerUnit: '2' });
    const id = await fresh();
    const b = await bill(id);
    await payAndCollect(id);
    const earned = Math.floor((Number(b.total) - Number(b.taxAmount)) * 2);
    expect(await balance(points, id)).toBe(earned);
    const o = await prisma.washOrder.findUniqueOrThrow({ where: { id } });
    const key = randomUUID();
    const adjust = (units: number, t = 'boss', status = 200, k = key) =>
      post(t, `/wash-offers/${points}/adjustments`, {
        customerId: o.customerId,
        units,
        reason: 'Goodwill',
        idempotencyKey: k,
      }).expect(status);
    await adjust(5, 'cashier', 403);
    await adjust(5);
    await adjust(5);
    expect(await balance(points, id)).toBe(earned + 5);
    await adjust(6, 'boss', 409);
    await adjust(-100000, 'boss', 422, randomUUID());
    const seen = (await list()).balances.find((x) => x.offerId === points)!;
    expect(seen.units).toBe(earned + 5);
    expect((await list('cashier')).balances).toEqual([]);
    await get('outsider', '/wash-offers').expect(403);
    await get('wak', `/wash-orders/${id}/offers`).expect(404);
  });

  it('is also enforced by the database', async () => {
    const entry = await prisma.washLoyaltyEntry.findFirstOrThrow({ where: { companyId, kind: 'earn' } });
    const sql = (q: string) => prisma.$executeRawUnsafe(q);
    await expect(sql(`UPDATE carwash.loyalty_entry SET units = 99 WHERE id = '${entry.id}'`)).rejects.toThrow(
      /immutable/,
    );
    await expect(sql(`UPDATE carwash.offer SET percent = 1 WHERE id = '${entry.offerId}'`)).rejects.toThrow(
      /offer_immutable/,
    );
    await expect(sql(`DELETE FROM carwash.offer WHERE id = '${entry.offerId}'`)).rejects.toThrow(
      /delete_forbidden/,
    );
    await expect(
      prisma.washLoyaltyEntry.create({
        data: {
          companyId,
          offerId: entry.offerId,
          customerId: entry.customerId,
          kind: 'adjust',
          units: -1_000_000,
          reason: 'x',
          idempotencyKey: randomUUID(),
          createdBy: entry.createdBy,
        },
      }),
    ).rejects.toThrow(/loyalty_balance_negative/);
  });
});

describe('the database keeps the rules by itself', () => {
  it('refuses jumps, changed money, rewritten history and workshop jobs on wash stations', async () => {
    const o = await newOrder();
    const sql = (q: string) => prisma.$executeRawUnsafe(q);
    await expect(sql(`UPDATE carwash.wash_order SET status = 'ready' WHERE id = '${o.id}'`)).rejects.toThrow(
      /transition_invalid/,
    );
    await expect(sql(`UPDATE carwash.wash_order SET total = 0 WHERE id = '${o.id}'`)).rejects.toThrow(
      /identity_immutable/,
    );
    await expect(sql(`UPDATE carwash.order_line SET price = 0 WHERE order_id = '${o.id}'`)).rejects.toThrow(
      /immutable/,
    );
    await expect(sql(`DELETE FROM carwash.order_event WHERE order_id = '${o.id}'`)).rejects.toThrow(
      /immutable/,
    );
    await expect(sql(`DELETE FROM carwash.wash_order WHERE id = '${o.id}'`)).rejects.toThrow(
      /delete_forbidden/,
    );
    await expect(
      sql(
        `INSERT INTO carwash.order_line (company_id, order_id, service_id, seq, name, kind, price)
         VALUES ('${companyId}', '${o.id}', '${ids.VAC}', 9, 'Extra', 'addon', 5)`,
      ),
    ).rejects.toThrow(/total_mismatch/);
    await expect(sql(`UPDATE workshop.bay SET kind = 'workshop' WHERE id = '${ids.W1}'`)).rejects.toThrow(
      /identity_immutable/,
    );
    const admin = await prisma.role.findFirstOrThrow({ where: { companyId, code: 'company-admin' } });
    expect(admin.permissions).toContain('carwash.setup.manage');
  });
});
