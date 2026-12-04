// Local development only. Builds a separate, readable sample company ("Gulf Auto Care (demo data)")
// with a year of workshop, stock, purchasing and accounting history, so every report has something
// clear to show. Everything goes through the real API (validation, permissions, posting rules); the
// only trick is a simulated clock that moves forward through the year. All names are invented.
//
//   pnpm build && pnpm demo:showcase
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

const CATEGORIES = {
  oil: ['Oils and fluids', 'الزيوت والسوائل'],
  fil: ['Filters', 'الفلاتر'],
  brk: ['Brakes', 'الفرامل'],
  ele: ['Electrical and ignition', 'الكهرباء والإشعال'],
  blt: ['Belts', 'السيور'],
  wip: ['Wipers', 'المساحات'],
  sus: ['Suspension', 'نظام التعليق'],
  col: ['Cooling and air conditioning', 'التبريد والتكييف'],
};
// sku, category, name, Arabic name, brand, unit, cost, price, Doha target, Al Wakrah target, supplier
const PARTS = [
  ['OIL-5W30', 'oil', 'Engine oil 5W-30', 'زيت محرك 5W-30', 'Qatra', 'litre', 21, 38, 220, 110, 0],
  ['OIL-ATF', 'oil', 'Automatic transmission fluid', 'زيت ناقل الحركة', 'Qatra', 'litre', 26, 46, 70, 30, 0],
  ['FLD-DOT4', 'oil', 'Brake fluid DOT 4', 'زيت فرامل DOT 4', 'Qatra', 'litre', 17, 32, 30, 16, 0],
  ['FLD-COOL', 'oil', 'Long-life coolant', 'سائل تبريد طويل العمر', 'Qatra', 'litre', 12, 23, 90, 40, 0],
  ['FLT-OIL', 'fil', 'Oil filter', 'فلتر زيت', 'Nordfil', 'each', 11, 24, 70, 36, 1],
  ['FLT-AIR', 'fil', 'Engine air filter', 'فلتر هواء المحرك', 'Nordfil', 'each', 23, 45, 36, 18, 1],
  ['FLT-CAB', 'fil', 'Cabin air filter', 'فلتر هواء المقصورة', 'Nordfil', 'each', 19, 39, 36, 18, 1],
  ['FLT-FUEL', 'fil', 'Fuel filter', 'فلتر وقود', 'Nordfil', 'each', 34, 62, 10, 5, 1],
  ['BRK-PADF', 'brk', 'Front brake pad set', 'طقم فحمات أمامية', 'Brakon', 'set', 92, 175, 26, 13, 2],
  ['BRK-PADR', 'brk', 'Rear brake pad set', 'طقم فحمات خلفية', 'Brakon', 'set', 78, 148, 16, 8, 2],
  ['BRK-DSCF', 'brk', 'Front brake disc', 'قرص فرامل أمامي', 'Brakon', 'each', 135, 245, 18, 8, 2],
  ['ELE-BAT70', 'ele', 'Battery 70 Ah', 'بطارية 70 أمبير', 'Voltix', 'each', 245, 390, 12, 6, 3],
  ['ELE-PLUG', 'ele', 'Iridium spark plug', 'شمعة إشعال إيريديوم', 'Voltix', 'each', 19, 36, 90, 44, 3],
  ['ELE-H4', 'ele', 'Headlight bulb H4', 'لمبة أمامية H4', 'Voltix', 'each', 14, 30, 24, 12, 3],
  ['ELE-ALT', 'ele', 'Alternator', 'دينامو', 'Voltix', 'each', 520, 820, 4, 1, 3],
  ['ELE-START', 'ele', 'Starter motor', 'سلف المحرك', 'Voltix', 'each', 430, 690, 3, 0, 3],
  ['BLT-DRIVE', 'blt', 'Drive belt', 'سير المحرك', 'Falcon Parts', 'each', 48, 92, 16, 8, 4],
  ['BLT-TIME', 'blt', 'Timing belt kit', 'طقم سير التوقيت', 'Falcon Parts', 'set', 290, 480, 5, 2, 4],
  ['WIP-24', 'wip', 'Wiper blade pair', 'زوج مساحات زجاج', 'Falcon Parts', 'set', 31, 65, 28, 14, 4],
  ['SUS-SHKF', 'sus', 'Front shock absorber', 'ممتص صدمات أمامي', 'Falcon Parts', 'each', 210, 355, 14, 6, 4],
  ['SUS-BUSH', 'sus', 'Control arm bush kit', 'طقم جلب المقصات', 'Falcon Parts', 'set', 66, 125, 8, 4, 4],
  ['COL-THERM', 'col', 'Thermostat', 'ثرموستات', 'Nordfil', 'each', 58, 110, 10, 5, 1],
  ['COL-PUMP', 'col', 'Water pump', 'طرمبة ماء', 'Falcon Parts', 'each', 185, 320, 6, 3, 4],
  ['COL-RAD', 'col', 'Radiator', 'رديتر', 'Falcon Parts', 'each', 380, 610, 4, 0, 4],
  ['COL-GAS', 'col', 'A/C refrigerant R134a', 'غاز مكيف R134a', 'Qatra', 'kg', 62, 120, 24, 12, 0],
  ['COL-COMP', 'col', 'A/C compressor', 'كمبروسر المكيف', 'Falcon Parts', 'each', 760, 1180, 2, 0, 4],
];
const SUPPLIERS = [
  ['Qatra Lubricants Trading', 'قطرة لتجارة الزيوت', 30],
  ['Nordfil Filters Distribution', 'نوردفيل لتوزيع الفلاتر', 30],
  ['Brakon Brake Systems', 'براكون لأنظمة الفرامل', 45],
  ['Voltix Auto Electrical', 'فولتكس للكهرباء', 30],
  ['Falcon Parts Wholesale', 'الصقر لقطع الغيار بالجملة', 60],
];
// weight, complaint, task, hours, parts
const SERVICES = [
  [
    22,
    'Due for a routine service',
    'Minor service: oil and filter',
    1,
    [
      ['OIL-5W30', 4.5],
      ['FLT-OIL', 1],
    ],
  ],
  [
    11,
    'Major periodic service',
    'Major periodic service',
    3.5,
    [
      ['OIL-5W30', 5],
      ['FLT-OIL', 1],
      ['FLT-AIR', 1],
      ['FLT-CAB', 1],
      ['ELE-PLUG', 4],
    ],
  ],
  [
    11,
    'Squealing noise when braking',
    'Replace front brake pads',
    1.5,
    [
      ['BRK-PADF', 1],
      ['FLD-DOT4', 0.5],
    ],
  ],
  [
    5,
    'Vibration when braking',
    'Replace front pads and discs',
    2.5,
    [
      ['BRK-PADF', 1],
      ['BRK-DSCF', 2],
    ],
  ],
  [4, 'Rear brakes worn', 'Replace rear brake pads', 1.5, [['BRK-PADR', 1]]],
  [
    7,
    'Car does not start in the morning',
    'Test charging system and replace battery',
    0.8,
    [['ELE-BAT70', 1]],
  ],
  [
    9,
    'Air conditioning not cold',
    'Air conditioning service',
    1.5,
    [
      ['COL-GAS', 0.8],
      ['FLT-CAB', 1],
    ],
  ],
  [
    4,
    'Engine temperature running high',
    'Cooling system repair',
    3,
    [
      ['FLD-COOL', 5],
      ['COL-THERM', 1],
    ],
  ],
  [
    2,
    'Coolant leak under the engine',
    'Replace water pump',
    3.5,
    [
      ['COL-PUMP', 1],
      ['FLD-COOL', 4],
    ],
  ],
  [
    1,
    'Radiator damaged',
    'Replace radiator',
    3,
    [
      ['COL-RAD', 1],
      ['FLD-COOL', 6],
    ],
  ],
  [5, 'Knocking noise from the front', 'Replace front shock absorbers', 3, [['SUS-SHKF', 2]]],
  [3, 'Steering feels loose', 'Replace control arm bushes', 2.5, [['SUS-BUSH', 1]]],
  [6, 'Check engine light is on', 'Engine diagnostics', 1, []],
  [6, 'Car pulls to one side', 'Wheel alignment and balancing', 1.2, []],
  [4, 'Belt noise on start', 'Replace drive belt', 1.2, [['BLT-DRIVE', 1]]],
  [1, 'Timing belt due by mileage', 'Replace timing belt kit', 5, [['BLT-TIME', 1]]],
  [
    4,
    'Wipers leave streaks, one headlight out',
    'Replace wipers and bulb',
    0.5,
    [
      ['WIP-24', 1],
      ['ELE-H4', 1],
    ],
  ],
  [3, 'Harsh gear changes', 'Transmission fluid service', 2, [['OIL-ATF', 6]]],
  [1, 'Battery warning light', 'Replace alternator', 2, [['ELE-ALT', 1]]],
];
/** Kinds of work for the job cards; the first rule that matches the first task wins. */
const JOB_KINDS = [
  ['Brakes', 'الفرامل', /brake|pads/i],
  ['Air conditioning and cooling', 'التكييف والتبريد', /air conditioning|cooling|water pump|radiator/i],
  ['Electrical', 'الكهرباء', /battery|alternator|bulb/i],
  ['Suspension and steering', 'التعليق والتوجيه', /shock|bush|alignment/i],
  ['Engine and transmission', 'المحرك وناقل الحركة', /diagnostic|belt|transmission/i],
  ['Periodic service', 'الصيانة الدورية', /service/i],
];
const FIRST = [
  ['Ahmed', 'أحمد'],
  ['Fatima', 'فاطمة'],
  ['Khalid', 'خالد'],
  ['Mariam', 'مريم'],
  ['Yousef', 'يوسف'],
  ['Noura', 'نورة'],
  ['Hassan', 'حسن'],
  ['Layla', 'ليلى'],
  ['Omar', 'عمر'],
  ['Sara', 'سارة'],
  ['Ali', 'علي'],
  ['Huda', 'هدى'],
  ['Faisal', 'فيصل'],
  ['Aisha', 'عائشة'],
  ['Salem', 'سالم'],
];
const LAST = [
  ['Al-Najjar', 'النجار'],
  ['Haddad', 'حداد'],
  ['Al-Khatib', 'الخطيب'],
  ['Mansour', 'منصور'],
  ['Saleh', 'صالح'],
  ['Darwish', 'درويش'],
  ['Al-Amin', 'الأمين'],
  ['Nasser', 'ناصر'],
];
const FLEETS = [
  ['Pearl Delivery Services', 'اللؤلؤة لخدمات التوصيل'],
  ['Dune Contracting', 'الكثبان للمقاولات'],
  ['Corniche Car Rental', 'الكورنيش لتأجير السيارات'],
  ['Oasis Catering Supplies', 'الواحة لتموين المطاعم'],
  ['Marina Facility Management', 'المارينا لإدارة المرافق'],
  ['Skyline Logistics', 'الأفق للخدمات اللوجستية'],
];
const CARS = [
  ['Toyota', 'Land Cruiser'],
  ['Toyota', 'Camry'],
  ['Toyota', 'Hilux'],
  ['Nissan', 'Patrol'],
  ['Nissan', 'Altima'],
  ['Honda', 'Accord'],
  ['Hyundai', 'Tucson'],
  ['Kia', 'Sportage'],
  ['Lexus', 'ES 350'],
  ['Mitsubishi', 'Pajero'],
  ['Ford', 'Ranger'],
];
const COLORS = ['White', 'Silver', 'Black', 'Grey', 'Blue', 'Red'];

