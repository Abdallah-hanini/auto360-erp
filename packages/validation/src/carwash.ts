import { z } from 'zod';

// Car wash (docs/CAR_WASH.md): services and prices by vehicle class, stations and wash orders.

const uuid = z.guid();
const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
const version = z.number().int().min(1);
const reason = z.string().trim().min(3).max(500);

/** Price classes, as on the printed wash sheet. */
export const WASH_VEHICLE_CLASSES = ['saloon', 'suv_small', 'suv_big', 'truck'] as const;
export type WashVehicleClass = (typeof WASH_VEHICLE_CLASSES)[number];
export const WASH_SERVICE_KINDS = ['wash', 'addon', 'package'] as const;
export type WashServiceKind = (typeof WASH_SERVICE_KINDS)[number];
export const WASH_QC_MODES = ['none', 'anyone', 'second_person'] as const;
export type WashQcMode = (typeof WASH_QC_MODES)[number];
export const WASH_STATUSES = [
  'waiting',
  'assigned',
  'washing',
  'quality_check',
  'ready',
  'completed',
  'cancelled',
] as const;
export type WashStatus = (typeof WASH_STATUSES)[number];
/** The line of the paper wash invoice a service is written on. */
export const WASH_SHEET_ROWS = ['auto', 'body', 'jack', 'grease', 'no_grease'] as const;
export type WashSheetRow = (typeof WASH_SHEET_ROWS)[number];

export const WASH_ACTIONS = [
  'assign',
  'unassign',
  'start',
  'pause',
  'resume',
  'finish',
  'pass',
  'fail',
  'collect',
  'release',
  'cancel',
] as const;
export type WashAction = (typeof WASH_ACTIONS)[number];

/** An exact price with at most two decimals, kept as text from end to end. */
const price = z
  .string()
  .trim()
  .regex(/^(0|[1-9]\d{0,8})(\.\d{1,2})?$/, 'a price such as 30 or 30.50');

const serviceFields = {
  name: text(100),
  nameAr: optionalText(100),
  durationMinutes: z.number().int().min(1).max(1440),
  sheetRow: z.enum(WASH_SHEET_ROWS).nullable().default(null),
  prices: z
    .array(z.object({ vehicleClass: z.enum(WASH_VEHICLE_CLASSES), price }))
    .max(WASH_VEHICLE_CLASSES.length)
    .refine((p) => new Set(p.map((x) => x.vehicleClass)).size === p.length, 'one price per vehicle class'),
  /** Packages only: the washes and add-ons it holds. */
  includes: z
    .array(uuid)
    .max(30)
    .default([])
    .refine((ids) => new Set(ids).size === ids.length, 'each service once'),
};
export const createWashServiceSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,19}$/, '1–20 letters, digits or "-"')),
  kind: z.enum(WASH_SERVICE_KINDS),
  ...serviceFields,
});
export type CreateWashServiceInput = z.infer<typeof createWashServiceSchema>;
export const updateWashServiceSchema = z.object({ version, active: z.boolean(), ...serviceFields });
export type UpdateWashServiceInput = z.infer<typeof updateWashServiceSchema>;

/** What one sale of a service uses; saving replaces the service's whole list. */
export const washMaterialsSchema = z.object({
  version,
  materials: z
    .array(
      z.object({
        sku: z.string().trim().toUpperCase().min(1).max(40),
        quantity: z
          .string()
          .trim()
          .regex(/^\d{1,8}(\.\d{1,3})?$/, 'quantity must be a number with at most 3 decimals')
          .refine((v) => Number(v) > 0, 'quantity must be above zero'),
      }),
    )
    .max(30)
    .refine((m) => new Set(m.map((x) => x.sku)).size === m.length, 'each part once'),
});
export type WashMaterialsInput = z.infer<typeof washMaterialsSchema>;

export const createWashStationSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,9}$/, '1–10 letters, digits or "-"')),
  name: text(60),
});
export type CreateWashStationInput = z.infer<typeof createWashStationSchema>;
export const updateWashStationSchema = z.object({ version, name: text(60), active: z.boolean() });
export type UpdateWashStationInput = z.infer<typeof updateWashStationSchema>;

