/** The filters of the job cards screen, as they appear in its URL (no server-only imports). */
import { JOB_FLAGS, JOB_SCOPES, JOB_STATUSES, type JobStatus } from '@erp/validation';

export type JobLayout = 'board' | 'list';
export type JobShow = (typeof JOB_SCOPES)[number];
export type JobFlag = (typeof JOB_FLAGS)[number];

export interface JobFilters {
  layout: JobLayout;
  show: JobShow;
  status: JobStatus | '';
  flag: JobFlag | '';
  /** A category id, "none" for jobs without one, or empty for all. */
  category: string;
  /** A user id, "me", or empty for anyone. */
  technician: string;
  branch: string;
  q: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (v: unknown) => (typeof v === 'string' ? v : '');
const defaultShow = (layout: JobLayout): JobShow => (layout === 'list' ? 'all' : 'open');

/**
 * Reads the URL; anything unexpected counts as "not filtered". The API validates again. The board
 * shows open work only, so looking at anything else means the list.
 */
export function parseJobFilters(sp: Record<string, string | string[] | undefined>): JobFilters {
  const asked: JobLayout = sp.view === 'list' ? 'list' : 'board';
  const show = JOB_SCOPES.find((s) => s === sp.show) ?? defaultShow(asked);
  const category = one(sp.category);
  const technician = one(sp.technician);
  const branch = one(sp.branch);
  return {
    layout: show === 'open' ? asked : 'list',
    show,
    status: JOB_STATUSES.find((s) => s === sp.status) ?? '',
    flag: JOB_FLAGS.find((f) => f === sp.flag) ?? '',
    category: category === 'none' || UUID.test(category) ? category : '',
    technician: technician === 'me' || UUID.test(technician) ? technician : '',
    branch: UUID.test(branch) ? branch : '',
    q: one(sp.q).trim().slice(0, 80),
  };
}

/** The screen's address with these filters, some of them changed. */
export function jobsHref(base: string, filters: JobFilters, change: Partial<JobFilters> = {}): string {
  const f = { ...filters, ...change };
  if (f.show !== 'open') f.layout = 'list';
  const q = new URLSearchParams();
  if (f.layout === 'list') q.set('view', 'list');
  if (f.show !== defaultShow(f.layout)) q.set('show', f.show);
  for (const key of ['status', 'flag', 'category', 'technician', 'branch', 'q'] as const)
    if (f[key]) q.set(key, f[key]);
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** What the API is asked for. */
export function jobsQuery(f: JobFilters) {
  return {
    show: f.show,
    ...(f.status ? { status: f.status } : {}),
    ...(f.flag ? { flag: f.flag } : {}),
    ...(f.category ? { categoryId: f.category } : {}),
    ...(f.technician ? { technicianId: f.technician } : {}),
    ...(f.branch ? { branchId: f.branch } : {}),
    ...(f.q ? { q: f.q } : {}),
  };
}

/** The stages of the board: open statuses grouped so that every job is in view without scrolling. */
export const JOB_STAGES = [
  { key: 'waiting', statuses: ['draft', 'approved', 'assigned'] },
  { key: 'workshop', statuses: ['in_progress', 'rework'] },
  { key: 'qc', statuses: ['qc'] },
  { key: 'ready', statuses: ['ready'] },
] as const satisfies readonly { key: string; statuses: readonly JobStatus[] }[];
