import { z } from 'zod';
import { moneySchema } from './settings';

/**
 * R3a: reorder points, sales targets and alerts (docs/REPORTING_PLAN.md, docs/KPI_DICTIONARY.md).
 */

/** A quantity of 0 or more with up to 3 decimals. */
const minQuantity = z
  .string()
  .trim()
  .regex(/^\d{1,9}(\.\d{1,3})?$/, 'a quantity, e.g. 0, 4 or 4.5');

/**
 * Reorder point of a part at a branch. Low when available (on hand − reserved) is at or below
 * `minQuantity`. `version` is required to change an existing level (omit it to create one).
 */
export const reorderLevelSchema = z.object({
  minQuantity,
  reorderQuantity: z
    .string()
    .trim()
    .regex(/^\d{1,9}(\.\d{1,3})?$/, 'a quantity, e.g. 4 or 4.5')
    .refine((v) => Number(v) > 0, 'must be more than 0'),
  version: z.number().int().min(1).optional(),
});
export type ReorderLevelInput = z.infer<typeof reorderLevelSchema>;

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'a month, e.g. 2026-11');

/** Monthly sales target (sales excluding tax), for a branch or (no branch) the whole company. */
export const salesTargetSchema = z.object({
  month,
  branchId: z.string().uuid().nullable().default(null),
  amount: moneySchema,
  version: z.number().int().min(1).optional(),
});
export type SalesTargetInput = z.infer<typeof salesTargetSchema>;

export const targetsQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  branchId: z.string().uuid().optional(),
});
export type TargetsQuery = z.infer<typeof targetsQuerySchema>;

export const lowStockQuerySchema = z.object({ branchId: z.string().uuid().optional() });
export type LowStockQuery = z.infer<typeof lowStockQuerySchema>;

/** Default: receivables older than this many days past the invoice date raise an alert. */
export const OVERDUE_ALERT_DAYS = 60;

/** Alert keys and the permission of the report that explains each (R3a/R3b1). */
export const ALERT_KEYS = [
  'stock_out',
  'stock_low',
  'receivables_overdue',
  'payables_overdue',
  'receivables_unreconciled',
  'payables_unreconciled',
  'sales_behind_target',
  'negative_gross_margin',
] as const;
export type AlertKey = (typeof ALERT_KEYS)[number];
export const ALERT_PERMISSION: Record<AlertKey, 'inventory.read' | 'reports.financial.read'> = {
  stock_out: 'inventory.read',
  stock_low: 'inventory.read',
  receivables_overdue: 'reports.financial.read',
  payables_overdue: 'reports.financial.read',
  receivables_unreconciled: 'reports.financial.read',
  payables_unreconciled: 'reports.financial.read',
  sales_behind_target: 'reports.financial.read',
  negative_gross_margin: 'reports.financial.read',
};

/** Owner's alert settings: threshold and a switch per group. `version` 0 = first save. */
export const alertSettingsSchema = z.object({
  version: z.number().int().min(0),
  overdueDays: z.coerce.number().int().min(1, 'at least 1 day').max(365, 'at most 365 days'),
  stockEnabled: z.boolean(),
  receivablesEnabled: z.boolean(),
  payablesEnabled: z.boolean(),
  reconciliationEnabled: z.boolean(),
  marginEnabled: z.boolean(),
  targetEnabled: z.boolean(),
});
export type AlertSettingsInput = z.infer<typeof alertSettingsSchema>;

export const alertHistoryQuerySchema = z.object({ status: z.enum(['open', 'all']).default('all') });
export type AlertHistoryQuery = z.infer<typeof alertHistoryQuerySchema>;