/** version 0: the branch has no saved setting yet. */
export const washSettingSchema = z.object({
  version: z.number().int().min(0),
  qcMode: z.enum(WASH_QC_MODES),
});
export type WashSettingInput = z.infer<typeof washSettingSchema>;

const staffIds = z
  .array(uuid)
  .max(10)
  .refine((ids) => new Set(ids).size === ids.length, 'each person once');
/** A station id, "auto" for the first free one, or null to leave the car waiting. */
const station = z.union([uuid, z.literal('auto')]).nullable();

export const createWashOrderSchema = z
  .object({
    idempotencyKey: uuid,
    vehicleId: uuid,
    vehicleClass: z.enum(WASH_VEHICLE_CLASSES),
    serviceIds: z
      .array(uuid)
      .min(1, 'Choose at least one service')
      .max(20)
      .refine((ids) => new Set(ids).size === ids.length, 'each service once'),
    staffIds: staffIds.default([]),
    stationId: station.default(null),
    notes: optionalText(500),
  })
  .refine((o) => o.stationId === null || o.staffIds.length > 0, {
    path: ['staffIds'],
    message: 'choose who washes the car before giving it a station',
  });
export type CreateWashOrderInput = z.infer<typeof createWashOrderSchema>;

export const washActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('assign'),
    version,
    staffIds: staffIds.refine((i) => i.length > 0, 'choose who washes the car'),
    stationId: z.union([uuid, z.literal('auto')]),
  }),
  z.object({
    action: z.enum(['unassign', 'start', 'pause', 'resume', 'finish', 'pass', 'collect']),
    version,
  }),
  z.object({ action: z.enum(['fail', 'release', 'cancel']), version, reason }),
]);
export type WashActionInput = z.infer<typeof washActionSchema>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time as HH:MM');

/** When the branch's car wash takes bookings. version 0: the branch has no saved setting yet. */
export const washHoursSchema = z
  .object({
    version: z.number().int().min(0),
    opens: hhmm,
    closes: hhmm,
    closedDays: z
      .array(z.number().int().min(0).max(6))
      .max(6, 'leave at least one day open')
      .refine((d) => new Set(d).size === d.length, 'each day once'),
  })
  .refine((h) => h.opens < h.closes, { path: ['closes'], message: 'closing is after opening' });
export type WashHoursInput = z.infer<typeof washHoursSchema>;

/** Date and time are on the company's clock. */
export const createWashBookingSchema = z.object({
  vehicleId: uuid,
  vehicleClass: z.enum(WASH_VEHICLE_CLASSES),
  serviceIds: z
    .array(uuid)
    .min(1, 'choose at least one service')
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, 'each service once'),
  date: day,
  time: hhmm,
  stationId: z.union([uuid, z.literal('auto')]).default('auto'),
  notes: optionalText(500),
});
export type CreateWashBookingInput = z.infer<typeof createWashBookingSchema>;

export const washBookingActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('reschedule'),
    version,
    date: day,
    time: hhmm,
    stationId: z.union([uuid, z.literal('auto')]).default('auto'),
  }),
  z.object({ action: z.enum(['arrive', 'no_show']), version }),
  z.object({ action: z.literal('cancel'), version, reason }),
]);
export type WashBookingActionInput = z.infer<typeof washBookingActionSchema>;
export const washCalendarQuerySchema = z.object({ date: day.optional() });
export type WashCalendarQuery = z.infer<typeof washCalendarQuerySchema>;

/** A commission rule; value is an amount ("fixed") or a percentage ("percent"). 0 ends a rule. */
export const createWashCommissionRuleSchema = z
  .object({
    serviceId: uuid.nullable().default(null),
    kind: z.enum(['fixed', 'percent']),
    value: z
      .string()
      .trim()
      .regex(/^\d{1,7}(\.\d{1,4})?$/, 'Enter a number with at most 4 decimals'),
    effectiveFrom: day,
  })
  .refine((r) => r.kind !== 'percent' || Number(r.value) <= 100, {
    path: ['value'],
    message: 'At most 100 %',
  });
