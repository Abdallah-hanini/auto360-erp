import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  INSPECTION_SECTIONS,
  inspectionPoint,
  missingRatings,
  PHOTO_LIMITS,
  shareTokenSchema,
  summarizeRatings,
  type CreateShareLinkInput,
  type InspectionRating,
  type InspectionVersionInput,
  type SaveInspectionInput,
} from '@erp/validation';
import type { CompanyScope, Principal } from '../auth/principal';
import { AuthzService } from '../authz/authz.service';
import { resolveScope, type AssignmentGrant } from '../authz/scope';
import { conflict, forbidden, notFound, unprocessable } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { writeAudit, type AuditContext } from '../platform/audit';
import { enqueueOutbox } from '../platform/outbox';
import type {
  CreatedShareLinkDto,
  InspectionReportBaseDto,
  InspectionReportDto,
  InspectionShareDto,
  PublicInspectionReportDto,
} from './inspection.dto';
import { OPEN_STATUSES } from './lifecycle';
import { processPhoto, type ProcessedPhoto } from './photo-processing';

type Tx = Prisma.TransactionClient;

/** Evidence photos per report (about 80 points; a few photos each where something is found). */
export const INSPECTION_PHOTO_LIMIT = 120;

const jobSelect = {
  id: true,
  companyId: true,
  branchId: true,
  vehicleId: true,
  number: true,
  status: true,
  tasks: { select: { technicianId: true } },
} satisfies Prisma.JobCardSelect;
type JobRow = Prisma.JobCardGetPayload<{ select: typeof jobSelect }>;

