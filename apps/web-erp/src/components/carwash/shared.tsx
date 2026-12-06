import { unwrap } from '@erp/api-client';
import { createTranslator, groupDigits, type Locale, type MessageKey } from '@erp/localization';
import 'server-only';
import { Badge, buttonPrimary, fieldLabel, filterBar, inputClass, Ltr } from '@/components/ui';
import { attempt, type Api } from '@/lib/api';
import { localName, type UserContext } from '@/lib/context';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The active branches this person works at, and the one chosen (the first when none is). */
export async function washBranches(
  api: Api,
  me: UserContext['me'],
  companyId: string,
  locale: Locale,
  requested?: string,
) {
  const res = await attempt(async () =>
    unwrap(await api.GET('/api/v1/companies/{companyId}/branches', { params: { path: { companyId } } })),
  );
  const mine = me.companies.find((c) => c.companyId === companyId)?.assignments ?? [];
  const wide = mine.some((a) => a.branchId === null);
  const list = res.ok
    ? res.data
        .filter((b) => b.status === 'active' && (wide || mine.some((a) => a.branchId === b.id)))
        .map((b) => ({ id: b.id, label: `${b.code} — ${localName(b, locale)}` }))
    : [];
  const branchId =
    requested && UUID.test(requested) && list.some((b) => b.id === requested) ? requested : list[0]?.id;
  return { list, branchId };
}

export function BranchPicker({
  branches,
  branchId,
  locale,
}: {
  branches: { id: string; label: string }[];
  branchId: string;
  locale: Locale;
}) {
  const t = createTranslator(locale);
  if (branches.length < 2) return null;
  return (
    <div className={filterBar}>
      <form method="get" className="flex flex-wrap items-end gap-3" aria-label={t('job.branch')}>
        <label className={fieldLabel}>
          {t('job.branch')}
          <select name="branch" defaultValue={branchId} className={`${inputClass} w-52`}>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonPrimary}>
          {t('ledger.apply')}
        </button>
      </form>
    </div>
  );
}

const TONE = {
  waiting: 'neutral',
  assigned: 'info',
  washing: 'info',
  quality_check: 'warning',
  ready: 'success',
  completed: 'success',
  cancelled: 'danger',
} as const;

export function WashStatusBadge({
  status,
  paused,
  locale,
}: {
  status: string;
  paused?: boolean;
  locale: Locale;
}) {
  const t = createTranslator(locale);
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={TONE[status as keyof typeof TONE] ?? 'neutral'}>
        {t(`wash.status.${status}` as MessageKey)}
      </Badge>
      {paused ? <Badge tone="warning">{t('wash.paused')}</Badge> : null}
    </span>
  );
}

export function Money({ value, currency }: { value: string; currency: string }) {
  return (
    <Ltr>
      {groupDigits(value)} {currency}
    </Ltr>
  );
}