// ── database timestamps follow the simulated clock too ───────────────────────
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

async function main() {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1'].includes(url.hostname))
    throw new Error('Sample data is for a local development database only');
  url.hostname = '127.0.0.1';
  process.env.DATABASE_URL = url.href;

  const { createApp } = dist('bootstrap');
  const { loadApiEnv } = dist('config/env');
  const { PrismaService } = dist('infra/prisma.service');
  const { INSPECTION_ITEMS } = req('@erp/validation');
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
    if (await prisma.company.findFirst({ where: { code: COMPANY.code } }))
      throw new Error(`${COMPANY.code} already exists; the sample company is only built once`);

    const today = iso(END);
    const start = `${Number(today.slice(0, 4)) - 1}-12-01`;
    rewind(at(start, 6));

    const person = async (displayName, platformAdmin = false) => {
      const sub = displayName.toLowerCase().replace(/[^a-z]+/g, '.');
      const data = {
        oidcIssuer: ISSUER,
        oidcSubject: sub,
        email: `${sub}@showcase.invalid`,
        displayName,
        isPlatformAdmin: platformAdmin,
      };
      return prisma.user.upsert({
        where: { oidcIssuer_oidcSubject: { oidcIssuer: ISSUER, oidcSubject: sub } },
        update: { isPlatformAdmin: platformAdmin, status: 'active' },
        create: data,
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
      if (method === 'POST' && route.includes('/journals')) headers['Idempotency-Key'] = randomUUID();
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

    // ── company, people, books ────────────────────────────────────────────────
    const admin = await person('Maya Rahman', true);
    const accountant = await person('Hadi Farouk');
    const inspector = await person('Tariq Saleh');
    const company = await call(admin, 'POST', '/companies', {
      ...COMPANY,
      baseCurrency: 'QAR',
      timezone: 'Asia/Qatar',
      initialAdminUserId: admin.id,
    });
    const C = `/companies/${company.id}`;
    const stampedAt = (await prisma.company.findUniqueOrThrow({ where: { id: company.id } })).createdAt;
    if (iso(stampedAt.getTime()) !== start)
      throw new Error('the simulated clock did not reach the database timestamps');
    const get = (r, u = admin) => call(u, 'GET', C + r);
    const post = (r, b, u = admin) => call(u, 'POST', C + r, b ?? {});
    const put = (r, b, u = admin) => call(u, 'PUT', C + r, b);

    const branches = {};
    for (const [code, name, nameAr] of [
      ['DOH', 'Doha — Industrial Area', 'الدوحة — المنطقة الصناعية'],
      ['WAK', 'Al Wakrah', 'الوكرة'],
    ])
      branches[code] = {
        code,
        id: (await post('/branches', { code, name, nameAr })).id,
        techs: [],
        bays: [],
        stock: new Map(),
      };
    const DOH = branches.DOH;
    const WAK = branches.WAK;

    const role = async (code, name, permissions) => (await post('/roles', { code, name, permissions })).id;
    const assign = (userId, roleId, branchId = null) =>
      post('/role-assignments', { userId, roleId, branchId });
    const reading = ['org.company.read', 'org.branch.read', 'workshop.job.read'];
    const techRole = await role('SHOP-TECH', 'Workshop technician', [...reading, 'workshop.job.work']);
    const qcRole = await role('SHOP-QC', 'Quality inspector', [...reading, 'workshop.job.qc']);
    const payRole = await role('SHOP-ACC', 'Company accountant', [
      'org.company.read',
      'org.branch.read',
      'purchasing.read',
      'purchasing.pay',
    ]);
    await assign(inspector.id, qcRole);
    await assign(accountant.id, payRole);
    for (const [branch, names] of [
      [DOH, ['Arun Nair', 'Joseph Santos', 'Karim Mansour']],
      [WAK, ['Peter Mwangi', 'Imran Qureshi']],
    ])
      for (const name of names) {
        const u = await person(name);
        await assign(u.id, techRole, branch.id);
        branch.techs.push(u);
      }
    // The demo accounts of this installation get the same jobs here, so the demo switcher shows this company too.
    let demoTechnician = null;
    const adminRole = (
      await prisma.role.findFirstOrThrow({ where: { companyId: company.id, code: 'company-admin' } })
    ).id;
    const owner = await prisma.user.findFirst({ where: { email: 'owner@shop.invalid' } });
    if (owner) await assign(owner.id, adminRole);
    for (const [email, code, scoped] of [
      ['accountant@shop.invalid', 'ACCOUNTANT', false],
      ['cashier@shop.invalid', 'CASHIER', true],
      ['technician@shop.invalid', 'TECHNICIAN', true],
    ]) {
      const u = await prisma.user.findFirst({ where: { email } });
      const src = await prisma.role.findFirst({ where: { code, companyId: { not: company.id } } });
      if (!u || !src) continue;
      const id = await role(code, src.name, src.permissions);
      await assign(u.id, id, scoped ? DOH.id : null);
      if (code === 'TECHNICIAN') demoTechnician = u;
    }

    const acc = {};
    for (const [key, code, name, nameAr, type, reportingClass] of [
      ['cash', '1000', 'Cash on hand', 'النقد في الصندوق', 'asset', 'cash'],
      ['bank', '1010', 'Bank current account', 'الحساب البنكي الجاري', 'asset', 'bank'],
      ['card', '1020', 'Card payments awaiting settlement', 'مدفوعات البطاقات قيد التسوية', 'asset', 'bank'],
      ['ar', '1100', 'Customers (receivables)', 'ذمم العملاء', 'asset', 'receivable'],
      ['inv', '1200', 'Parts inventory', 'مخزون قطع الغيار', 'asset', 'inventory'],
      ['transit', '1210', 'Stock in transit between branches', 'مخزون في الطريق', 'asset', 'inventory'],
      ['inputTax', '1300', 'Input tax (demo)', 'ضريبة المدخلات (تجريبية)', 'asset', null],
      ['equipment', '1500', 'Workshop equipment', 'معدات الورشة', 'asset', null],
      ['ap', '2000', 'Suppliers (payables)', 'ذمم الموردين', 'liability', 'payable'],
      ['grni', '2100', 'Goods received, not yet invoiced', 'بضاعة مستلمة غير مفوترة', 'liability', null],
      ['outputTax', '2200', 'Output tax (demo)', 'ضريبة المخرجات (تجريبية)', 'liability', null],
      ['capital', '3000', 'Owner capital', 'رأس مال المالك', 'equity', null],
      ['labour', '4000', 'Labour revenue', 'إيرادات أجور العمل', 'revenue', null],
      ['partsRev', '4100', 'Parts revenue', 'إيرادات قطع الغيار', 'revenue', null],
      ['cogs', '5000', 'Cost of parts sold', 'تكلفة القطع المباعة', 'expense', 'cogs'],
      ['variance', '5100', 'Purchase price differences', 'فروقات أسعار الشراء', 'expense', null],
      ['stockAdj', '5200', 'Stock count differences', 'فروقات جرد المخزون', 'expense', null],
      ['rent', '6000', 'Rent', 'الإيجار', 'expense', null],
      ['staff', '6100', 'Staff costs', 'تكاليف الموظفين', 'expense', null],
      ['utilities', '6200', 'Electricity, water and internet', 'الكهرباء والماء والإنترنت', 'expense', null],
      ['marketing', '6300', 'Marketing', 'التسويق', 'expense', null],
      ['sundry', '6400', 'Workshop consumables and sundries', 'مستهلكات ومصاريف متنوعة', 'expense', null],
    ])
      acc[key] = (await post('/accounts', { code, name, nameAr, type, isPosting: true, reportingClass })).id;
    for (const y of [Number(start.slice(0, 4)), Number(today.slice(0, 4))])
      await post('/fiscal-periods', { name: `FY${y}`, startDate: `${y}-01-01`, endDate: `${y}-12-31` });
    await put('/posting-settings', {
      version: (await get('/posting-settings')).version ?? 0,
      labourRevenueAccountId: acc.labour,
      partsRevenueAccountId: acc.partsRev,
      receivableAccountId: acc.ar,
      cashAccountId: acc.cash,
      cardAccountId: acc.card,
      bankAccountId: acc.bank,
      inventoryAccountId: acc.inv,
      goodsReceivedAccountId: acc.grni,
      stockAdjustmentAccountId: acc.stockAdj,
      cogsAccountId: acc.cogs,
      payablesAccountId: acc.ap,
      inputTaxAccountId: acc.inputTax,
      priceVarianceAccountId: acc.variance,
      transitAccountId: acc.transit,
    });
    for (const b of [DOH, WAK])
      await post(`/branches/${b.id}/labour-rates`, { rate: '180', effectiveFrom: start });
    const tax = (
      await post('/tax/codes', {
        code: 'DEMO5',
        name: 'Demo tax 5% (illustration only)',
        nameAr: 'ضريبة تجريبية 5٪ (للعرض فقط)',
        outputAccountId: acc.outputTax,
      })
    ).codes[0].id;
    await post(`/tax/codes/${tax}/rates`, { rate: '5', effectiveFrom: start });
    await put('/tax/settings', {
      version: (await get('/tax')).settings?.version ?? 0,
      pricesIncludeTax: false,
      defaultTaxCodeId: tax,
    });

    const journal = (branch, day, description, debit, credit, amount) =>
      post('/journals', {
        postingDate: day,
        description,
        branchId: branch?.id ?? null,
        lines: [
          { accountId: acc[debit], debit: money(amount), credit: '0' },
          { accountId: acc[credit], debit: '0', credit: money(amount) },
        ],
      });
    await journal(null, start, 'Owner capital paid into the bank', 'bank', 'capital', 600000);
    await journal(DOH, start, 'Lifts, compressors and diagnostic equipment', 'equipment', 'bank', 145000);
    await journal(DOH, start, 'Cash float for the Doha counter', 'cash', 'bank', 5000);

    for (const [b, n] of [
      [DOH, 4],
      [WAK, 3],
    ]) {
      for (let i = 1; i <= n; i++) {
        const board = await post(`/branches/${b.id}/bays`, { code: `${b.code[0]}${i}`, name: `Bay ${i}` });
        const found = (board.bays ?? []).find((x) => x.code === `${b.code[0]}${i}`);
        b.bays.push(found?.id ?? board.id);
      }
      await put(`/branches/${b.id}/workshop-schedule`, {
        version: 0,
        bays: n,
        slotMinutes: 30,
        hours: [0, 1, 2, 3, 4, 6].map((d) => ({ weekday: d, opens: '07:00', closes: '17:00' })),
      });
    }

    // ── catalogue, suppliers, customers ───────────────────────────────────────
    const categories = {};
    for (const [key, [name, nameAr]] of Object.entries(CATEGORIES))
      categories[key] = (await post('/part-categories', { name, nameAr })).categories.find(
        (c) => c.name === name,
      ).id;
    const kinds = [];
    for (const [name, nameAr, rule] of JOB_KINDS)
      kinds.push({
        rule,
        id: (await post('/job-categories', { name, nameAr })).categories.find((c) => c.name === name).id,
      });
    const parts = new Map();
    for (const [sku, cat, name, nameAr, brand, unit, cost, price, doh, wak, supplier] of PARTS) {
      const p = await post('/parts', { sku, name, nameAr, brand, unit, categoryId: categories[cat] });
      await put(`/parts/${p.id}/price`, { version: p.version, salePrice: money(price) });
      parts.set(sku, { id: p.id, sku, cost, supplier, target: { DOH: doh, WAK: wak } });
    }
    const suppliers = [];
    for (const [name, nameAr, terms] of SUPPLIERS)
      suppliers.push({
        id: (
          await post('/suppliers', {
            name,
            nameAr,
            phone: `+974 4400 ${1000 + suppliers.length * 111}`,
            email: `accounts${suppliers.length + 1}@supplier.example`,
            paymentTermsDays: terms,
          })
        ).id,
        terms,
        invoice: 100,
      });

    const fleet = [];
    let plate = 21000;
    const addCar = async (customer) => {
      const [make, model] = pick(CARS);
      plate += int(37, 911);
      const v = await post('/vehicles', {
        customerId: customer.id,
        plate: String(plate),
        make,
        model,
        year: int(2016, 2025),
        color: pick(COLORS),
      });
      fleet.push({
        id: v.id,
        name: customer.name,
        company: customer.company,
        km: int(15000, 160000),
        busy: false,
      });
    };
    const names = new Set();
    let phone = 50010000;
    const addCustomer = async (kind) => {
      let name, nameAr;
      if (kind === 'company') [name, nameAr] = FLEETS[names.size % FLEETS.length];
      else
        do {
          const f = pick(FIRST);
          const l = pick(LAST);
          [name, nameAr] = [`${f[0]} ${l[0]}`, `${f[1]} ${l[1]}`];
        } while (names.has(name));
      names.add(name);
      phone += int(11, 97);
      const c = await post('/customers', {
        kind,
        name,
        nameAr,
        phone: `+974${phone}`,
        email: kind === 'company' ? `fleet${names.size}@customer.example` : null,
      });
      const customer = { id: c.id, name, company: kind === 'company' };
      for (let i = 0; i < (kind === 'company' ? int(5, 8) : chance(0.22) ? 2 : 1); i++)
        await addCar(customer);
    };
    for (let i = 0; i < FLEETS.length; i++) await addCustomer('company');
    for (let i = 0; i < 45; i++) await addCustomer('individual');

    // Sales targets (net of tax) for the current year, company-wide and per branch.
    const year = today.slice(0, 4);
    for (let m = 1; m <= 12; m++) {
      const month = `${year}-${String(m).padStart(2, '0')}`;
      const total = 36000 + m * 1500;
      for (const [branchId, share] of [
        [null, 1],
        [DOH.id, 0.68],
        [WAK.id, 0.32],
      ])
        await put('/sales-targets', {
          month,
          branchId,
          amount: money(Math.round((total * share) / 500) * 500),
        });
    }

    // ── stock and purchasing ──────────────────────────────────────────────────
    const unbilled = [];
    const bills = [];
    const receive = async (branch, part, quantity, day) => {
      const supplier = suppliers[part.supplier];
      const after = await post(`/parts/${part.id}/receipts`, {
        branchId: branch.id,
        supplierId: supplier.id,
        quantity: String(quantity),
        unitCost: (part.cost * (0.97 + rnd() * 0.07)).toFixed(2),
        reference: `DN-${day.slice(2, 4)}${day.slice(5, 7)}-${int(1000, 9999)}`,
        idempotencyKey: randomUUID(),
      });
      const movement = after.movements[0];
      branch.stock.set(part.sku, (branch.stock.get(part.sku) ?? 0) + quantity);
      unbilled.push({
        branch,
        supplier,
        movement: movement.id,
        value: movement.value,
        due: addDays(day, int(3, 8)),
      });
    };
    const billReceipts = async (day, all = false) => {
      const ready = unbilled.filter((u) => all || u.due <= day);
      const groups = new Map();
      for (const u of ready) {
        const key = `${u.supplier.id}|${u.branch.id}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(u);
        unbilled.splice(unbilled.indexOf(u), 1);
      }
      for (const lines of groups.values()) {
        const { supplier, branch } = lines[0];
        supplier.invoice += 1;
        const bill = await post('/supplier-bills', {
          supplierId: supplier.id,
          branchId: branch.id,
          supplierInvoiceNo: `INV-${supplier.invoice}-${day.slice(2, 4)}`,
          billDate: day,
          taxCodeId: tax,
          lines: lines.map((l) => ({ movementId: l.movement, amount: l.value })),
          idempotencyKey: randomUUID(),
        });
        const late = chance(0.1);
        bills.push({
          id: bill.id,
          total: Number(bill.total),
          pay: addDays(day, supplier.terms + (late ? int(25, 70) : int(-4, 2))),
          part: chance(0.04),
        });
      }
    };
    const payBills = async (day) => {
      for (const b of bills.filter((x) => !x.paid && x.pay <= day)) {
        b.paid = true;
        await post(
          `/supplier-bills/${b.id}/payments`,
          {
            method: 'bank',
            amount: money(b.part ? b.total / 2 : b.total),
            reference: `TT-${int(100000, 999999)}`,
            idempotencyKey: randomUUID(),
          },
          accountant,
        );
      }
    };
    const SLOW = new Set(['ELE-START', 'COL-COMP', 'FLT-FUEL']);
    const restock = async (day, final) => {
      for (const branch of [DOH, WAK])
        for (const part of parts.values()) {
          const target = part.target[branch.code];
          if (!target || SLOW.has(part.sku)) continue;
          // The last weeks leave a few lines short, so the low-stock report has something to say.
          if (final && ['BRK-PADF', 'FLT-OIL', 'ELE-BAT70', 'SUS-SHKF', 'COL-THERM'].includes(part.sku))
            continue;
          const have = branch.stock.get(part.sku) ?? 0;
          if (have < target * 0.45) await receive(branch, part, Math.ceil(target - have), day);
        }
    };

    for (const branch of [DOH, WAK])
      for (const part of parts.values())
        if (part.target[branch.code]) await receive(branch, part, part.target[branch.code], start);

    // ── workshop ──────────────────────────────────────────────────────────────
    const weights = SERVICES.reduce((s, x) => s + x[0], 0);
    const service = () => {
      let r = rnd() * weights;
      return SERVICES.find((s) => (r -= s[0]) < 0) ?? SERVICES[0];
    };
    const job = async (j, path, body, user) => {
      j.dto = await post(`/jobs/${j.dto.id}/${path}`, { version: j.dto.version, ...body }, user);
    };
    const open = async (branch, day, car, appointment) => {
      const [, complaint, task, hours, uses] = appointment?.service ?? service();
      const available = uses.every(([sku, q]) => (branch.stock.get(sku) ?? 0) >= q);
      const [, c2, t2, h2, u2] = available ? [0, complaint, task, hours, uses] : SERVICES[12];
      car.busy = true;
      car.km += int(900, 6000);
      const lag = chance(0.72) ? 0 : chance(0.7) ? 1 : int(2, 4);
      const j = { branch, car, lag, uses: u2, hours: h2, day };
      j.dto = await post('/jobs', {
        branchId: branch.id,
        vehicleId: car.id,
        appointmentId: appointment?.id ?? null,
        complaint: c2,
        categoryId: kinds.find((k) => k.rule.test(t2))?.id ?? null,
        odometerIn: car.km,
        fuelLevel: pick(['quarter', 'half', 'three_quarters']),
        promisedAt: new RealDate(at(addDays(day, lag + (chance(0.12) ? -0 : 0)), 17)).toISOString(),
        tasks: [{ description: t2, estimatedHours: String(h2) }],
      });
      return j;
    };
    const approve = async (j) => {
      await job(j, 'inspection', { items: INSPECTION_ITEMS.map((i) => ({ key: i.key, status: 'ok' })) });
      await job(j, 'authorize', {
        authorizedByName: j.car.name,
        authorizedVia: pick(['in_person', 'phone', 'written']),
      });
    };
    const giveTo = async (j, tech) => {
      j.tech = tech ?? pick(j.branch.techs);
      await job(j, `tasks/${j.dto.tasks[0].id}/assign`, { technicianId: j.tech.id });
    };
    const begin = async (j) => {
      await job(j, 'start', {}, j.tech);
      for (const [sku, quantity] of j.uses) {
        if ((j.branch.stock.get(sku) ?? 0) < quantity) continue;
        const list = await post(`/jobs/${j.dto.id}/parts`, {
          partId: parts.get(sku).id,
          quantity: String(quantity),
        });
        const row = list.parts.find((x) => x.status === 'reserved' && x.partId === parts.get(sku).id);
        await post(`/job-parts/${row.id}/issue`, { idempotencyKey: randomUUID() });
        j.branch.stock.set(sku, j.branch.stock.get(sku) - quantity);
      }
      j.dto = await get(`/jobs/${j.dto.id}`);
    };
    const busyUntil = new Map();
    const work = async (j) => {
      const created = Date.parse(j.dto.createdAt);
      const from = Math.max(created + 20 * 60_000, busyUntil.get(j.tech.id) ?? 0, at(iso(Date.now()), 7, 30));
      const minutes = Math.round((j.hours * 60 * (0.8 + rnd() * 0.45)) / 5) * 5;
      const to = Math.min(from + minutes * 60_000, Date.now() - 60_000);
      if (to - from >= 10 * 60_000) {
        busyUntil.set(j.tech.id, to + 5 * 60_000);
        await post(`/jobs/${j.dto.id}/time-entries`, {
          taskId: j.dto.tasks[0].id,
          technicianId: j.tech.id,
          startedAt: new RealDate(from).toISOString(),
          endedAt: new RealDate(to).toISOString(),
          reason: 'Recorded from the job sheet',
        });
      }
      j.dto = await get(`/jobs/${j.dto.id}`);
      await job(j, `tasks/${j.dto.tasks[0].id}/complete`, {}, j.tech);
      await job(j, 'submit-qc', {}, j.tech);
    };
    const check = async (j) => {
      if (chance(0.05)) {
        await job(
          j,
          'qc',
          { result: 'fail', note: 'Road test: please re-check the work', reopenTaskIds: [j.dto.tasks[0].id] },
          inspector,
        );
        await job(j, `tasks/${j.dto.tasks[0].id}/complete`, {}, j.tech);
        await job(j, 'submit-qc', {}, j.tech);
      }
      await job(j, 'qc', { result: 'pass' }, inspector);
    };
    const invoice = async (j) => {
      let q = (await post(`/jobs/${j.dto.id}/quotes`)).quotes[0];
      q = (await post(`/quotes/${q.id}/issue`, { version: q.version })).quotes[0];
      await post(`/quotes/${q.id}/decision`, {
        version: q.version,
        decision: 'approve',
        authorizedByName: j.car.name,
        authorizedVia: 'phone',
      });
      const billing = await post(`/jobs/${j.dto.id}/invoices`, { quoteId: q.id });
      j.invoice = billing.documents.find((d) => d.kind === 'invoice' && !d.credited);
      j.quote = q.id;
    };
    const takings = { card: 0, cash: 0 };
    const pay = async (id, method, amount) => {
      await post(`/invoices/${id}/payments`, {
        method,
        amount: money(amount),
        reference: method === 'cash' ? null : `${method === 'card' ? 'POS' : 'TT'}-${int(100000, 999999)}`,
        idempotencyKey: randomUUID(),
      });
      if (method in takings) takings[method] += amount;
    };
    const later = [];
    const deliver = async (j, day) => {
      const total = Number(j.invoice.total);
      const onAccount = j.car.company ? chance(0.55) : chance(0.025);
      if (onAccount) {
        j.dto = await get(`/jobs/${j.dto.id}`);
        await post(`/jobs/${j.dto.id}/release-unpaid`, {
          version: j.dto.version,
          reason: j.car.company ? 'Fleet account: paid monthly' : 'Owner agreed to payment next week',
        });
        const r = rnd();
        // Most accounts are settled later, some in part, a few not at all.
        if (r < 0.9) later.push({ id: j.invoice.id, amount: total, day: addDays(day, int(15, 55)) });
        else if (r < 0.96)
          later.push({ id: j.invoice.id, amount: Math.round(total / 2), day: addDays(day, int(20, 60)) });
      } else await pay(j.invoice.id, pick(['card', 'card', 'card', 'cash', 'bank']), total);
      j.dto = await get(`/jobs/${j.dto.id}`);
      await job(j, 'deliver', { deliveredToName: j.car.name, odometerOut: j.car.km + int(2, 25) });
      j.car.busy = false;
    };

    // ── the year, day by day ──────────────────────────────────────────────────
    let waiting = [];
    const appointments = new Map();
    const workingDays = [];
    for (let d = start; d <= today; d = addDays(d, 1))
      if (weekday(d) !== 5 || d === today) workingDays.push(d);
    let transfer = 0;
    let late = 0;
    let month = '';
    const monthEnd = async (m) => {
      // Dated the last day of the month they belong to, so each month's profit is complete.
      const day = new RealDate(RealDate.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0))
        .toISOString()
        .slice(0, 10);
      const label = new RealDate(`${m}-01T00:00:00Z`).toLocaleString('en-GB', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      for (const [b, rent, staff, power] of [
        [DOH, 6200, 9800, 1300],
        [WAK, 2600, 4300, 620],
      ]) {
        await journal(b, day, `Rent — ${b.code}, ${label}`, 'rent', 'bank', rent);
        await journal(b, day, `Staff costs — ${b.code}, ${label}`, 'staff', 'bank', staff + int(-250, 400));
        await journal(
          b,
          day,
          `Electricity, water and internet — ${b.code}, ${label}`,
          'utilities',
          'bank',
          power + int(-120, 260),
        );
        await journal(
          b,
          day,
          `Rags, cleaners and sundries — ${b.code}, ${label}`,
          'sundry',
          'cash',
          int(180, 460),
        );
      }
      await journal(null, day, `Online and radio advertising, ${label}`, 'marketing', 'bank', int(600, 1700));
      if (takings.card > 0)
        await journal(null, day, `Card settlement from the bank, ${label}`, 'bank', 'card', takings.card);
      if (takings.cash > 1500)
        await journal(
          DOH,
          day,
          `Cash banked, ${label}`,
          'bank',
          'cash',
          Math.floor((takings.cash - 800) / 100) * 100,
        );
      takings.card = 0;
      takings.cash = 0;
    };

    for (const [index, day] of workingDays.entries()) {
      const daysLeft = workingDays.length - 1 - index;
      const progress = index / workingDays.length;
      if (month && day.slice(0, 7) !== month) {
        clock(at(day, 6, 45));
        await monthEnd(month);
        process.stdout.write(`  ${month} done (${calls} requests)\n`);
        // One transfer a month from Doha to Al Wakrah.
        const lines = ['OIL-5W30', 'FLT-OIL', 'FLT-CAB']
          .filter((s) => (DOH.stock.get(s) ?? 0) > 14)
          .map((s) => ({ partId: parts.get(s).id, quantity: '8', sku: s }));
        if (lines.length) {
          const t = await post('/transfers', {
            fromBranchId: DOH.id,
            toBranchId: WAK.id,
            lines: lines.map(({ partId, quantity }) => ({ partId, quantity })),
            note: 'Monthly top-up for Al Wakrah',
            idempotencyKey: randomUUID(),
          });
          await post(`/transfers/${t.id}/receive`);
          for (const l of lines) {
            DOH.stock.set(l.sku, DOH.stock.get(l.sku) - 8);
            WAK.stock.set(l.sku, (WAK.stock.get(l.sku) ?? 0) + 8);
          }
          transfer++;
        }
        if (Number(day.slice(5, 7)) % 3 === 0)
          for (const [b, sku] of [
            [DOH, 'ELE-PLUG'],
            [WAK, 'WIP-24'],
          ])
            if ((b.stock.get(sku) ?? 0) > 3) {
              await post(`/parts/${parts.get(sku).id}/adjustments`, {
                branchId: b.id,
                direction: 'out',
                quantity: '1',
                reason: 'Quarterly stock count: one unit short',
                idempotencyKey: randomUUID(),
              });
              b.stock.set(sku, b.stock.get(sku) - 1);
            }
        if (chance(0.5)) await addCustomer('individual');
      }
      month = day.slice(0, 7);

      clock(at(day, 7));
      if (weekday(day) === 0) await restock(day, daysLeft < 18);
      await billReceipts(day);
      await payBills(day);
      for (const l of later.filter((x) => !x.paid && x.day <= day)) {
        l.paid = true;
        await pay(l.id, 'bank', l.amount);
      }

      // Cars arriving.
      clock(at(day, 7, 15));
      const arrivals = [];
      // Today's cars are opened below, each left at a different stage.
      for (const branch of daysLeft > 0 ? [DOH, WAK] : []) {
        const rate =
          (branch === DOH ? 1.55 : 0.75) *
          (1 + progress * 0.75) *
          (['06', '07', '08'].includes(day.slice(5, 7)) ? 0.85 : 1);
        const booked = appointments.get(`${day}|${branch.code}`) ?? [];
        let count = Math.floor(rate) + (chance(rate % 1) ? 1 : 0);
        for (const a of booked) {
          if (a.noShow) continue;
          arrivals.push(await open(branch, day, a.car, a));
          count--;
        }
        for (let n = 0; n < count; n++) {
          const free = fleet.filter((c) => !c.busy);
          arrivals.push(await open(branch, day, pick(free)));
        }
      }
      if (daysLeft > 0)
        for (const j of arrivals) {
          // A few customers change their mind at the counter.
          if (chance(0.025)) {
            await job(j, 'cancel', { reason: 'Customer decided not to go ahead' });
            j.car.busy = false;
            continue;
          }
          await approve(j);
          await giveTo(j);
          j.start = day;
          j.finish = workingDays[Math.min(index + j.lag, workingDays.length - 2)];
          // A few recent jobs run late, so the overdue figures have something to show.
          if (daysLeft >= 2 && daysLeft <= 6 && late < 3 && chance(0.25)) {
            j.finish = '9999-12-31';
            late++;
          }
          waiting.push(j);
        }
      clock(at(day, 8));
      for (const j of waiting.filter((x) => !x.started)) {
        await begin(j);
        j.started = true;
      }

      // Cars leaving. A few jobs that started late in the year stay open for the live board.
      clock(at(day, 15, 30));
      const due = waiting.filter((j) => j.finish <= day && daysLeft > 0);
      for (const j of due) {
        await work(j);
        await check(j);
        await invoice(j);
        if (chance(0.006)) {
          await post(`/invoices/${j.invoice.id}/credit-note`, {
            reason: 'Invoice raised with the wrong payer; issued again',
          });
          const billing = await post(`/jobs/${j.dto.id}/invoices`, { quoteId: j.quote });
          j.invoice = billing.documents.find((d) => d.kind === 'invoice' && !d.credited);
        }
        await deliver(j, day);
      }
      waiting = waiting.filter((j) => !due.includes(j));

      // Bookings for the coming days (recent weeks only, plus next week).
      if (daysLeft < 20) {
        clock(at(day, 16));
        for (let ahead = 1; ahead <= 3; ahead++) {
          const target = addDays(day, ahead + (daysLeft === 0 ? 0 : 0));
          if (weekday(target) === 5 || appointments.has(`${target}|asked`)) continue;
          appointments.set(`${target}|asked`, true);
          for (const branch of [DOH, WAK]) {
            const list = [];
            const hours = branch === DOH ? [8, 9, 11, 13] : [8, 10, 12];
            for (const hour of hours.slice(0, branch === DOH ? int(2, 4) : int(1, 2))) {
              const car = pick(fleet.filter((c) => !c.busy && !c.booked));
              car.booked = true;
              const s = service();
              const a = await post('/appointments', {
                branchId: branch.id,
                vehicleId: car.id,
                startsAt: new RealDate(at(target, hour)).toISOString(),
                durationMinutes: 60,
                service: s[2],
                notes: null,
              });
              list.push({ id: a.id, version: a.version, car, service: s, noShow: chance(0.1) });
            }
            appointments.set(`${target}|${branch.code}`, list);
          }
        }
      }
      for (const branch of [DOH, WAK])
        for (const a of appointments.get(`${day}|${branch.code}`) ?? []) {
          a.car.booked = false;
          if (a.noShow && daysLeft > 0 && Date.now() > at(day, 14))
            await post(`/appointments/${a.id}/no-show`, { version: a.version }).catch(() => {});
        }
    }

    // ── today: a live workshop ────────────────────────────────────────────────
    clock(END - 60_000);
    await billReceipts(today, false);
    const live = [];
    for (let i = 0; i < 11; i++) {
      const branch = i % 3 === 2 ? WAK : DOH;
      const j = await open(branch, today, pick(fleet.filter((c) => !c.busy && !c.booked)));
      live.push(j);
    }
    const [draft, approved, assigned, mine, working, working2, working3, qc, rework, ready, ready2] = live;
    for (const j of live.filter((x) => x !== draft)) await approve(j);
    await giveTo(assigned, demoTechnician && assigned.branch === DOH ? demoTechnician : undefined);
    if (demoTechnician && mine.branch === DOH) await giveTo(mine, demoTechnician);
    else await giveTo(mine);
    for (const j of [working, working2, working3, qc, rework, ready, ready2]) {
      await giveTo(j);
      await begin(j);
    }
    for (const j of [qc, rework, ready, ready2]) {
      await job(j, `tasks/${j.dto.tasks[0].id}/complete`, {}, j.tech);
      await job(j, 'submit-qc', {}, j.tech);
    }
    await job(
      rework,
      'qc',
      {
        result: 'fail',
        note: 'Noise still present on the road test',
        reopenTaskIds: [rework.dto.tasks[0].id],
      },
      inspector,
    );
    for (const j of [ready, ready2]) await job(j, 'qc', { result: 'pass' }, inspector);
    await invoice(ready);
    for (const [j, b] of [
      [working, 0],
      [working2, 1],
      [working3, 2],
    ]) {
      j.dto = await get(`/jobs/${j.dto.id}`);
      await job(j, 'bay', { bayId: j.branch.bays[b] }).catch(() => {});
    }

    // Special orders: parts Al Wakrah does not keep.
    const orders = [];
    for (const sku of ['COL-RAD', 'ELE-START', 'COL-COMP']) {
      const j = await open(WAK, today, pick(fleet.filter((c) => !c.busy && !c.booked)));
      await approve(j);
      await giveTo(j);
      await post(`/jobs/${j.dto.id}/parts/order`, {
        partId: parts.get(sku).id,
        quantity: '1',
        supplierId: suppliers[parts.get(sku).supplier].id,
        orderRef: `PO-${int(2000, 2999)}`,
      });
      orders.push(sku);
    }
    await receive(WAK, parts.get('COL-RAD'), 1, today);

    // A transfer still on the road.
    await post('/transfers', {
      fromBranchId: DOH.id,
      toBranchId: WAK.id,
      lines: [
        { partId: parts.get('FLT-AIR').id, quantity: '4' },
        { partId: parts.get('FLD-COOL').id, quantity: '10' },
      ],
      note: 'On the afternoon van',
      idempotencyKey: randomUUID(),
    });

    // Reorder points.
    for (const branch of [DOH, WAK])
      for (const part of parts.values()) {
        const target = part.target[branch.code];
        if (!target || SLOW.has(part.sku)) continue;
        await put(`/parts/${part.id}/reorder-levels/${branch.id}`, {
          minQuantity: String(Math.max(1, Math.round(target * 0.35))),
          reorderQuantity: String(Math.max(1, Math.round(target * 0.65))),
        });
      }

    // Nothing to deliver for a year of sample events: mark them handled, then check the alerts once.
    await prisma.outboxEvent.updateMany({
      where: { companyId: company.id, publishedAt: null },
      data: { publishedAt: new Date() },
    });
    await post('/alerts/check');

    // Last year is finished: close its period, as an accountant would.
    for (const period of await prisma.fiscalPeriod.findMany({
      where: { companyId: company.id, status: 'open' },
    }))
      if (period.name !== `FY${today.slice(0, 4)}`)
        await post(`/fiscal-periods/${period.id}/close`, {
          version: period.version,
          reason: 'Year-end close of the sample books',
        });

    // ── proof that the reports agree with the books ───────────────────────────
    const [odd] =
      await prisma.$queryRaw`SELECT count(*)::int AS n FROM workshop.job_card WHERE company_id = ${company.id}::uuid AND delivered_at < created_at`;
    if (odd.n) throw new Error(`${odd.n} jobs were delivered before they were opened`);
    if (!(await prisma.taskTimeEntry.count({ where: { companyId: company.id } })))
      throw new Error('no labour time was recorded');
    const from = `${year}-01-01`;
    const range = `?from=${from}&to=${today}`;
    const summary = {
      trialBalance: await get(`/reports/trial-balance${range}`),
      balanceSheet: await get(`/reports/balance-sheet?asOf=${today}`),
      profitAndLoss: await get(`/reports/profit-and-loss${range}`),
      cashFlow: await get(`/reports/cash-flow${range}`),
      receivables: await get(`/reports/receivables-aging?asOf=${today}`),
      payables: await get(`/reports/payables-aging?asOf=${today}`),
      tax: await get(`/reports/tax-summary${range}`),
      sales: await get(`/reports/sales${range}`),
      customers: await get(`/reports/customers${range}`),
      operations: await get(`/reports/operations${range}`),
      stock: await get(`/reports/stock-movement${range}`),
      lowStock: await get('/reports/low-stock'),
      targets: await get(`/reports/targets?year=${year}`),
      valuation: await get('/inventory/valuation'),
      labour: await get(`/labour-time?from=${addDays(today, -60)}&to=${today}`),
    };
    if (process.env.SHOWCASE_REPORT)
      fs.writeFileSync(process.env.SHOWCASE_REPORT, JSON.stringify(summary, null, 1));
    const flags = {};
    for (const [name, report] of Object.entries(summary)) {
      const found = [
        ...JSON.stringify(report).matchAll(/"(reconciled|balanced|isBalanced)":(true|false)/g),
      ].map((m) => m[2] === 'true');
      if (found.length) flags[name] = found.every(Boolean);
    }
    console.log('Reconciliation:', flags);
    const bad = Object.entries(flags).filter(([, ok]) => !ok);
    if (bad.length) throw new Error(`these reports do not reconcile: ${bad.map(([n]) => n).join(', ')}`);
    const count = (model) => prisma[model].count({ where: { companyId: company.id } });
    console.log(
      `Built "${COMPANY.legalName}": ${await count('jobCard')} jobs, ${await count('invoice')} invoices, ${await count('journal')} journals, ${await count('customer')} customers, ${await count('part')} parts, ${calls} API requests.`,
    );
  } finally {
    // The builder account must not remain a platform administrator, even after a failure.
    await prisma.user.updateMany({ where: { oidcIssuer: ISSUER }, data: { isPlatformAdmin: false } });
    await app.close();
  }
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
