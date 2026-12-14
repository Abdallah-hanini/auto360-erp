import { unwrap } from '@erp/api-client';
import { createTranslator, formatDateTime, isLocale, type Locale } from '@erp/localization';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton } from '@/components/access/ActionButton';
import { ProblemNotice } from '@/components/ProblemNotice';
import {
  Badge,
  buttonGhost,
  buttonPrimary,
  buttonSecondary,
  buttonSm,
  Card,
  fieldLabel,
  inputClass,
  Ltr,
  Notice,
  PageHeader,
} from '@/components/ui';
import { InlineForm } from '@/components/workshop/InlineForm';
import { BodyMapLive } from '@/components/workshop/inspection/BodyMapLive';
import { RecordForm } from '@/components/workshop/inspection/RecordForm';
import { pick, ReportView } from '@/components/workshop/inspection/ReportView';
import { ShareLinkForm } from '@/components/workshop/inspection/ShareLinkForm';
import { attempt } from '@/lib/api';
import { loadCompany } from '@/lib/context';
import {
  createShareLinkAction,
  removeInspectionPhotoAction,
  revokeShareLinkAction,
  saveInspectionAction,
  startInspectionAction,
  uploadInspectionPhotosAction,
} from '../../../inspection-actions';

const UUID = /^[0-9a-f-]{36}$/i;
const FORM_ID = 'vir-form';

