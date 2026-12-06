'use server';

import { unwrap } from '@erp/api-client';
import { resolveLocale } from '@erp/localization';
import {
  createWashBookingSchema,
  createWashCommissionRuleSchema,
  applyWashOfferSchema,
  createWashOfferSchema,
  washLoyaltyAdjustSchema,
  washOfferActionSchema,
  createWashOrderSchema,
  washBookingActionSchema,
  washHoursSchema,
  createWashServiceSchema,
  createWashStationSchema,
  creditNoteSchema,
  recordPaymentSchema,
  updateWashServiceSchema,
  updateWashStationSchema,
  WASH_VEHICLE_CLASSES,
  washActionSchema,
  washDiscountApprovalSchema,
  washDiscountSchema,
  washInvoiceSchema,
  washMaterialsSchema,
  washSettingSchema,
} from '@erp/validation';
import { redirect } from 'next/navigation';
import { formValues, mutate, validate } from '@/lib/actions';
import type { FormState } from '@/lib/form-state';

// Car wash (docs/CAR_WASH.md). The API decides who may do what and computes every price.

/** Ticked boxes are named "<prefix>:<id>"; each is its own field, so none is lost. */
const ticked = (values: Record<string, string>, prefix: string) =>
  Object.keys(values)
    .filter((k) => k.startsWith(`${prefix}:`))
    .map((k) => k.slice(prefix.length + 1));

