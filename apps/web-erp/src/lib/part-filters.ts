/** The filters of the parts list, as they appear in its URL (no server-only imports). */
export const STOCK_FILTERS = ['in', 'reorder', 'none'] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];

export interface PartFilters {
  q: string;
  /** A category id, "none" for parts without one, or empty for all. */
  category: string;
  brand: string;
  stock: StockFilter | '';
  branch: string;
  inactive: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (v: unknown) => (typeof v === 'string' ? v : '');

/** Reads the URL; anything unexpected counts as "not filtered". The API validates again. */
export function parsePartFilters(sp: Record<string, string | string[] | undefined>): PartFilters {
  const category = one(sp.category);
  const branch = one(sp.branch);
  return {
    q: one(sp.q).trim().slice(0, 80),
    category: category === 'none' || UUID.test(category) ? category : '',
    brand: one(sp.brand).trim().slice(0, 80),
    stock: STOCK_FILTERS.find((s) => s === sp.stock) ?? '',
    branch: UUID.test(branch) ? branch : '',
    inactive: sp.inactive === '1',
  };
}

/** The list's address with these filters, some of them changed. */
export function partsHref(base: string, filters: PartFilters, change: Partial<PartFilters> = {}): string {
  const f = { ...filters, ...change };
  const q = new URLSearchParams();
  for (const key of ['q', 'category', 'brand', 'stock', 'branch'] as const) if (f[key]) q.set(key, f[key]);
  if (f.inactive) q.set('inactive', '1');
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** What the API is asked for. */
export function partsQuery(f: PartFilters) {
  return {
    ...(f.q ? { q: f.q } : {}),
    ...(f.category ? { categoryId: f.category } : {}),
    ...(f.brand ? { brand: f.brand } : {}),
    ...(f.stock ? { stock: f.stock } : {}),
    ...(f.branch ? { branchId: f.branch } : {}),
    ...(f.inactive ? { includeInactive: 'true' as const } : {}),
  };
}