/** WMS-030 full inspection report of a job: record it (draft), then read, print and share it. */
export default async function InspectionReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; companyId: string; jobId: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { locale, companyId, jobId } = await params;
  if (!isLocale(locale) || !UUID.test(jobId)) notFound();
  const saved = (await searchParams).saved === '1';
  const t = createTranslator(locale);
  const ctx = await loadCompany(companyId);
  if (!ctx.ok) return null;
  const { api, company } = ctx.data;
  const path = { params: { path: { companyId, jobId } } };
  const jobHref = `/${locale}/c/${companyId}/jobs/${jobId}`;
  const res = await attempt(async () =>
    unwrap(await api.GET('/api/v1/companies/{companyId}/jobs/{jobId}/full-inspection', path)),
  );
  const back = (
    <Link href={jobHref} className={`${buttonGhost} ${buttonSm}`}>
      {t('vir.back')}
    </Link>
  );

  if (!res.ok) {
    if (res.status !== 404) return <ProblemNotice result={res} locale={locale} />;
    // No report yet: offer to start one where the caller could record it.
    const job = await attempt(async () =>
      unwrap(await api.GET('/api/v1/companies/{companyId}/jobs/{jobId}', path)),
    );
    if (!job.ok) {
      if (job.status === 404) notFound();
      return <ProblemNotice result={job} locale={locale} />;
    }
    return (
      <>
        <PageHeader title={t('vir.title')} actions={back}>
          <Ltr>{job.data.number}</Ltr>
        </PageHeader>
        <Card>
          <p className="mb-4 text-sm text-[var(--color-text-muted)]">{t('vir.cardHelp')}</p>
          {job.data.actions.includes('addPhoto') ? (
            <ActionButton
              locale={locale}
              label={t('vir.start')}
              className={buttonPrimary}
              action={startInspectionAction.bind(null, locale, companyId, jobId)}
            />
          ) : (
            <p className="text-sm">{t('vir.none')}</p>
          )}
        </Card>
      </>
    );
  }

  const r = res.data;
  const photoHref = (id: string, thumb: boolean) =>
    `/${locale}/c/${companyId}/jobs/${jobId}/inspection/photos/${id}${thumb ? '?size=thumb' : ''}`;
  const rated = r.sections.reduce((n, s) => n + s.points.filter((p) => p.rating).length, 0);
  const total = r.sections.reduce((n, s) => n + s.points.length, 0);

  if (r.canEdit) {
    const panels = Object.fromEntries(
      r.sections
        .flatMap((s) => s.points)
        .filter((p) => p.kind === 'panel')
        .map((p) => [p.key, { rating: p.rating ?? null, reading: p.reading ?? null }]),
    );
    const photos = r.sections.flatMap((s) => s.points.flatMap((p) => p.photos.map((ph) => ({ ph, p }))));
    return (
      <>
        <PageHeader title={t('vir.title')} actions={back}>
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone="info">{t('vir.status.draft')}</Badge>
            <Ltr>{r.jobNumber}</Ltr>
            <span>
              {r.vehicle.make} {r.vehicle.model} · <Ltr>{r.vehicle.plate}</Ltr>
            </span>
            <span className="text-[var(--color-text-muted)]">
              {t('vir.progress')} <Ltr>{rated}</Ltr> {t('vir.of')} <Ltr>{total}</Ltr>
            </span>
          </span>
        </PageHeader>
        {saved ? <Notice tone="success">{t('toast.saved')}</Notice> : null}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <RecordForm
            report={r}
            locale={locale}
            formId={FORM_ID}
            action={saveInspectionAction.bind(null, locale, companyId, jobId)}
          />
          <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
            <Card title={t('vir.bodyMap')} description={t('vir.bodyMapHelp')}>
              <BodyMapLive locale={locale} formId={FORM_ID} initial={panels} />
            </Card>
            <Card title={`${t('vir.photos')} (${photos.length})`} id="photos">
              <InlineForm
                action={uploadInspectionPhotosAction.bind(null, locale, companyId, jobId)}
                locale={locale}
                submitLabel={t('vir.addPhotos')}
                className="flex flex-col gap-3"
                ariaLabel={t('vir.addPhotos')}
              >
                <label className={fieldLabel}>
                  {t('vir.photoPoint')}
                  <select name="pointKey" className={inputClass} defaultValue="hood">
                    {r.sections.map((s) => (
                      <optgroup key={s.key} label={pick(locale, s)}>
                        {s.points.map((p) => (
                          <option key={p.key} value={p.key}>
                            {pick(locale, p)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className={fieldLabel}>
                  {t('photo.files')}
                  <input
                    name="files"
                    type="file"
                    multiple
                    required
                    accept="image/jpeg,image/png,image/webp"
                    className="text-sm"
                  />
                </label>
                <label className={fieldLabel}>
                  {t('photo.caption')} ({t('common.optional')})
                  <input name="caption" maxLength={200} className={inputClass} />
                </label>
              </InlineForm>
              {photos.length ? (
                <ul className="mt-4 grid grid-cols-2 gap-2">
                  {photos.map(({ ph, p }) => (
                    <li key={ph.id} className="flex flex-col gap-1 text-xs">
                      <a href={photoHref(ph.id, false)} target="_blank" rel="noopener">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photoHref(ph.id, true)}
                          alt={`${pick(locale, p)}${ph.caption ? `: ${ph.caption}` : ''}`}
                          loading="lazy"
                          className="aspect-[4/3] w-full rounded object-cover"
                        />
                      </a>
                      <span className="font-medium">{pick(locale, p)}</span>
                      <ActionButton
                        locale={locale}
                        label={t('vir.removePhoto')}
                        className={`${buttonGhost} ${buttonSm}`}
                        confirm={{
                          title: t('confirm.removePhoto.title'),
                          body: t('confirm.removePhoto.body'),
                        }}
                        action={removeInspectionPhotoAction.bind(null, locale, companyId, jobId, ph.id)}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-[var(--color-text-muted)]">{t('vir.noPhotos')}</p>
              )}
            </Card>
          </aside>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        {back}
        <Link href={`${jobHref}/inspection/print`} className={buttonSecondary}>
          {t('vir.printLink')}
        </Link>
      </div>
      <ReportView
        report={r}
        locale={locale}
        timeZone={company.timezone}
        photoHref={photoHref}
        customerName={r.customerName}
      />
      {r.canShare ? (
        <Card
          title={t('vir.share')}
          description={t('vir.shareHelp')}
          id="share"
          className="mt-4 print:hidden"
        >
          <ShareLinkForm
            locale={locale}
            action={createShareLinkAction.bind(null, locale, companyId, jobId)}
          />
          {r.shares.length ? (
            <ShareList
              locale={locale}
              shares={r.shares}
              timeZone={company.timezone}
              companyId={companyId}
              jobId={jobId}
            />
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

function ShareList({
  locale,
  shares,
  timeZone,
  companyId,
  jobId,
}: {
  locale: Locale;
  shares: {
    id: string;
    createdAt: string;
    createdByName: string;
    expiresAt: string;
    revokedAt?: string | null;
    viewCount: number;
    active: boolean;
  }[];
  timeZone: string;
  companyId: string;
  jobId: string;
}) {
  const t = createTranslator(locale);
  return (
    <div className="mt-5">
      <h3 className="mb-2 text-sm font-semibold">{t('vir.links')}</h3>
      <ul className="divide-y divide-[var(--color-border)] text-sm">
        {shares.map((s) => (
          <li
            key={s.id}
            data-share={s.active ? 'active' : 'off'}
            className="flex flex-wrap items-center justify-between gap-3 py-2"
          >
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone={s.active ? 'success' : 'neutral'}>
                {s.active ? t('vir.linkActive') : s.revokedAt ? t('vir.linkOff') : t('vir.linkExpired')}
              </Badge>
              <span>
                {s.createdByName} · {formatDateTime(locale, s.createdAt, timeZone)}
              </span>
              <span className="text-[var(--color-text-muted)]">
                {t('vir.expires')} {formatDateTime(locale, s.expiresAt, timeZone)} · {t('vir.views')}{' '}
                <Ltr>{s.viewCount}</Ltr>
              </span>
            </span>
            {s.active ? (
              <ActionButton
                locale={locale}
                label={t('vir.revoke')}
                className={`${buttonGhost} ${buttonSm}`}
                confirm={{ title: t('vir.revokeConfirmTitle'), body: t('vir.revokeConfirmBody') }}
                action={revokeShareLinkAction.bind(null, locale, companyId, jobId, s.id)}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
