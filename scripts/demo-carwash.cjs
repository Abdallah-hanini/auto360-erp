// Local development only. Adds a car wash to the sample company ("Gulf Auto Care (demo data)"):
// services and prices, stations, crews, 45 days of washes with invoices and payments, commissions,
// offers, today's live board and bookings for the next two days. Everything goes through the real
// API (validation, permissions, posting rules); a simulated clock moves forward through the days.
// All names are invented. Run once, after the sample company exists:
//
//   pnpm --filter @erp/api build && pnpm demo:carwash
'use strict';
const path = require('node:path');
const { createRequire } = require('node:module');

const root = path.resolve(__dirname, '..');
const api = path.join(root, 'apps', 'api');
const req = createRequire(path.join(api, 'package.json'));

// ── simulated clock (must be in place before the API is loaded) ──────────────
const RealDate = Date;
const END = RealDate.now();
let offset = 0;
const simNow = () => RealDate.now() + offset;
global.Date = new Proxy(RealDate, {
  construct: (T, args, target) =>
    args.length ? Reflect.construct(T, args, target) : Reflect.construct(T, [simNow()], target),
  get: (T, key, receiver) => (key === 'now' ? simNow : Reflect.get(T, key, receiver)),
});
/** Moves the clock forward to `ms` (never back, never past the real present). */
const clock = (ms) => {
  const to = Math.min(ms, END - 60_000);
  if (to > simNow()) offset = to - RealDate.now();
};
const rewind = (ms) => (offset = ms - RealDate.now());

req('dotenv').config({ path: path.join(api, '.env') });
const dist = (p) => req(path.join(api, 'dist', p));
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');

const TZ_HOURS = 3; // Asia/Qatar, no daylight saving.
const DAY = 86_400_000;
const iso = (ms) => new RealDate(ms + TZ_HOURS * 3_600_000).toISOString().slice(0, 10);
/** The instant of a Qatar local time on a local date. */
const at = (day, hour, minute = 0) =>
  RealDate.parse(`${day}T00:00:00Z`) + (hour - TZ_HOURS) * 3_600_000 + minute * 60_000;