export type CreateWashCommissionRuleInput = z.infer<typeof createWashCommissionRuleSchema>;
export const washCommissionQuerySchema = z.object({
  from: day.optional(),
  to: day.optional(),
  branchId: uuid.optional(),
});
export type WashCommissionQuery = z.infer<typeof washCommissionQuerySchema>;

/** A promotion, or a reward bought with visits or points. */
export const createWashOfferSchema = z
  .object({
    kind: z.enum(['promotion', 'visits', 'points']),
    name: z.string().trim().min(1).max(80),
    nameAr: z.string().trim().max(80).optional(),
    percent: z
      .string()
      .trim()
      .regex(/^\d{1,3}(\.\d{1,2})?$/, 'Enter a percentage')
      .refine((v) => Number(v) > 0 && Number(v) <= 100, 'Above 0 and at most 100'),
    serviceId: uuid.nullable().default(null),
    earnServiceId: uuid.nullable().default(null),
    threshold: z.coerce.number().int().min(1).max(100_000).optional(),
    pointsPerUnit: z
      .string()
      .trim()
      .regex(/^\d{1,5}(\.\d{1,4})?$/, 'Enter a number')
      .refine((v) => Number(v) > 0, 'Above 0')
      .optional(),
    startsOn: day,
    endsOn: day.nullable().default(null),
  })
  .superRefine((o, ctx) => {
    const need = (path: string) => ctx.addIssue({ code: 'custom', path: [path], message: 'Required' });
    if (o.kind !== 'promotion' && o.threshold === undefined) need('threshold');
    if (o.kind === 'points' && o.pointsPerUnit === undefined) need('pointsPerUnit');
    if (o.endsOn && o.endsOn < o.startsOn)
      ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'Ends before it starts' });
  });
export type CreateWashOfferInput = z.infer<typeof createWashOfferSchema>;
export const washOfferActionSchema = z.object({ action: z.enum(['approve', 'end']) });
export type WashOfferActionInput = z.infer<typeof washOfferActionSchema>;
export const applyWashOfferSchema = z.object({ version: z.number().int().min(0), offerId: uuid });
export type ApplyWashOfferInput = z.infer<typeof applyWashOfferSchema>;
export const washLoyaltyAdjustSchema = z.object({
  customerId: uuid,
  units: z.coerce
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((v) => v !== 0, 'Not zero'),
  reason: z.string().trim().min(3).max(300),
  idempotencyKey: uuid,
});
export type WashLoyaltyAdjustInput = z.infer<typeof washLoyaltyAdjustSchema>;

export const washReportQuerySchema = z.object({
  from: day.optional(),
  to: day.optional(),
  branchId: uuid.optional(),
  serviceId: uuid.optional(),
  staffId: uuid.optional(),
});
export type WashReportQuery = z.infer<typeof washReportQuerySchema>;

export const washHistoryQuerySchema = z.object({
  status: z.enum(WASH_STATUSES).optional(),
  q: z.string().trim().max(50).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type WashHistoryQuery = z.infer<typeof washHistoryQuerySchema>;

/** A discount on a wash order; above the company's limit someone else must approve it. */
export const washDiscountSchema = z
  .object({
    /** 0 when no discount has been entered yet. */
    version: z.number().int().min(0),
    discountPct: z
      .string()
      .regex(/^\d{1,3}(\.\d{1,4})?$/, 'Enter a percentage')
      .refine((x) => Number(x) <= 100, 'At most 100'),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((x) => Number(x.discountPct) === 0 || (x.reason?.length ?? 0) >= 3, {
    path: ['reason'],
    message: 'Give the reason for the discount',
  });
export type WashDiscountInput = z.infer<typeof washDiscountSchema>;
export const washDiscountApprovalSchema = z.object({ version: z.number().int().positive() });
export type WashDiscountApprovalInput = z.infer<typeof washDiscountApprovalSchema>;
/** The total shown on the screen: compared with the server's, never used. */
export const washInvoiceSchema = z.object({
  total: z.string().regex(/^\d{1,12}\.\d{2}$/, 'total must have two decimals'),
});
export type WashInvoiceInput = z.infer<typeof washInvoiceSchema>;
