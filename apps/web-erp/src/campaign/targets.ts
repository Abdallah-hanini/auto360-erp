import type { CopyKey } from './copy';

/**
 * Where the film's links lead: real routes of the ERP, under a company. `permission` is only used
 * to offer companies the person can use; the pages and the API enforce access themselves.
 */
export const TARGETS = {
  home: { path: '', permission: null, label: 'go.home' },
  dashboard: { path: '', permission: 'reports.financial.read', label: 'go.dashboard' },
  reports: { path: '/reports', permission: 'reports.financial.read', label: 'go.reports' },
  trial: { path: '/trial-balance', permission: 'reports.financial.read', label: 'go.trial' },
  jobs: { path: '/jobs', permission: 'workshop.job.read', label: 'go.jobs' },
  appointments: { path: '/appointments', permission: 'workshop.job.read', label: 'go.appointments' },
  parts: { path: '/parts', permission: 'inventory.read', label: 'go.parts' },
  stock: { path: '/stock', permission: 'inventory.read', label: 'go.stock' },
  bills: { path: '/supplier-bills', permission: 'purchasing.read', label: 'go.bills' },
} as const satisfies Record<string, { path: string; permission: string | null; label: CopyKey }>;

export type TargetId = keyof typeof TARGETS;
export const isTarget = (v: string): v is TargetId => Object.prototype.hasOwnProperty.call(TARGETS, v);

/** The film's address for a target; it signs the person in first when needed. */
export const openHref = (locale: string, target: TargetId) => `/${locale}/experience/open/${target}`;

/** Where the film's own page lives, for the sign-in page to return to. */
export const isCampaignReturn = (locale: string, path: string) =>
  path.startsWith(`/${locale}/experience/open/`);