const addDays = (day, n) =>
  new RealDate(RealDate.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekday = (day) => new RealDate(`${day}T00:00:00Z`).getUTCDay();

let seed = 20261204;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const chance = (p) => rnd() < p;
const pick = (list) => list[int(0, list.length - 1)];
const money = (n) => (Math.round(n * 100) / 100).toFixed(2);

const COMPANY = {
  code: 'GAC-DEMO',
  legalName: 'Gulf Auto Care (demo data)',
  legalNameAr: 'العناية الخليجية بالسيارات (بيانات تجريبية)',
};
const ISSUER = 'https://showcase.invalid/realms/erp';

function stamped() {
  const schema = fs.readFileSync(path.join(api, 'prisma', 'schema.prisma'), 'utf8');
  const models = new Map();
  for (const [, name, body] of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const times = [];
    const relations = new Map();
    for (const line of body.split('\n')) {
      const m = /^\s+(\w+)\s+(\w+)(\[\])?\??/.exec(line);
      if (!m) continue;
      if (/@default\(now\(\)\)|@updatedAt/.test(line)) times.push(m[1]);
      if (/^[A-Z]/.test(m[2])) relations.set(m[1], m[2]);
    }
    models.set(name, { times, relations });
  }
  const fill = (model, data) => {
    const info = models.get(model);
    if (!info || !data) return;
    if (Array.isArray(data)) return data.forEach((d) => fill(model, d));
    for (const f of info.times) if (data[f] === undefined) data[f] = new Date();
    for (const [field, target] of info.relations) {
      const nested = data[field];
      if (nested?.create) fill(target, nested.create);
      if (nested?.createMany?.data) fill(target, nested.createMany.data);
    }
  };
  return (prisma) => {
    const run = prisma._executeRequest;
    if (typeof run !== 'function') throw new Error('this Prisma version cannot be given a simulated clock');
    prisma._executeRequest = function (params) {
      const { model, action, args } = params;
      if (['create', 'createOne', 'createMany', 'createManyAndReturn'].includes(action))
        fill(model, args?.data);
      if (action === 'upsert' || action === 'upsertOne') fill(model, args?.create);
      if (['update', 'updateOne', 'updateMany'].includes(action)) {
        const info = models.get(model);
        if (info?.times.includes('updatedAt') && args?.data) args.data.updatedAt ??= new Date();
      }
      return run.call(this, params);
    };
  };
}

// ── car wash demo ────────────────────────────────────────────────────────────
const SERVICES_CW = [
  // code, kind, name, Arabic name, minutes, sheet row, prices saloon / small SUV / big SUV / truck
  ['AUTO', 'wash', 'Automatic wash', 'غسيل أوتوماتيك', 15, 'auto', [25, 30, 40, 50]],
  ['BODY', 'wash', 'Body wash', 'غسيل الجسم', 20, 'body', [30, 35, 45, 55]],
  ['JACK', 'wash', 'Under-body jack wash', 'غسيل بالرافعة', 30, 'jack', [45, 55, 65, 80]],
  ['GREASE', 'wash', 'Wash with greasing', 'غسيل مع تشحيم', 40, 'grease', [60, 70, 85, 100]],
  ['NOGREASE', 'wash', 'Wash without greasing', 'غسيل بدون تشحيم', 30, 'no_grease', [40, 50, 60, 75]],
  ['INT', 'addon', 'Interior vacuum and clean', 'تنظيف الداخلية', 25, null, [20, 25, 30, 35]],
  ['ENGINE', 'addon', 'Engine wash', 'غسيل المحرك', 20, null, [35, 40, 50, 60]],
  ['POLISH', 'addon', 'Polish', 'تلميع', 60, null, [80, 100, 130, 160]],
];
const CLASSES = ['saloon', 'suv_small', 'suv_big', 'truck'];
// Which price class a make and model washes as.
const classOf = (make, model) => {
  const m = `${make} ${model}`.toLowerCase();
  if (/patrol|land cruiser|tahoe|suburban|escalade|armada|lx|gx 4|expedition/.test(m)) return 'suv_big';
  if (/hilux|f-150|ranger|navara|d-max|silverado|l200/.test(m)) return 'truck';
  if (/sportage|rav4|cr-v|tucson|x-trail|rogue|seltos|sorento|santa|cx-5|outlander|prado|fortuner/.test(m))
    return 'suv_small';
  return 'saloon';
};

async function main() {
  const url = new URL(process.env.DATABASE_URL);
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  // A demonstration installation (a database that holds only the sample company) may be filled on
  // purpose: DEMO_REMOTE_TARGET must name the sample company's code. Checked again below.
  const remote = !local && process.env.DEMO_REMOTE_TARGET === COMPANY.code;
  if (!local && !remote)
    throw new Error(
      `Sample data is for a local development database only (or set DEMO_REMOTE_TARGET=${COMPANY.code} for a demonstration installation)`,
    );
  if (process.env.NODE_ENV === 'production' && !remote) throw new Error('Not in production');
  if (local) url.hostname = '127.0.0.1';
  process.env.DATABASE_URL = url.href;

  const { createApp } = dist('bootstrap');
  const { loadApiEnv } = dist('config/env');
  const { PrismaService } = dist('infra/prisma.service');
  const { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } = req('jose');

  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwks = createLocalJWKSet({
    keys: [{ ...(await exportJWK(publicKey)), kid: 'k', alg: 'RS256', use: 'sig' }],
  });
  const env = loadApiEnv({
    ...process.env,
    OIDC_ISSUER: ISSUER,
    OIDC_AUDIENCE: 'erp-api',
    OIDC_JWKS_URL: `${ISSUER}/certs`,
    LOG_LEVEL: 'error',
    EXPORT_WORKER: 'off',
    OUTBOX_DISPATCHER: 'off',
    ALERT_SWEEP: 'off',
    ALERTS_CACHE_SECONDS: '0',
    RATE_LIMIT_PER_MINUTE: '0',
    ENABLE_DEMO_MODE: 'false',
  });
  const app = await createApp(env, { bufferLogs: false, keyResolver: jwks });
  await app.init();
  await app.listen(0, '127.0.0.1');
  const origin = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
  const prisma = app.get(PrismaService);
  stamped()(prisma);

  try {
    const company = await prisma.company.findFirst({ where: { code: COMPANY.code } });
    if (!company) throw new Error(`${COMPANY.code} is missing; run pnpm demo:showcase first`);
    if (remote && (await prisma.company.count({ where: { code: { not: COMPANY.code } } })))
      throw new Error(
        'This database holds other companies: sample data goes only to a demonstration installation',
      );
    if (
      await prisma.washOrder.findFirst({
        where: { companyId: company.id, createdAt: { gte: new RealDate(END - 86_400_000) } },
      })
    )
      throw new Error('the car wash sample data is already loaded');
    const C = `/companies/${company.id}`;

    const today = iso(END);
    const DAYS = 45;
    const start = addDays(today, -DAYS);
    rewind(at(start, 6));

    const person = async (displayName) => {
      const sub = displayName.toLowerCase().replace(/[^a-z]+/g, '.');
      return prisma.user.upsert({
        where: { oidcIssuer_oidcSubject: { oidcIssuer: ISSUER, oidcSubject: sub } },
        update: { status: 'active' },
        create: {
          oidcIssuer: ISSUER,
          oidcSubject: sub,
          email: `${sub}@showcase.invalid`,
          displayName,
        },
      });
    };
    let calls = 0;
    const call = async (user, method, route, body) => {
      calls++;
      const token = await new SignJWT({})
        .setProtectedHeader({ alg: 'RS256', kid: 'k' })
        .setSubject(user.oidcSubject)
        .setIssuer(ISSUER)
        .setAudience('erp-api')
        .setIssuedAt()
        .setExpirationTime(Math.floor(Date.now() / 1000) + 600)
        .sign(privateKey);
      const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      const res = await fetch(origin + route, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      if (!res.ok)
        throw new Error(
          `${method} ${route.replace(/[0-9a-f-]{36}/g, ':id')} on ${iso(Date.now())} → ${res.status} ${text.slice(0, 400)}`,
        );
      return text ? JSON.parse(text) : null;
    };

    const admin = await person('Maya Rahman');
    const second = await person('Laila Nasser');
    const checker = await prisma.user.findFirstOrThrow({
      where: { oidcIssuer: ISSUER, oidcSubject: 'tariq.saleh' },
    });
    const get = (r, u = admin) => call(u, 'GET', C + r);
    const post = (r, b, u = admin) => call(u, 'POST', C + r, b ?? {});
    const put = (r, b, u = admin) => call(u, 'PUT', C + r, b);

    const branches = {};
    for (const code of ['DOH', 'WAK']) {
      const b = await prisma.branch.findFirstOrThrow({ where: { companyId: company.id, code } });
      branches[code] = { code, id: b.id, washers: [], stations: [] };
    }

    // ── people and roles ────────────────────────────────────────────────────────
    // Setup steps are safe to run again after a stopped run: what exists is kept.
    const role = async (code, name, permissions) =>
      (await prisma.role.findFirst({ where: { companyId: company.id, code } }))?.id ??
      (await post('/roles', { code, name, permissions })).id;
    const taken = (e) => {
      if (!/→ 409/.test(e.message)) throw e;
    };
    const assign = (userId, roleId, branchId = null) =>
      post('/role-assignments', { userId, roleId, branchId }).catch(taken);
    // The ready-made module roles (Roles page), added the way the administrator would add them.
    const ready = async (code) =>
      (await prisma.role.findFirst({ where: { companyId: company.id, code } }))?.id ??
      (await post(`/role-templates/${code}`)).id;
    const washerRole = await ready('carwash-crew');
    const checkRole = await ready('carwash-quality-check');
    const adminRole = (
      await prisma.role.findFirstOrThrow({ where: { companyId: company.id, code: 'company-admin' } })
    ).id;
    await assign(second.id, adminRole);
    await assign(checker.id, checkRole);
    // One person per ready-made role, so Quick Demo Access can show each module from its own side.
    const front = {};
    for (const [name, code, branch] of [
      ['Nadia Karimi', 'carwash-manager', null],
      ['Rania Saad', 'carwash-front-desk', 'DOH'],
      ['Huda Mahmoud', 'carwash-front-desk', 'WAK'],
      ['Samir Aoun', 'workshop-manager', null],
      ['Lina Haddad', 'service-advisor', 'DOH'],
      ['George Thomas', 'stock-manager', null],
      ['Ali Hassan', 'storekeeper', 'WAK'],
      ['Sana Mirza', 'purchasing-officer', null],
      ['Khalid Ansari', 'management-viewer', null],
    ]) {
      const u = await person(name);
      await assign(u.id, await ready(code), branch && branches[branch].id);
      if (code === 'carwash-front-desk') front[branch] = u;
    }
    const accountant = await prisma.user.findFirst({
      where: { oidcIssuer: ISSUER, oidcSubject: 'hadi.farouk' },
    });
    if (accountant) await assign(accountant.id, await ready('accountant'));
    for (const [code, names] of [
      ['DOH', ['Yusuf Haddad', 'Omar Khalil', 'Bilal Aziz', 'Hamza Qadir']],
      ['WAK', ['Nasser Idris', 'Saif Rahman']],
    ])
      for (const name of names) {
        const u = await person(name);
        await assign(u.id, washerRole, branches[code].id);
        branches[code].washers.push(u);
      }

    // ── books: a revenue account for the car wash ───────────────────────────────
    const revenue =
      (await prisma.account.findFirst({ where: { companyId: company.id, code: '4200' } })) ??
      (await prisma.account.create({
        data: {
          companyId: company.id,
          code: '4200',
          name: 'Car wash revenue',
          nameAr: 'إيرادات غسيل السيارات',
          type: 'revenue',
          isPosting: true,
          reportingClass: null,
        },
      }));
    const settings = await get('/posting-settings');
    await put('/posting-settings', {
      version: settings.version,
      labourRevenueAccountId: settings.labourRevenueAccount?.id ?? null,
      receivableAccountId: settings.receivableAccount?.id ?? null,
      cashAccountId: settings.cashAccount?.id ?? null,
      cardAccountId: settings.cardAccount?.id ?? null,
      bankAccountId: settings.bankAccount?.id ?? null,
      inventoryAccountId: settings.inventoryAccount?.id ?? null,
      goodsReceivedAccountId: settings.goodsReceivedAccount?.id ?? null,
      stockAdjustmentAccountId: settings.stockAdjustmentAccount?.id ?? null,
      cogsAccountId: settings.cogsAccount?.id ?? null,
      partsRevenueAccountId: settings.partsRevenueAccount?.id ?? null,
      washRevenueAccountId: revenue.id,
    });

    // ── services, stations, branch settings ─────────────────────────────────────
    const svc = {};
    const existing = (await get('/wash-services')).services;
    const have = (code) => existing.find((x) => x.code === code);
    // Creating a service answers with the whole catalogue.
    const created = (code, list) => list.services.find((x) => x.code === code);
    for (const [code, kind, name, nameAr, durationMinutes, sheetRow, prices] of SERVICES_CW) {
      svc[code] =
        have(code) ??
        (await created(
          code,
          await post('/wash-services', {
            code,
            kind,
            name,
            nameAr,
            durationMinutes,
            sheetRow,
            prices: CLASSES.map((vehicleClass, i) => ({ vehicleClass, price: String(prices[i]) })),
            includes: [],
          }),
        ));
    }
    svc.FULL =
      have('FULL') ??
      (await created(
        'FULL',
        await post('/wash-services', {
          code: 'FULL',
          kind: 'package',
          name: 'Full care package',
          nameAr: 'باقة العناية الكاملة',
          durationMinutes: 75,
          sheetRow: null,
          prices: CLASSES.map((vehicleClass, i) => ({ vehicleClass, price: String([85, 105, 135, 165][i]) })),
          includes: [svc.BODY.id, svc.INT.id, svc.ENGINE.id],
        }),
      ));
    for (const [code, count, qcMode] of [
      ['DOH', 4, 'anyone'],
      ['WAK', 2, 'none'],
    ]) {
      const b = branches[code];
      for (let i = 1; i <= count; i++)
        // A station that already exists (an earlier run, bays cannot be deleted) is simply kept.
        await post(`/branches/${b.id}/wash-stations`, {
          code: `${code === 'DOH' ? 'W' : 'WS'}${i}`,
          name: `Wash station ${i}`,
        }).catch((e) => {
          if (!/→ 409/.test(e.message)) throw e;
        });
      const first = await get(`/branches/${b.id}/wash-bookings`);
      await put(`/branches/${b.id}/wash-setting`, { version: first.settingVersion, qcMode });
      const saved = await get(`/branches/${b.id}/wash-bookings`);
      await put(`/branches/${b.id}/wash-hours`, {
        version: saved.settingVersion,
        opens: '07:00',
        closes: '22:00',
        closedDays: [],
      });
    }

    // ── commissions and offers (set up on day one) ──────────────────────────────
    if (!(await prisma.washCommissionRule.count({ where: { companyId: company.id } }))) {
      await post('/wash-commission-rules', {
        serviceId: null,
        kind: 'percent',
        value: '8',
        effectiveFrom: start,
      });
      await post('/wash-commission-rules', {
        serviceId: svc.POLISH.id,
        kind: 'percent',
        value: '15',
        effectiveFrom: start,
      });
    }
    const offerIds = [];
    for (const body of [
      {
        kind: 'promotion',
        name: 'Polish week: 20 % off',
        nameAr: 'أسبوع التلميع: خصم 20٪',
        percent: '20',
        serviceId: svc.POLISH.id,
        startsOn: addDays(today, -14),
        endsOn: addDays(today, 14),
      },
      {
        kind: 'visits',
        name: 'Every 5th wash half price',
        nameAr: 'الغسلة الخامسة بنصف السعر',
        percent: '50',
        threshold: 5,
        startsOn: start,
      },
      {
        kind: 'points',
        name: '100 points: 10 % off',
        nameAr: '100 نقطة: خصم 10٪',
        percent: '10',
        threshold: 100,
        pointsPerUnit: '1',
        startsOn: start,
      },
    ]) {
      let offer = await prisma.washOffer.findFirst({ where: { companyId: company.id, name: body.name } });
      if (!offer) {
        await post('/wash-offers', body);
        offer = await prisma.washOffer.findFirstOrThrow({
          where: { companyId: company.id, name: body.name },
        });
      }
      if (!offer.approvedBy) await post(`/wash-offers/${offer.id}/actions`, { action: 'approve' }, second);
      offerIds.push(offer.id);
    }

    // ── the cars ────────────────────────────────────────────────────────────────
    const vehicles = (
      await prisma.vehicle.findMany({ where: { companyId: company.id }, orderBy: { plate: 'asc' } })
    ).map((v) => ({ id: v.id, cls: classOf(v.make ?? '', v.model ?? '') }));
    if (vehicles.length < 20) throw new Error('the sample company has too few cars');
    // Regulars come back often, so the loyalty offers have something to show.
    const regulars = vehicles.slice(0, 18);

    // ── one wash, start to finish ───────────────────────────────────────────────
    const SERVICE_SETS = [
      ['BODY'],
      ['BODY'],
      ['AUTO'],
      ['AUTO'],
      ['NOGREASE'],
      ['GREASE'],
      ['JACK'],
      ['BODY', 'INT'],
      ['AUTO', 'INT'],
      ['FULL'],
      ['BODY', 'POLISH'],
      ['GREASE', 'ENGINE'],
    ];
    const order = (id) => get(`/wash-orders/${id}`);
    const act = async (id, body, user = admin) => {
      const o = await order(id);
      return post(`/wash-orders/${id}/actions`, { version: o.version, ...body }, user);
    };
    // Billing: an offer if one applies, a small discount (approved by a second person) now and then,
    // then payment before handover.
    const settle = async (id, day, hour, minute, minutes) => {
      const offers = await get(`/wash-orders/${id}/offers`);
      const usable = offers.offers.find((o) => o.canApply);
      if (usable && chance(0.8)) {
        await post(`/wash-orders/${id}/offer`, { version: offers.discountVersion, offerId: usable.id });
      } else if (chance(0.1)) {
        await put(`/wash-orders/${id}/discount`, {
          version: offers.discountVersion,
          discountPct: '5',
          reason: 'Regular customer',
        });
      }
      let bill = await get(`/wash-orders/${id}/billing`);
      if (bill.discountNeedsApproval) {
        await post(`/wash-orders/${id}/discount/approval`, { version: bill.discountVersion }, second);
        bill = await get(`/wash-orders/${id}/billing`);
      }
      clock(at(day, hour, minute + 8 + minutes));
      if (bill.free) {
        await act(id, { action: 'collect' });
        return id;
      }
      const after = await post(`/wash-orders/${id}/invoices`, { total: bill.total });
      const invoice = after.documents.find((d) => d.kind === 'invoice');
      const method = pick(['cash', 'cash', 'card', 'card', 'bank']);
      await post(`/wash-invoices/${invoice.id}/payments`, {
        method,
        amount: bill.total,
        reference: method === 'cash' ? undefined : `${method.toUpperCase()}-${int(100000, 999999)}`,
        idempotencyKey: randomUUID(),
      });
      await act(id, { action: 'collect' });
      return id;
    };

    const wash = async (code, day, hour, minute, stage = 'done') => {
      const b = branches[code];
      const v = chance(0.55) ? pick(regulars) : pick(vehicles);
      const set = pick(SERVICE_SETS).map((c) => svc[c].id);
      const crew = pick(b.washers);
      clock(at(day, hour, minute));
      const created = await post(
        `/branches/${b.id}/wash-orders`,
        {
          idempotencyKey: randomUUID(),
          vehicleId: v.id,
          vehicleClass: v.cls,
          serviceIds: set,
          staffIds: stage === 'waiting' ? [] : [crew.id],
          stationId: stage === 'waiting' ? null : 'auto',
          notes: chance(0.08) ? 'Customer asks for extra care on the wheels' : null,
        },
        front[code],
      );
      const id = created.id;
      if (stage === 'waiting') return id;
      const minutes = int(15, 45);
      clock(at(day, hour, minute + 4));
      await act(id, { action: 'start' }, crew);
      if (stage === 'washing') return id;
      clock(at(day, hour, minute + 4 + minutes));
      await act(id, { action: 'finish' }, crew);
      if (b.code === 'DOH') {
        if (stage === 'quality_check') return id;
        await act(id, { action: 'pass' }, checker);
      }
      if (stage === 'ready') return id;
      await settle(id, day, hour, minute, minutes);
      return id;
    };

    // ── history: busy weekends, quieter weekdays, never overlapping on a station ─
    let washes = 0;
    // A stopped run is picked up after the last day it reached; a car it left ready is billed first.
    const last = await prisma.washOrder.findFirst({
      where: { companyId: company.id },
      orderBy: { createdAt: 'desc' },
    });
    const resumeAfter = last ? iso(last.createdAt.getTime()) : null;
    if (resumeAfter) {
      clock(at(resumeAfter, 20));
      for (const o of await prisma.washOrder.findMany({ where: { companyId: company.id, status: 'ready' } }))
        await settle(o.id, resumeAfter, 20, 0, 20);
    }
    for (let d = -DAYS; d < 0; d++) {
      const day = addDays(today, d);
      if (resumeAfter && day <= resumeAfter) continue;
      const weekend = [5, 6].includes(weekday(day));
      for (const code of ['DOH', 'WAK']) {
        const count = code === 'DOH' ? (weekend ? int(9, 13) : int(5, 9)) : weekend ? int(4, 6) : int(2, 4);
        let minuteOfDay = 7 * 60 + int(0, 40);
        for (let i = 0; i < count; i++) {
          // Cars come in and are finished before the next one, so a branch with one crew member stays honest.
          await wash(code, day, Math.floor(minuteOfDay / 60), minuteOfDay % 60);
          washes++;
          minuteOfDay += int(55, 95);
          if (minuteOfDay > 20 * 60) break;
        }
      }
      // A wash that was cancelled now and then.
      if (chance(0.25)) {
        const b = branches.DOH;
        const v = pick(vehicles);
        clock(at(day, 18, 30));
        const o = await post(`/branches/${b.id}/wash-orders`, {
          idempotencyKey: randomUUID(),
          vehicleId: v.id,
          vehicleClass: v.cls,
          serviceIds: [svc.BODY.id],
          staffIds: [],
          stationId: null,
          notes: null,
        });
        await act(o.id, { action: 'cancel', reason: 'Customer left before the wash started' });
      }
    }
    clock(END);

    // ── today: a live board ─────────────────────────────────────────────────────
    const nowQatar = new RealDate(END + TZ_HOURS * 3_600_000);
    const hour = Math.max(7, nowQatar.getUTCHours() - 1);
    for (const stage of [
      'done',
      'done',
      'ready',
      'quality_check',
      'washing',
      'washing',
      'waiting',
      'waiting',
    ])
      await wash('DOH', today, hour, int(0, 20), stage);
    await wash('WAK', today, hour, 5, 'done');
    await wash('WAK', today, hour, 30, 'washing');

    // ── bookings for the next two days ──────────────────────────────────────────
    for (const [offsetDays, time] of [
      [1, '08:00'],
      [1, '09:30'],
      [1, '11:00'],
      [1, '16:30'],
      [2, '08:30'],
      [2, '10:00'],
      [2, '17:00'],
    ]) {
      const v = pick(regulars);
      await post(`/branches/${branches.DOH.id}/wash-bookings`, {
        vehicleId: v.id,
        vehicleClass: v.cls,
        serviceIds: [svc[pick(['BODY', 'FULL', 'GREASE', 'AUTO'])].id],
        date: addDays(today, offsetDays),
        time,
        stationId: 'auto',
        notes: null,
      });
    }

    const demoUsers = await prisma.user.findMany({
      where: { oidcIssuer: ISSUER, status: 'active', roleAssignments: { some: { companyId: company.id } } },
      select: { email: true },
      orderBy: { email: 'asc' },
    });
    console.log(`DEMO_USER_EMAILS=${demoUsers.map((u) => u.email).join(',')}`);
    const n = (model) => prisma[model].count({ where: { companyId: company.id } });
    console.log(
      `Car wash sample data added to "${COMPANY.legalName}": ${await n('washOrder')} washes (${washes} over ${DAYS} days plus today), ${await n('washBooking')} bookings, ${await n('washCommissionEntry')} commission entries, ${await n('washOffer')} offers, ${calls} API requests.`,
    );
  } finally {
    await prisma.user.updateMany({ where: { oidcIssuer: ISSUER }, data: { isPlatformAdmin: false } });
    await app.close();
  }
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
