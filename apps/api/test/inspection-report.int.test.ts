import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { INSPECTION_POINT_COUNT, INSPECTION_SECTIONS } from '@erp/validation';
import sharp from 'sharp';
import request from 'supertest';
import { api, bootApp, createUser, uid, type TestAuth } from './helpers';

// WMS-030 full vehicle inspection report: who records it, scoring done by the server, a completed
// report fixed (API and database), point photos, and private share links (token hashed, revocable,
// expiring, no customer data, every refusal a plain 404).

let app: INestApplication;
let auth: TestAuth;
let prisma: PrismaClient;
let companyId: string;
const ids: Record<string, string> = {};
const tok: Record<string, string> = {};
const base = () => `/companies/${companyId}`;
const report = (jobId: string) => `${base()}/jobs/${jobId}/full-inspection`;
const allPoints = INSPECTION_SECTIONS.flatMap((s) => s.points);

/** Every point very good, except the ones overridden. */
function results(over: Record<string, object> = {}) {
  return allPoints.map((p) => ({
    key: p.key,
    rating: 'very_good',
    findings: [],
    note: null,
    reading: p.kind === 'percent' ? 90 : null,
    ...(over[p.key] ?? {}),
  }));
}
const image = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#2255aa' } })
    .jpeg()
    .toBuffer();
const pub = (path: string) => request(app.getHttpServer()).get(`/api/v1/public/inspection-reports/${path}`);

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
async function newJob() {
  return (
    await api(app, tok.advisor)
      .post(`${base()}/jobs`, {
        branchId: ids.DOH,
        vehicleId: ids.vehicle,
        complaint: 'Pre-purchase inspection',
        odometerIn: 81234,
        fuelLevel: 'half',
        tasks: [{ description: 'Full inspection', estimatedHours: '2' }],
      })
      .expect(201)
  ).body as { id: string; version: number; tasks: { id: string }[] };
}

beforeAll(async () => {
  ({ app, auth, prisma } = await bootApp());
  const admin = await createUser(prisma, { platformAdmin: true });
  tok.admin = await auth.sign(admin.sub);
  const c = api(app, tok.admin);
  companyId = (
    await c
      .post('/companies', {
        code: `V${uid()}`,
        legalName: 'Inspection fixture',
        baseCurrency: 'QAR',
        timezone: 'Asia/Qatar',
        initialAdminUserId: admin.id,
      })
      .expect(201)
  ).body.id;
  for (const code of ['DOH', 'WAK'])
    ids[code] = (await c.post(`${base()}/branches`, { code, name: code }).expect(201)).body.id;
  await person(
    'advisor',
    ['crm.customer.read', 'crm.customer.manage', 'workshop.job.read', 'workshop.job.manage'],
    ids.DOH!,
  );
  await person('tech', ['workshop.job.read', 'workshop.job.work'], ids.DOH!);
  await person('otherTech', ['workshop.job.read', 'workshop.job.work'], ids.DOH!);
  await person('viewer', ['workshop.job.read'], ids.DOH!);
  await person('wakAdvisor', ['workshop.job.read', 'workshop.job.manage'], ids.WAK!);
  const customer = (
    await api(app, tok.advisor)
      .post(`${base()}/customers`, { name: 'Private Buyer', phone: '+97455550909' })
      .expect(201)
  ).body.id;
  ids.vehicle = (
    await api(app, tok.advisor)
      .post(`${base()}/vehicles`, {
        customerId: customer,
        plate: 'V 900',
        make: 'Toyota',
        model: 'Land Cruiser',
        year: 2021,
        vin: 'JTMHV05J604123456',
      })
      .expect(201)
  ).body.id;
  const j = await newJob();
  ids.job = j.id;
  await api(app, tok.advisor)
    .post(`${base()}/jobs/${j.id}/tasks/${j.tasks[0]!.id}/assign`, {
      version: j.version,
      technicianId: ids.tech,
    })
    .expect(200);
});

afterAll(async () => {
  await prisma.$disconnect();
  await app.close();
});