const reportInclude = {
  company: { select: { legalName: true, legalNameAr: true, phone: true } },
  branch: { select: { name: true, nameAr: true } },
  vehicle: { select: { plate: true, make: true, model: true, year: true, color: true, vin: true } },
  job: { select: { number: true, status: true, customer: { select: { name: true } } } },
  points: true,
  sectionNotes: true,
  photos: {
    select: { id: true, pointKey: true, caption: true, width: true, height: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.VehicleInspectionInclude;
type ReportRow = Prisma.VehicleInspectionGetPayload<{ include: typeof reportInclude }>;

const covers = (grants: AssignmentGrant[], companyId: string, permission: string, branchId: string) => {
  const s = resolveScope(companyId, permission, grants);
  return !!s && (s.allBranches || s.branchIds.includes(branchId));
};
const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');
const isOpen = (status: string) => (OPEN_STATUSES as readonly string[]).includes(status);

/**
 * Full vehicle inspection report on a job (WMS-030): a draft is recorded point by point, then
 * completed once every point is rated; from then on it is a fixed record (database triggers) that
 * can be printed or shared through a revocable private link.
 */
@Injectable()
export class InspectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  // ── staff ──────────────────────────────────────────────────────────────────

  async get(scope: CompanyScope, p: Principal, jobId: string): Promise<InspectionReportDto> {
    const job = await this.loadJob(this.prisma, scope, jobId);
    const report = await this.loadReport(this.prisma, job);
    if (!report) throw notFound('Inspection report');
    return this.staffDto(report, job, p);
  }

  async start(scope: CompanyScope, p: Principal, jobId: string, ctx: AuditContext) {
    await this.prisma.$transaction(async (tx) => {
      const job = await this.loadJob(tx, scope, jobId);
      if (!isOpen(job.status)) throw conflict('A report can only be started on an open job');
      await this.mustEdit(p, job);
      // Serialise per job so two people starting at once get a clear answer.
      await tx.$executeRaw`SELECT 1 FROM workshop.job_card WHERE id = ${job.id}::uuid FOR UPDATE`;
      const existing = await tx.vehicleInspection.findUnique({
        where: { companyId_jobId: { companyId: job.companyId, jobId: job.id } },
        select: { id: true },
      });
      if (existing) throw conflict('This job already has an inspection report');
      const created = await tx.vehicleInspection.create({
        data: {
          companyId: job.companyId,
          branchId: job.branchId,
          jobId: job.id,
          vehicleId: job.vehicleId,
          createdBy: p.userId,
        },
      });
      await this.jobEvent(tx, job, p.userId, 'report_started', {});
      await writeAudit(tx, ctx, {
        action: 'workshop.inspection.start',
        entityType: 'vehicle_inspection',
        entityId: created.id,
        companyId: job.companyId,
        branchId: job.branchId,
        after: { jobId: job.id },
      });
    });
    return this.get(scope, p, jobId);
  }

  async save(
    scope: CompanyScope,
    p: Principal,
    jobId: string,
    input: SaveInspectionInput,
    ctx: AuditContext,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { job, report } = await this.editable(tx, scope, p, jobId, input.version);
      await tx.vehicleInspectionPoint.deleteMany({ where: { inspectionId: report.id } });
      await tx.vehicleInspectionSectionNote.deleteMany({ where: { inspectionId: report.id } });
      const points = input.points.filter(
        (x) => x.rating || x.findings.length || x.note || x.reading !== null,
      );
      if (points.length) {
        await tx.vehicleInspectionPoint.createMany({
          data: points.map((x) => ({
            companyId: job.companyId,
            inspectionId: report.id,
            pointKey: x.key,
            sectionKey: inspectionPoint(x.key)!.section.key,
            rating: x.rating,
            findings: x.findings,
            note: x.note,
            reading: x.reading,
          })),
        });
      }
      const notes = input.sectionNotes.filter((n): n is { section: string; note: string } => !!n.note);
      if (notes.length) {
        await tx.vehicleInspectionSectionNote.createMany({
          data: notes.map((n) => ({
            companyId: job.companyId,
            inspectionId: report.id,
            sectionKey: n.section,
            note: n.note,
          })),
        });
      }
      await tx.vehicleInspection.update({
        where: { id: report.id },
        data: {
          odometer: input.odometer,
          noteImportant: input.notes.important,
          noteWear: input.notes.wear,
          noteOther: input.notes.other,
        },
      });
      await writeAudit(tx, ctx, {
        action: 'workshop.inspection.save',
        entityType: 'vehicle_inspection',
        entityId: report.id,
        companyId: job.companyId,
        branchId: job.branchId,
        before: { version: input.version },
        after: { points: points.length, rated: points.filter((x) => x.rating).length },
      });
    });
    return this.get(scope, p, jobId);
  }

  async complete(
    scope: CompanyScope,
    p: Principal,
    jobId: string,
    input: InspectionVersionInput,
    ctx: AuditContext,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { job, report } = await this.editable(tx, scope, p, jobId, input.version);
      const points = await tx.vehicleInspectionPoint.findMany({
        where: { inspectionId: report.id },
        select: { pointKey: true, rating: true },
      });
      const missing = missingRatings(points.map((x) => ({ key: x.pointKey, rating: x.rating })));
      if (missing.length) {
        throw unprocessable(`Rate every check point first: ${missing.length} still without a rating`);
      }
      const summary = summarizeRatings(points.map((x) => x.rating as InspectionRating));
      // missingRatings guarantees at least one rating; a report of only "not available" has no score.
      if (summary.score === null) throw unprocessable('At least one point must be rated');
      await tx.vehicleInspection.update({
        where: { id: report.id },
        data: {
          status: 'completed',
          score: new Prisma.Decimal(summary.score.toFixed(1)),
          grade: summary.grade,
          completedBy: p.userId,
          completedAt: new Date(),
        },
      });
      await this.jobEvent(tx, job, p.userId, 'report_completed', {
        score: summary.score,
        grade: summary.grade,
      });
      await writeAudit(tx, ctx, {
        action: 'workshop.inspection.complete',
        entityType: 'vehicle_inspection',
        entityId: report.id,
        companyId: job.companyId,
        branchId: job.branchId,
        before: { status: 'draft', version: input.version },
        after: { status: 'completed', score: summary.score, grade: summary.grade, counts: summary.counts },
      });
      await enqueueOutbox(tx, ctx, {
        companyId: job.companyId,
        aggregateType: 'vehicle_inspection',
        aggregateId: report.id,
        eventType: 'workshop.inspection.completed',
        payload: { inspectionId: report.id, jobId: job.id, score: summary.score, grade: summary.grade },
      });
    });
    return this.get(scope, p, jobId);
  }

  // ── photos ─────────────────────────────────────────────────────────────────

  async addPhotos(
    scope: CompanyScope,
    p: Principal,
    jobId: string,
    files: { buffer: Buffer }[],
    meta: { pointKey: string; caption: string | null },
    ctx: AuditContext,
  ) {
    if (files.length === 0) throw unprocessable('Choose at least one photo');
    if (files.length > PHOTO_LIMITS.maxPerUpload)
      throw unprocessable(`At most ${PHOTO_LIMITS.maxPerUpload} photos at a time`);
    if (!inspectionPoint(meta.pointKey)) throw unprocessable('Unknown check point');
    // Fail fast before the (slow) image work; checked again in the transaction.
    {
      const job = await this.loadJob(this.prisma, scope, jobId);
      const report = await this.loadReport(this.prisma, job);
      if (!report) throw notFound('Inspection report');
      if (report.status !== 'draft') throw conflict('The report is completed; it cannot change');
      await this.mustEdit(p, job);
    }
    const processed: ProcessedPhoto[] = [];
    for (const f of files) processed.push(await processPhoto(f.buffer));
    await this.prisma.$transaction(async (tx) => {
      const job = await this.loadJob(tx, scope, jobId);
      const report = await tx.vehicleInspection.findUnique({
        where: { companyId_jobId: { companyId: job.companyId, jobId: job.id } },
        select: { id: true, status: true },
      });
      if (!report) throw notFound('Inspection report');
      await tx.$executeRaw`SELECT 1 FROM workshop.vehicle_inspection WHERE id = ${report.id}::uuid FOR UPDATE`;
      if (report.status !== 'draft') throw conflict('The report is completed; it cannot change');
      if (!isOpen(job.status)) throw conflict('The job is closed');
      await this.mustEdit(p, job);
      const existing = await tx.vehicleInspectionPhoto.count({ where: { inspectionId: report.id } });
      if (existing + processed.length > INSPECTION_PHOTO_LIMIT) {
        throw unprocessable(
          `A report can hold at most ${INSPECTION_PHOTO_LIMIT} photos (${existing} already)`,
        );
      }
      const ids: string[] = [];
      for (const ph of processed) {
        const row = await tx.vehicleInspectionPhoto.create({
          data: {
            companyId: job.companyId,
            inspectionId: report.id,
            pointKey: meta.pointKey,
            caption: meta.caption,
            content: new Uint8Array(ph.content),
            thumbnail: new Uint8Array(ph.thumbnail),
            width: ph.width,
            height: ph.height,
            sizeBytes: ph.content.length,
            sha256: ph.sha256,
            uploadedBy: p.userId,
          },
          select: { id: true },
        });
        ids.push(row.id);
      }
      await writeAudit(tx, ctx, {
        action: 'workshop.inspection.photo_add',
        entityType: 'vehicle_inspection',
        entityId: report.id,
        companyId: job.companyId,
        branchId: job.branchId,
        after: { pointKey: meta.pointKey, photoIds: ids },
      });
    });
    return this.get(scope, p, jobId);
  }

  async removePhoto(scope: CompanyScope, p: Principal, jobId: string, photoId: string, ctx: AuditContext) {
    await this.prisma.$transaction(async (tx) => {
      const job = await this.loadJob(tx, scope, jobId);
      const report = await tx.vehicleInspection.findUnique({
        where: { companyId_jobId: { companyId: job.companyId, jobId: job.id } },
        select: { id: true, status: true },
      });
      if (!report) throw notFound('Inspection report');
      if (report.status !== 'draft') throw conflict('The report is completed; it cannot change');
      await this.mustEdit(p, job);
      const removed = await tx.vehicleInspectionPhoto.deleteMany({
        where: { id: photoId, inspectionId: report.id },
      });
      if (removed.count === 0) throw notFound('Photo');
      await writeAudit(tx, ctx, {
        action: 'workshop.inspection.photo_remove',
        entityType: 'vehicle_inspection',
        entityId: report.id,
        companyId: job.companyId,
        branchId: job.branchId,
        before: { photoId },
      });
    });
    return this.get(scope, p, jobId);
  }

  async photo(scope: CompanyScope, jobId: string, photoId: string, size: 'full' | 'thumb'): Promise<Buffer> {
    const job = await this.loadJob(this.prisma, scope, jobId);
    const report = await this.prisma.vehicleInspection.findUnique({
      where: { companyId_jobId: { companyId: job.companyId, jobId: job.id } },
      select: { id: true },
    });
    if (!report) throw notFound('Photo');
    return this.photoBytes(report.id, photoId, size);
  }

  // ── share links ────────────────────────────────────────────────────────────

  async createShare(
    scope: CompanyScope,
    p: Principal,
    jobId: string,
    input: CreateShareLinkInput,
    ctx: AuditContext,
  ): Promise<CreatedShareLinkDto> {
    const token = randomBytes(32).toString('base64url');
    const share = await this.prisma.$transaction(async (tx) => {
      const job = await this.loadJob(tx, scope, jobId);
      const report = await tx.vehicleInspection.findUnique({
        where: { companyId_jobId: { companyId: job.companyId, jobId: job.id } },
        select: { id: true, status: true },
      });
      if (!report) throw notFound('Inspection report');
      await this.mustShare(p, job);
      if (report.status !== 'completed') throw conflict('Complete the report before sharing it');
      const now = new Date();
      const row = await tx.vehicleInspectionShare.create({
        data: {
          companyId: job.companyId,
          inspectionId: report.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + input.expiresInDays * 86_400_000),
          createdBy: p.userId,
          createdAt: now,
        },
      });
      await this.jobEvent(tx, job, p.userId, 'report_shared', { expiresAt: row.expiresAt.toISOString() });
      await writeAudit(tx, ctx, {
        action: 'workshop.inspection.share',
        entityType: 'vehicle_inspection',
        entityId: report.id,
        companyId: job.companyId,
        branchId: job.branchId,
        after: { shareId: row.id, expiresAt: row.expiresAt.toISOString() },
      });
      return row;
    });
    const names = await this.userNames([share.createdBy]);
    return { token, share: this.shareDto(share, names) };
  }

  async revokeShare(scope: CompanyScope, p: Principal, jobId: string, shareId: string, ctx: AuditContext) {
    await this.prisma.$transaction(async (tx) => {
      const job = await this.loadJob(tx, scope, jobId);
      await this.mustShare(p, job);
      const share = await tx.vehicleInspectionShare.findFirst({
        where: { id: shareId, inspection: { companyId: job.companyId, jobId: job.id } },
        select: { id: true, inspectionId: true, revokedAt: true },
      });
      if (!share) throw notFound('Share link');
      if (share.revokedAt) throw conflict('This link is already switched off');
      await tx.vehicleInspectionShare.update({
        where: { id: share.id },
        data: { revokedAt: new Date(), revokedBy: p.userId },
      });
      await this.jobEvent(tx, job, p.userId, 'report_share_revoked', {});
      await writeAudit(tx, ctx, {
        action: 'workshop.inspection.share_revoke',
        entityType: 'vehicle_inspection',
        entityId: share.inspectionId,
        companyId: job.companyId,
        branchId: job.branchId,
        before: { shareId: share.id },
      });
    });
    return this.get(scope, p, jobId);
  }

  // ── public (share link) ────────────────────────────────────────────────────

  /** Every refusal (bad, unknown, expired or revoked token) looks the same: not found. */
  private async activeShare(token: string) {
    if (!shareTokenSchema.safeParse(token).success) throw notFound('Report');
    const share = await this.prisma.vehicleInspectionShare.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, inspectionId: true, expiresAt: true, revokedAt: true },
    });
    if (!share || share.revokedAt || share.expiresAt <= new Date()) throw notFound('Report');
    return share;
  }

  async publicReport(token: string): Promise<PublicInspectionReportDto> {
    const share = await this.activeShare(token);
    const report = await this.prisma.vehicleInspection.findUnique({
      where: { id: share.inspectionId },
      include: reportInclude,
    });
    if (!report || report.status !== 'completed') throw notFound('Report');
    await this.prisma.vehicleInspectionShare.update({
      where: { id: share.id },
      data: { viewCount: { increment: 1 }, lastViewedAt: new Date() },
    });
    const base = await this.baseDto(report);
    return { ...base, linkExpiresAt: share.expiresAt.toISOString() };
  }

  async publicPhoto(token: string, photoId: string, size: 'full' | 'thumb'): Promise<Buffer> {
    const share = await this.activeShare(token);
    return this.photoBytes(share.inspectionId, photoId, size);
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private async photoBytes(inspectionId: string, photoId: string, size: 'full' | 'thumb') {
    const photo = await this.prisma.vehicleInspectionPhoto.findFirst({
      where: { id: photoId, inspectionId },
      select: size === 'thumb' ? { thumbnail: true } : { content: true },
    });
    if (!photo) throw notFound('Photo');
    const bytes =
      (photo as { thumbnail?: Uint8Array }).thumbnail ?? (photo as { content: Uint8Array }).content;
    return Buffer.from(bytes);
  }

  private async loadJob(db: Tx | PrismaService, scope: CompanyScope, jobId: string): Promise<JobRow> {
    const job = await db.jobCard.findUnique({
      where: { companyId_id: { companyId: scope.companyId, id: jobId } },
      select: jobSelect,
    });
    if (!job || (!scope.allBranches && !scope.branchIds.includes(job.branchId))) throw notFound('Job card');
    return job;
  }

  private loadReport(db: Tx | PrismaService, job: JobRow) {
    return db.vehicleInspection.findUnique({
      where: { companyId_jobId: { companyId: job.companyId, jobId: job.id } },
      include: reportInclude,
    });
  }

  /** The draft, its version bumped (optimistic concurrency), after every rule is checked. */
  private async editable(tx: Tx, scope: CompanyScope, p: Principal, jobId: string, version: number) {
    const job = await this.loadJob(tx, scope, jobId);
    const report = await tx.vehicleInspection.findUnique({
      where: { companyId_jobId: { companyId: job.companyId, jobId: job.id } },
      select: { id: true, status: true },
    });
    if (!report) throw notFound('Inspection report');
    if (report.status !== 'draft') throw conflict('The report is completed; it cannot change');
    if (!isOpen(job.status)) throw conflict('The job is closed');
    await this.mustEdit(p, job);
    const bumped = await tx.vehicleInspection.updateMany({
      where: { id: report.id, version, status: 'draft' },
      data: { version: { increment: 1 } },
    });
    if (bumped.count === 0) throw conflict('The report was changed by someone else; reload and try again');
    return { job, report };
  }

  private async rights(p: Principal, job: JobRow) {
    const grants = await this.authz.grants(p.userId, job.companyId);
    const can = (perm: string) => covers(grants, job.companyId, perm, job.branchId);
    const manage = can('workshop.job.manage');
    const work = can('workshop.job.work') && job.tasks.some((t) => t.technicianId === p.userId);
    return { edit: manage || work, share: manage };
  }
  private async mustEdit(p: Principal, job: JobRow) {
    // Managers, or a technician working on this job (as for photos and found work).
    if (!(await this.rights(p, job)).edit) throw forbidden('You cannot record the inspection on this job');
  }
  private async mustShare(p: Principal, job: JobRow) {
    if (!(await this.rights(p, job)).share) throw forbidden('Only workshop managers can share reports');
  }

  private jobEvent(tx: Tx, job: JobRow, actorUserId: string, kind: string, data: Record<string, unknown>) {
    return tx.jobEvent.create({
      data: {
        companyId: job.companyId,
        jobId: job.id,
        actorUserId,
        kind,
        data: data as Prisma.InputJsonValue,
      },
    });
  }

  private async userNames(ids: (string | null)[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    if (!unique.length) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, displayName: true },
    });
    return new Map(users.map((u) => [u.id, u.displayName]));
  }

  private shareDto(
    s: {
      id: string;
      createdAt: Date;
      createdBy: string;
      expiresAt: Date;
      revokedAt: Date | null;
      viewCount: number;
      lastViewedAt: Date | null;
    },
    names: Map<string, string>,
  ): InspectionShareDto {
    return {
      id: s.id,
      createdAt: s.createdAt.toISOString(),
      createdByName: names.get(s.createdBy) ?? '—',
      expiresAt: s.expiresAt.toISOString(),
      revokedAt: s.revokedAt?.toISOString() ?? null,
      viewCount: s.viewCount,
      lastViewedAt: s.lastViewedAt?.toISOString() ?? null,
      active: !s.revokedAt && s.expiresAt > new Date(),
    };
  }

  /** Catalogue order, stored results merged in; scores computed here, never by a client. */
  private async baseDto(r: ReportRow): Promise<InspectionReportBaseDto> {
    const byKey = new Map(r.points.map((x) => [x.pointKey, x]));
    const sectionNotes = new Map(r.sectionNotes.map((n) => [n.sectionKey, n.note]));
    const photos = new Map<string, ReportRow['photos']>();
    for (const ph of r.photos) photos.set(ph.pointKey, [...(photos.get(ph.pointKey) ?? []), ph]);
    const sections = INSPECTION_SECTIONS.map((s) => {
      const points = s.points.map((pt) => {
        const stored = byKey.get(pt.key);
        const ticked = new Set(stored?.findings ?? []);
        return {
          key: pt.key,
          en: pt.en,
          ar: pt.ar,
          kind: pt.kind,
          rating: stored?.rating ?? null,
          findings: pt.findings.filter((x) => ticked.has(x.key)).map(({ key, en, ar }) => ({ key, en, ar })),
          options: pt.findings.map(({ key, en, ar }) => ({ key, en, ar })),
          note: stored?.note ?? null,
          reading: stored?.reading ?? null,
          photos: (photos.get(pt.key) ?? []).map((ph) => ({
            id: ph.id,
            pointKey: ph.pointKey,
            caption: ph.caption,
            width: ph.width,
            height: ph.height,
          })),
        };
      });
      return {
        key: s.key,
        en: s.en,
        ar: s.ar,
        note: sectionNotes.get(s.key) ?? null,
        summary: summarizeRatings(points.map((x) => x.rating as InspectionRating | null)),
        points,
      };
    });
    const names = await this.userNames([r.completedBy ?? r.createdBy]);
    const summary = summarizeRatings(r.points.map((x) => x.rating as InspectionRating | null));
    return {
      id: r.id,
      status: r.status,
      jobNumber: r.job.number,
      companyName: r.company.legalName,
      companyNameAr: r.company.legalNameAr,
      companyPhone: r.company.phone,
      branchName: r.branch.name,
      branchNameAr: r.branch.nameAr,
      vehicle: {
        plate: r.vehicle.plate,
        make: r.vehicle.make,
        model: r.vehicle.model,
        year: r.vehicle.year,
        color: r.vehicle.color,
        vin: r.vehicle.vin,
      },
      odometer: r.odometer,
      notes: { important: r.noteImportant, wear: r.noteWear, other: r.noteOther },
      // A completed report shows the score fixed at completion (it cannot differ, but it is the record).
      summary:
        r.status === 'completed' && r.score !== null
          ? { ...summary, score: Number(r.score), grade: r.grade }
          : summary,
      sections,
      inspectorName: names.get(r.completedBy ?? r.createdBy) ?? '—',
      completedAt: r.completedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    };
  }

  private async staffDto(r: ReportRow, job: JobRow, p: Principal): Promise<InspectionReportDto> {
    const rights = await this.rights(p, job);
    const base = await this.baseDto(r);
    const shares = rights.share
      ? await this.prisma.vehicleInspectionShare.findMany({
          where: { inspectionId: r.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        })
      : [];
    const names = await this.userNames(shares.map((s) => s.createdBy));
    return {
      ...base,
      jobId: r.jobId,
      version: r.version,
      customerName: r.job.customer.name,
      canEdit: rights.edit && r.status === 'draft' && isOpen(job.status),
      canShare: rights.share && r.status === 'completed',
      missing: missingRatings(r.points.map((x) => ({ key: x.pointKey, rating: x.rating }))),
      shares: shares.map((s) => this.shareDto(s, names)),
    };
  }
}
