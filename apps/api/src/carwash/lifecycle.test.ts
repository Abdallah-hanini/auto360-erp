import { WASH_ACTIONS, WASH_STATUSES } from '@erp/validation';
import { ACTION_STATUSES, washActions, type WashActor, type WashState } from './lifecycle';

const nobody: WashActor = { userId: 'u', manage: false, work: false, qc: false, setup: false };
const order = (o: Partial<WashState>): WashState => ({
  status: 'washing',
  paused: false,
  qcMode: 'anyone',
  staffIds: ['washer'],
  finishedBy: null,
  cleared: false,
  ...o,
});
const washer = { ...nobody, userId: 'washer', work: true };

describe('wash order lifecycle', () => {
  it('gives nothing to a reader', () => {
    for (const status of WASH_STATUSES) expect(washActions(order({ status }), nobody)).toEqual([]);
  });

  it('lets a washer work only on their own order', () => {
    expect(washActions(order({ status: 'assigned' }), washer)).toEqual(['start']);
    expect(washActions(order({}), washer)).toEqual(['finish', 'pause']);
    expect(washActions(order({ paused: true }), washer)).toEqual(['resume']);
    expect(washActions(order({}), { ...washer, userId: 'other' })).toEqual([]);
  });

  it('applies the branch quality check', () => {
    const qc = { ...nobody, userId: 'checker', qc: true };
    expect(washActions(order({ status: 'quality_check' }), washer)).toEqual(['pass', 'fail']);
    const second = order({ status: 'quality_check', qcMode: 'second_person', finishedBy: 'boss' });
    expect(washActions(second, washer)).toEqual([]);
    expect(washActions(second, { ...washer, qc: true })).toEqual([]);
    expect(washActions(second, { ...qc, userId: 'boss', manage: true })).toEqual([]);
    expect(washActions(second, qc)).toEqual(['pass', 'fail']);
  });

  it('hands a ready car back when paid; unpaid only through whoever may release it', () => {
    const ready = order({ status: 'ready' });
    const paid = order({ status: 'ready', cleared: true });
    expect(washActions(ready, { ...nobody, manage: true })).toEqual([]);
    expect(washActions(ready, { ...nobody, setup: true })).toEqual(['release']);
    expect(washActions(paid, { ...nobody, manage: true })).toEqual(['collect']);
    expect(washActions(paid, { ...nobody, setup: true })).toEqual([]);
  });

  it('never offers an action outside its statuses, and nothing once closed', () => {
    const all = { userId: 'u', manage: true, work: true, qc: true, setup: true };
    for (const status of WASH_STATUSES) {
      const offered = washActions(order({ status }), all);
      for (const a of offered) expect(ACTION_STATUSES[a]).toContain(status);
      if (status === 'completed' || status === 'cancelled') expect(offered).toEqual([]);
    }
    expect(Object.keys(ACTION_STATUSES).sort()).toEqual([...WASH_ACTIONS].sort());
  });
});