describe('full inspection report', () => {
  it('is started once per job, by a manager or the technician on the job', async () => {
    await api(app, tok.advisor).get(report(ids.job!)).expect(404);
    await api(app, tok.viewer).post(report(ids.job!)).expect(403);
    await api(app, tok.otherTech).post(report(ids.job!)).expect(403); // not on this job
    await api(app, tok.wakAdvisor).post(report(ids.job!)).expect(404); // other branch
    const r = (await api(app, tok.tech).post(report(ids.job!)).expect(201)).body;
    expect(r).toMatchObject({ status: 'draft', version: 1, canEdit: true, canShare: false });
    expect(r.sections.map((s: { key: string }) => s.key)).toEqual(INSPECTION_SECTIONS.map((s) => s.key));
    expect(r.missing).toHaveLength(INSPECTION_POINT_COUNT);
    expect(r.summary.score).toBeNull();
    expect(r.customerName).toBe('Private Buyer');
    expect(r.vehicle).toMatchObject({ plate: 'V 900', make: 'Toyota', year: 2021 });
    await api(app, tok.advisor).post(report(ids.job!)).expect(409);
    const job = (await api(app, tok.advisor).get(`${base()}/jobs/${ids.job}`).expect(200)).body;
    expect(job.events.at(-1).kind).toBe('report_started');
  });

  it('saves drafts with server-side rules and optimistic versions', async () => {
    const put = (t: string, body: object) => api(app, t).put(report(ids.job!)).send(body);
    await put(tok.viewer!, { version: 1, points: [] }).expect(403);
    // A finding that belongs to another point, and "bad" without saying why, are refused.
    await put(tok.tech!, {
      version: 1,
      points: [{ key: 'horn', rating: 'good', findings: ['repainted'] }],
    }).expect(400);
    await put(tok.tech!, { version: 1, points: [{ key: 'horn', rating: 'bad', findings: [] }] }).expect(400);
    const saved = (
      await put(tok.tech!, {
        version: 1,
        odometer: 81234,
        notes: { important: 'Front accident repaired', wear: 'Tyres worn', other: null },
        sectionNotes: [{ section: 'body', note: 'Several panels refinished' }],
        points: [
          { key: 'hood', rating: 'bad', findings: ['repainted', 'bolts_opened'], reading: 340 },
          { key: 'engine_health', rating: 'very_good', reading: 87 },
          { key: 'wipers', rating: 'good', findings: ['blades'] },
        ],
      }).expect(200)
    ).body;
    expect(saved.version).toBe(2);
    expect(saved.odometer).toBe(81234);
    expect(saved.notes.important).toBe('Front accident repaired');
    const body = saved.sections.find((s: { key: string }) => s.key === 'body');
    expect(body.note).toBe('Several panels refinished');
    const hood = body.points.find((p: { key: string }) => p.key === 'hood');
    expect(hood).toMatchObject({ rating: 'bad', reading: 340, kind: 'panel' });
    expect(hood.findings.map((f: { key: string }) => f.key)).toEqual(['repainted', 'bolts_opened']);
    expect(hood.findings[0].ar).toMatch(/[؀-ۿ]/);
    expect(body.summary.counts.bad).toBe(1);
    expect(saved.missing).toHaveLength(INSPECTION_POINT_COUNT - 3);
    // A stale version is refused.
    await put(tok.advisor!, { version: 1, points: [] }).expect(409);
  });

  it('takes photos per check point and removes them while a draft', async () => {
    const send = (t: string, pointKey: string) =>
      request(app.getHttpServer())
        .post(`/api/v1${report(ids.job!)}/photos`)
        .set('Authorization', `Bearer ${t}`)
        .field('pointKey', pointKey)
        .field('caption', 'Overspray on hinge');
    const img = await image();
    await send(tok.tech!, 'not_a_point').attach('files', img, 'a.jpg').expect(400);
    await send(tok.viewer!, 'hood').attach('files', img, 'a.jpg').expect(403);
    await send(tok.tech!, 'hood').attach('files', Buffer.from('not an image'), 'x.jpg').expect(422);
    const r = (
      await send(tok.tech!, 'hood').attach('files', img, 'a.jpg').attach('files', img, 'b.jpg').expect(200)
    ).body;
    const hood = r.sections
      .flatMap((s: { points: object[] }) => s.points)
      .find((p: { key: string }) => p.key === 'hood');
    expect(hood.photos).toHaveLength(2);
    ids.photo = hood.photos[0].id;
    const thumb = await api(app, tok.viewer)
      .get(`${report(ids.job!)}/photos/${ids.photo}?size=thumb`)
      .expect(200);
    expect(thumb.headers['content-type']).toBe('image/jpeg');
    const after = (
      await api(app, tok.tech)
        .delete(`${report(ids.job!)}/photos/${hood.photos[1].id}`)
        .expect(200)
    ).body;
    expect(
      after.sections
        .flatMap((s: { points: { photos: object[] }[] }) => s.points)
        .flatMap((p: { photos: object[] }) => p.photos),
    ).toHaveLength(1);
  });

  it('completes only when every point is rated, scores it, and then it never changes', async () => {
    let r = (await api(app, tok.advisor).get(report(ids.job!)).expect(200)).body;
    await api(app, tok.tech)
      .post(`${report(ids.job!)}/complete`, { version: r.version })
      .expect(422);
    r = (
      await api(app, tok.tech)
        .put(report(ids.job!))
        .send({
          version: r.version,
          odometer: 81234,
          notes: { important: 'Front accident repaired', wear: null, other: null },
          points: results({
            hood: { rating: 'bad', findings: ['repainted'], reading: 340 },
            wipers: { rating: 'good', findings: ['blades'] },
            rt_cruise: { rating: 'not_available' },
          }),
        })
        .expect(200)
    ).body;
    expect(r.missing).toEqual([]);
    const done = (
      await api(app, tok.tech)
        .post(`${report(ids.job!)}/complete`, { version: r.version })
        .expect(200)
    ).body;
    const rated = INSPECTION_POINT_COUNT - 1;
    const expected = Math.round((((rated - 2) * 100 + 60) / rated) * 10) / 10;
    expect(done).toMatchObject({ status: 'completed', canEdit: false });
    expect(done.summary.score).toBe(expected);
    expect(done.summary.grade).toBe('A+');
    expect(done.summary.counts).toEqual({ very_good: rated - 2, good: 1, bad: 1, not_available: 1 });
    expect(done.completedAt).not.toBeNull();
    expect(done.inspectorName).toBe('tech');
    // Fixed: the API refuses every change ...
    await api(app, tok.advisor).put(report(ids.job!)).send({ version: done.version, points: [] }).expect(409);
    await api(app, tok.advisor)
      .post(`${report(ids.job!)}/complete`, { version: done.version })
      .expect(409);
    await api(app, tok.advisor)
      .delete(`${report(ids.job!)}/photos/${ids.photo}`)
      .expect(409);
    // ... and so does the database, whatever the caller.
    await expect(
      prisma.vehicleInspectionPoint.updateMany({
        where: { inspectionId: done.id },
        data: { rating: 'good' },
      }),
    ).rejects.toThrow(/vehicle_inspection_completed/);
    await expect(
      prisma.vehicleInspection.update({ where: { id: done.id }, data: { odometer: 1 } }),
    ).rejects.toThrow(/vehicle_inspection_completed/);
    await expect(
      prisma.vehicleInspectionPhoto.deleteMany({ where: { inspectionId: done.id } }),
    ).rejects.toThrow(/vehicle_inspection_completed/);
    const job = (await api(app, tok.advisor).get(`${base()}/jobs/${ids.job}`).expect(200)).body;
    expect(job.events.at(-1)).toMatchObject({ kind: 'report_completed' });
  });

  it('shares the completed report through a private, revocable link', async () => {
    await api(app, tok.tech)
      .post(`${report(ids.job!)}/shares`, {})
      .expect(403); // managers only
    const created = (
      await api(app, tok.advisor)
        .post(`${report(ids.job!)}/shares`, { expiresInDays: 7 })
        .expect(201)
    ).body;
    expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(created.share.active).toBe(true);
    // Only the hash is stored.
    const row = await prisma.vehicleInspectionShare.findUniqueOrThrow({ where: { id: created.share.id } });
    expect(row.tokenHash).not.toContain(created.token);
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    const view = (await pub(created.token).expect(200)).body;
    expect(view).toMatchObject({
      status: 'completed',
      jobNumber: expect.any(String),
      companyName: 'Inspection fixture',
    });
    expect(view.summary.grade).toBe('A+');
    expect(view.vehicle.plate).toBe('V 900');
    // No customer or staff-only data on the public page.
    expect(view).not.toHaveProperty('customerName');
    expect(view).not.toHaveProperty('shares');
    expect(view).not.toHaveProperty('jobId');
    expect(JSON.stringify(view)).not.toContain('Private Buyer');
    expect(JSON.stringify(view)).not.toContain('+97455550909');
    const ph = await pub(`${created.token}/photos/${ids.photo}?size=thumb`).expect(200);
    expect(ph.headers['content-type']).toBe('image/jpeg');
    expect(ph.headers['cache-control']).toContain('no-store');

    // Wrong, malformed and other-report photo requests are all a plain 404.
    await pub('x'.repeat(43)).expect(404);
    await pub('short').expect(404);
    await pub(`${created.token}/photos/00000000-0000-0000-0000-000000000000`).expect(404);

    const staff = (await api(app, tok.advisor).get(report(ids.job!)).expect(200)).body;
    expect(staff.shares[0]).toMatchObject({ id: created.share.id, viewCount: 1, active: true });
    expect(staff.canShare).toBe(true);
    // Technicians do not see the links.
    expect((await api(app, tok.tech).get(report(ids.job!)).expect(200)).body.shares).toEqual([]);

    await api(app, tok.advisor)
      .post(`${report(ids.job!)}/shares/${created.share.id}/revoke`, {})
      .expect(200);
    await api(app, tok.advisor)
      .post(`${report(ids.job!)}/shares/${created.share.id}/revoke`, {})
      .expect(409);
    await pub(created.token).expect(404);
    await pub(`${created.token}/photos/${ids.photo}`).expect(404);
    // A revoked link cannot be switched back on, even directly in the database.
    await expect(
      prisma.vehicleInspectionShare.update({
        where: { id: created.share.id },
        data: { revokedAt: null, revokedBy: null },
      }),
    ).rejects.toThrow(/vehicle_inspection_share_immutable/);
  });

  it('expires links and refuses links to drafts', async () => {
    const created = (
      await api(app, tok.advisor)
        .post(`${report(ids.job!)}/shares`, {})
        .expect(201)
    ).body;
    await prisma.$executeRaw`ALTER TABLE workshop.vehicle_inspection_share DISABLE TRIGGER vehicle_inspection_share_guard`;
    try {
      await prisma.vehicleInspectionShare.update({
        where: { id: created.share.id },
        data: { createdAt: new Date(Date.now() - 3 * 86_400_000), expiresAt: new Date(Date.now() - 1000) },
      });
    } finally {
      await prisma.$executeRaw`ALTER TABLE workshop.vehicle_inspection_share ENABLE TRIGGER vehicle_inspection_share_guard`;
    }
    await pub(created.token).expect(404);

    const j = await newJob();
    await api(app, tok.advisor).post(report(j.id)).expect(201);
    await api(app, tok.advisor)
      .post(`${report(j.id)}/shares`, {})
      .expect(409);
    const draft = await prisma.vehicleInspection.findFirstOrThrow({ where: { jobId: j.id } });
    await expect(
      prisma.vehicleInspectionShare.create({
        data: {
          companyId,
          inspectionId: draft.id,
          tokenHash: 'a'.repeat(64),
          expiresAt: new Date(Date.now() + 86_400_000),
          createdBy: ids.advisor!,
        },
      }),
    ).rejects.toThrow(/vehicle_inspection_share_needs_completed_report/);
    await expect(prisma.vehicleInspection.delete({ where: { id: draft.id } })).rejects.toThrow(
      /vehicle_inspection_delete_forbidden/,
    );
  });

  it('cannot be started or changed on a closed job', async () => {
    const j = await newJob();
    await api(app, tok.advisor).post(report(j.id)).expect(201);
    await api(app, tok.advisor)
      .post(`${base()}/jobs/${j.id}/cancel`, { version: j.version, reason: 'Customer withdrew' })
      .expect(200);
    const r = (await api(app, tok.advisor).get(report(j.id)).expect(200)).body;
    expect(r.canEdit).toBe(false);
    await api(app, tok.advisor).put(report(j.id)).send({ version: r.version, points: [] }).expect(409);
    const k = await newJob();
    await api(app, tok.advisor)
      .post(`${base()}/jobs/${k.id}/cancel`, { version: k.version, reason: 'Customer withdrew' })
      .expect(200);
    await api(app, tok.advisor).post(report(k.id)).expect(409);
  });
});
