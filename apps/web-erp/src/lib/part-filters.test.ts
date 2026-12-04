import { parsePartFilters, partsHref, partsQuery } from './part-filters';

const id = '1c03f41d-2e07-4ef6-b152-557772ff58ba';

describe('parts list filters', () => {
  it('ignore anything unexpected in the URL', () => {
    const sp = { category: 'x', stock: 'many', branch: '1; drop', brand: ['a', 'b'], inactive: 'yes' };
    expect(parsePartFilters(sp)).toEqual({
      q: '',
      category: '',
      brand: '',
      stock: '',
      branch: '',
      inactive: false,
    });
  });

  it('keep the other filters when one changes', () => {
    const f = parsePartFilters({ q: ' pad ', category: id, stock: 'reorder', inactive: '1' });
    expect(partsHref('/p', f, { category: 'none' })).toBe('/p?q=pad&category=none&stock=reorder&inactive=1');
    expect(partsHref('/p', f, { q: '', category: '', stock: '', inactive: false })).toBe('/p');
  });

  it('ask the API only for what is filtered', () => {
    expect(partsQuery(parsePartFilters({}))).toEqual({});
    expect(partsQuery(parsePartFilters({ brand: 'Nordfil', branch: id, inactive: '1' }))).toEqual({
      brand: 'Nordfil',
      branchId: id,
      includeInactive: 'true',
    });
  });
});
