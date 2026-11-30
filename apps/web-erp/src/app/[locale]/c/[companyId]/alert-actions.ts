'use server';

import { unwrap } from '@erp/api-client';
import { resolveLocale } from '@erp/localization';
import { alertSettingsSchema } from '@erp/validation';
import { redirect } from 'next/navigation';
import { formValues, mutate, validate } from '@/lib/actions';
import type { FormState } from '@/lib/form-state';

/** Alert settings and "check now" (R3b1). The API checks reports.alerts.manage. */
export async function alertAction(
  localeRaw: string,
  companyId: string,
  op: 'settings' | 'check',
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const path = { params: { path: { companyId } } };
  const failed = await (async () => {
    if (op === 'check')
      return mutate(locale, values, async (api) => {
        unwrap(await api.POST('/api/v1/companies/{companyId}/alerts/check', path));
      });
    const on = (k: string) => values[k] === 'on';
    const v = validate(alertSettingsSchema, {
      version: Number(values.version),
      overdueDays: values.overdueDays,
      stockEnabled: on('stockEnabled'),
      receivablesEnabled: on('receivablesEnabled'),
      payablesEnabled: on('payablesEnabled'),
      reconciliationEnabled: on('reconciliationEnabled'),
      marginEnabled: on('marginEnabled'),
      targetEnabled: on('targetEnabled'),
    });
    if (!v.ok) return { fieldErrors: v.fieldErrors, values };
    return mutate(locale, values, async (api) => {
      unwrap(await api.PUT('/api/v1/companies/{companyId}/alerts/settings', { ...path, body: v.data }));
    });
  })();
  if (failed) return failed;
  redirect(`/${locale}/c/${companyId}/alerts`);
}
