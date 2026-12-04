import { OPEN_JOB_STATUSES } from '@erp/validation';
import { JOB_STAGES, jobsHref, jobsQuery, parseJobFilters } from './job-filters';

const id = '1c03f41d-2e07-4ef6-b152-557772ff58ba';

describe('job cards filters', () => {
  it('ignore anything unexpected in the URL', () => {
    const sp = { view: 'grid', show: 'x', status: 'done', flag: 'late', category: '1', technician: ['me'] };
    expect(parseJobFilters(sp)).toEqual({
      layout: 'board',
      show: 'open',
      status: '',
      flag: '',
      category: '',
      technician: '',
      branch: '',
      q: '',
    });
  });

  it('show open work on the board and anything else in the list', () => {
    expect(parseJobFilters({ view: 'list' })).toMatchObject({ layout: 'list', show: 'all' });
    expect(parseJobFilters({ show: 'delivered' })).toMatchObject({ layout: 'list', show: 'delivered' });
    const board = parseJobFilters({ technician: 'me', category: id });
    expect(jobsHref('/j', board)).toBe(`/j?category=${id}&technician=me`);
    expect(jobsHref('/j', board, { show: 'cancelled' })).toBe(
      `/j?view=list&show=cancelled&category=${id}&technician=me`,
    );
    expect(jobsHref('/j', board, { layout: 'list', category: '', technician: '' })).toBe(
      '/j?view=list&show=open',
    );
  });

  it('ask the API only for what is filtered', () => {
    expect(jobsQuery(parseJobFilters({}))).toEqual({ show: 'open' });
    expect(jobsQuery(parseJobFilters({ flag: 'overdue', q: ' abc ' }))).toEqual({
      show: 'open',
      flag: 'overdue',
      q: 'abc',
    });
  });

  it('put every open status in exactly one stage of the board', () => {
    expect(JOB_STAGES.flatMap((s) => [...s.statuses]).sort()).toEqual([...OPEN_JOB_STATUSES].sort());
  });
});
