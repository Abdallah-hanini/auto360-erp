import type { WashAction, WashQcMode, WashStatus } from '@erp/validation';

/** What the caller may do at the order's branch. */
export interface WashActor {
  userId: string;
  manage: boolean;
  work: boolean;
  qc: boolean;
  setup: boolean;
}

export interface WashState {
  status: WashStatus;
  paused: boolean;
  qcMode: WashQcMode;
  staffIds: readonly string[];
  /** Who last finished the washing; with a second-person check they cannot approve it. */
  finishedBy: string | null;
  /** Paid in full, or free by an allowed discount. */
  cleared: boolean;
}

export const OPEN_WASH_STATUSES: readonly WashStatus[] = [
  'waiting',
  'assigned',
  'washing',
  'quality_check',
  'ready',
];
/** Statuses in which the car occupies its station. */
export const ON_STATION: readonly WashStatus[] = ['assigned', 'washing', 'quality_check'];

/**
 * The wash order lifecycle (docs/CAR_WASH.md): which actions this person can take now. Pure rules;
 * WashOrderService enforces them and the database guards the status changes.
 */
export function washActions(o: WashState, a: WashActor): WashAction[] {
  const washer = a.manage || (a.work && o.staffIds.includes(a.userId));
  const out: WashAction[] = [];
  switch (o.status) {
    case 'waiting':
      if (a.manage) out.push('assign', 'cancel');
      break;
    case 'assigned':
      if (washer) out.push('start');
      if (a.manage) out.push('assign', 'unassign', 'cancel');
      break;
    case 'washing':
      if (washer) out.push(...(o.paused ? (['resume'] as const) : (['finish', 'pause'] as const)));
      if (a.manage) out.push('assign', 'cancel');
      break;
    case 'quality_check': {
      const may =
        o.qcMode === 'second_person'
          ? a.qc && !o.staffIds.includes(a.userId) && o.finishedBy !== a.userId
          : a.qc || washer;
      if (may) out.push('pass', 'fail');
      break;
    }
    case 'ready':
      // The car leaves when paid; unpaid only when whoever sets the wash up releases it.
      if (o.cleared) {
        if (a.manage) out.push('collect');
      } else if (a.setup) out.push('release');
      break;
  }
  return out;
}

/** The statuses in which an action exists at all, whoever asks. */
export const ACTION_STATUSES: Record<WashAction, readonly WashStatus[]> = {
  assign: ['waiting', 'assigned', 'washing'],
  unassign: ['assigned'],
  start: ['assigned'],
  pause: ['washing'],
  resume: ['washing'],
  finish: ['washing'],
  pass: ['quality_check'],
  fail: ['quality_check'],
  collect: ['ready'],
  release: ['ready'],
  cancel: ['waiting', 'assigned', 'washing'],
};