export async function createWashOrderAction(
  localeRaw: string,
  companyId: string,
  branchId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const station = values.stationId ?? '';
  const v = validate(createWashOrderSchema, {
    idempotencyKey: values.idempotencyKey,
    vehicleId: values.vehicleId,
    vehicleClass: values.vehicleClass,
    serviceIds: ticked(values, 'service'),
    staffIds: ticked(values, 'staff'),
    stationId: station || null,
    notes: values.notes,
  });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  let orderId = '';
  const failed = await mutate(locale, values, async (api) => {
    orderId = unwrap(
      await api.POST('/api/v1/companies/{companyId}/branches/{branchId}/wash-orders', {
        params: { path: { companyId, branchId } },
        body: v.data,
      }),
    ).id;
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/orders/${orderId}`);
}

/** One step in an order's life; `back` is the page to return to (the board or the order). */
export async function washActAction(
  localeRaw: string,
  companyId: string,
  orderId: string,
  back: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(washActionSchema, {
    action: values.action,
    version: Number(values.version),
    reason: values.reason,
    stationId: values.stationId,
    staffIds: ticked(values, 'staff'),
  });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/wash-orders/{orderId}/actions', {
        params: { path: { companyId, orderId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(
    back.startsWith(`/${locale}/c/${companyId}/car-wash`) ? back : `/${locale}/c/${companyId}/car-wash`,
  );
}

/** Adds a service (serviceId empty) or changes one. An empty price means "not offered". */
export async function saveWashServiceAction(
  localeRaw: string,
  companyId: string,
  serviceId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const common = {
    name: values.name,
    nameAr: values.nameAr,
    durationMinutes: Number(values.durationMinutes),
    sheetRow: values.sheetRow || null,
    prices: WASH_VEHICLE_CLASSES.flatMap((c) => {
      const price = (values[`price_${c}`] ?? '').trim();
      return price ? [{ vehicleClass: c, price }] : [];
    }),
    includes: ticked(values, 'include'),
  };
  const created = serviceId
    ? null
    : validate(createWashServiceSchema, { ...common, code: values.code ?? '', kind: values.kind });
  const changed = serviceId
    ? validate(updateWashServiceSchema, {
        ...common,
        version: Number(values.version),
        active: values.active === 'true',
      })
    : null;
  if (created && !created.ok) return { fieldErrors: created.fieldErrors, values };
  if (changed && !changed.ok) return { fieldErrors: changed.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    if (changed?.ok)
      unwrap(
        await api.PATCH('/api/v1/companies/{companyId}/wash-services/{serviceId}', {
          params: { path: { companyId, serviceId } },
          body: changed.data,
        }),
      );
    else if (created?.ok)
      unwrap(
        await api.POST('/api/v1/companies/{companyId}/wash-services', {
          params: { path: { companyId } },
          body: created.data,
        }),
      );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/services`);
}

/** The consumables of one service. A part left with an empty quantity is taken off the list. */
export async function saveWashRulesAction(
  localeRaw: string,
  companyId: string,
  serviceId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const materials = Object.keys(values)
    .filter((k) => k.startsWith('qty:'))
    .map((k) => ({ sku: k.slice(4), quantity: (values[k] ?? '').trim() }))
    .filter((m) => m.quantity);
  const sku = values.newSku ?? '';
  const quantity = (values.newQty ?? '').trim();
  if (sku || quantity) materials.push({ sku, quantity });
  const v = validate(washMaterialsSchema, { version: Number(values.version), materials });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.PUT('/api/v1/companies/{companyId}/wash-services/{serviceId}/materials', {
        params: { path: { companyId, serviceId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/services`);
}

/** Records the consumables that could not leave stock when the washing was finished. */
export async function issueWashMaterialsAction(
  localeRaw: string,
  companyId: string,
  orderId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const failed = await mutate(locale, formValues(form), async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/wash-orders/{orderId}/materials/issue', {
        params: { path: { companyId, orderId } },
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/orders/${orderId}`);
}

export async function saveWashHoursAction(
  localeRaw: string,
  companyId: string,
  branchId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(washHoursSchema, {
    version: Number(values.version),
    opens: values.opens,
    closes: values.closes,
    closedDays: ticked(values, 'closed').map(Number),
  });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.PUT('/api/v1/companies/{companyId}/branches/{branchId}/wash-hours', {
        params: { path: { companyId, branchId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/bookings?branch=${branchId}`);
}

export async function createWashBookingAction(
  localeRaw: string,
  companyId: string,
  branchId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(createWashBookingSchema, {
    vehicleId: values.vehicleId,
    vehicleClass: values.vehicleClass,
    serviceIds: ticked(values, 'service'),
    date: values.date,
    time: values.time,
    stationId: values.stationId,
    notes: values.notes,
  });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/branches/{branchId}/wash-bookings', {
        params: { path: { companyId, branchId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/bookings?branch=${branchId}&date=${v.data.date}`);
}

/** Check in, move, cancel or mark as not shown. */
export async function washBookingAction(
  localeRaw: string,
  companyId: string,
  branchId: string,
  bookingId: string,
  date: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(washBookingActionSchema, {
    action: values.action,
    version: Number(values.version),
    date: values.date,
    time: values.time,
    stationId: values.stationId,
    reason: values.reason,
  });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  let orderId: string | null = null;
  let shown = date;
  const failed = await mutate(locale, values, async (api) => {
    const calendar = unwrap(
      await api.POST('/api/v1/companies/{companyId}/wash-bookings/{bookingId}/actions', {
        params: { path: { companyId, bookingId } },
        body: v.data,
      }),
    );
    shown = calendar.date;
    orderId = calendar.bookings.find((b) => b.id === bookingId)?.washOrderId ?? null;
  });
  if (failed) return failed;
  const base = `/${locale}/c/${companyId}/car-wash`;
  redirect(
    v.data.action === 'arrive' && orderId
      ? `${base}/orders/${orderId as string}`
      : `${base}/bookings?branch=${branchId}&date=${shown}`,
  );
}

export async function addWashCommissionRuleAction(
  localeRaw: string,
  companyId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(createWashCommissionRuleSchema, {
    serviceId: values.serviceId || null,
    kind: values.kind,
    value: values.value ?? '',
    effectiveFrom: values.effectiveFrom,
  });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/wash-commission-rules', {
        params: { path: { companyId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/commissions`);
}

export async function createWashOfferAction(
  localeRaw: string,
  companyId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(createWashOfferSchema, {
    kind: values.kind,
    name: values.name,
    nameAr: values.nameAr || undefined,
    percent: values.percent ?? '',
    serviceId: values.serviceId || null,
    earnServiceId: values.earnServiceId || null,
    threshold: values.threshold || undefined,
    pointsPerUnit: values.pointsPerUnit || undefined,
    startsOn: values.startsOn,
    endsOn: values.endsOn || null,
  });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/wash-offers', {
        params: { path: { companyId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/offers`);
}

export async function washOfferAction(
  localeRaw: string,
  companyId: string,
  offerId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(washOfferActionSchema, { action: values.action });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/wash-offers/{offerId}/actions', {
        params: { path: { companyId, offerId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/offers`);
}

export async function adjustWashRewardsAction(
  localeRaw: string,
  companyId: string,
  offerId: string,
  customerId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(washLoyaltyAdjustSchema, {
    customerId,
    units: values.units,
    reason: values.reason ?? '',
    idempotencyKey: values.idempotencyKey,
  });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/wash-offers/{offerId}/adjustments', {
        params: { path: { companyId, offerId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/offers`);
}

export async function applyWashOfferAction(
  localeRaw: string,
  companyId: string,
  orderId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(applyWashOfferSchema, { version: Number(values.version), offerId: values.offerId });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/wash-orders/{orderId}/offer', {
        params: { path: { companyId, orderId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/orders/${orderId}`);
}

export async function createWashStationAction(
  localeRaw: string,
  companyId: string,
  branchId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(createWashStationSchema, { code: values.code ?? '', name: values.name });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/branches/{branchId}/wash-stations', {
        params: { path: { companyId, branchId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/setup?branch=${branchId}`);
}

export async function updateWashStationAction(
  localeRaw: string,
  companyId: string,
  branchId: string,
  stationId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(updateWashStationSchema, {
    version: Number(values.version),
    name: values.name,
    active: values.active === 'true',
  });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.PATCH('/api/v1/companies/{companyId}/wash-stations/{stationId}', {
        params: { path: { companyId, stationId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/setup?branch=${branchId}`);
}

export async function saveWashSettingAction(
  localeRaw: string,
  companyId: string,
  branchId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(washSettingSchema, { version: Number(values.version), qcMode: values.qcMode });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  const failed = await mutate(locale, values, async (api) => {
    unwrap(
      await api.PUT('/api/v1/companies/{companyId}/branches/{branchId}/wash-setting', {
        params: { path: { companyId, branchId } },
        body: v.data,
      }),
    );
  });
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/setup?branch=${branchId}`);
}

export type WashMoneyOp =
  | { kind: 'discount' }
  | { kind: 'approve' }
  | { kind: 'invoice' }
  | { kind: 'pay'; invoiceId: string }
  | { kind: 'credit'; invoiceId: string };

/** Discount, invoice, payment and credit note of a wash order. */
export async function washMoneyAction(
  localeRaw: string,
  companyId: string,
  orderId: string,
  op: WashMoneyOp,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const path = { companyId, orderId };
  const refused = (v: { fieldErrors: FormState['fieldErrors'] }) => ({ fieldErrors: v.fieldErrors, values });
  let failed: FormState | null;
  if (op.kind === 'discount') {
    const v = validate(washDiscountSchema, {
      version: Number(values.version),
      discountPct: (values.discountPct ?? '').trim() || '0',
      reason: values.reason,
    });
    if (!v.ok) return refused(v);
    failed = await mutate(locale, values, async (api) => {
      unwrap(
        await api.PUT('/api/v1/companies/{companyId}/wash-orders/{orderId}/discount', {
          params: { path },
          body: v.data,
        }),
      );
    });
  } else if (op.kind === 'approve') {
    const v = validate(washDiscountApprovalSchema, { version: Number(values.version) });
    if (!v.ok) return refused(v);
    failed = await mutate(locale, values, async (api) => {
      unwrap(
        await api.POST('/api/v1/companies/{companyId}/wash-orders/{orderId}/discount/approval', {
          params: { path },
          body: v.data,
        }),
      );
    });
  } else if (op.kind === 'invoice') {
    const v = validate(washInvoiceSchema, { total: values.total });
    if (!v.ok) return refused(v);
    failed = await mutate(locale, values, async (api) => {
      unwrap(
        await api.POST('/api/v1/companies/{companyId}/wash-orders/{orderId}/invoices', {
          params: { path },
          body: v.data,
        }),
      );
    });
  } else if (op.kind === 'pay') {
    const v = validate(recordPaymentSchema, {
      method: values.method,
      amount: values.amount ?? '',
      reference: values.reference,
      idempotencyKey: values.idempotencyKey,
    });
    if (!v.ok) return refused(v);
    failed = await mutate(locale, values, async (api) => {
      unwrap(
        await api.POST('/api/v1/companies/{companyId}/wash-invoices/{invoiceId}/payments', {
          params: { path: { companyId, invoiceId: op.invoiceId } },
          body: v.data,
        }),
      );
    });
  } else {
    const v = validate(creditNoteSchema, { reason: values.reason ?? '' });
    if (!v.ok) return refused(v);
    failed = await mutate(locale, values, async (api) => {
      unwrap(
        await api.POST('/api/v1/companies/{companyId}/wash-invoices/{invoiceId}/credit-note', {
          params: { path: { companyId, invoiceId: op.invoiceId } },
          body: v.data,
        }),
      );
    });
  }
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/car-wash/orders/${orderId}`);
}
