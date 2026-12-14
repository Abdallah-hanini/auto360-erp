'use server';

import { unwrap } from '@erp/api-client';
import { createTranslator, resolveLocale } from '@erp/localization';
import {
  createShareLinkSchema,
  INSPECTION_NOTE_KINDS,
  INSPECTION_SECTIONS,
  inspectionPhotoMetaSchema,
  PHOTO_LIMITS,
  saveInspectionSchema,
} from '@erp/validation';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { formValues, mutate, validate } from '@/lib/actions';
import { webConfig } from '@/lib/config';
import type { FormState } from '@/lib/form-state';
import { sessionForAction } from '@/lib/session';

const blank = (v: FormDataEntryValue | null) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const int = (v: FormDataEntryValue | null) => {
  const s = blank(v);
  if (s === null) return null;
  return /^\d+$/.test(s) ? Number(s) : Number.NaN;
};
const reportPath = (locale: string, companyId: string, jobId: string) =>
  `/${locale}/c/${companyId}/jobs/${jobId}/inspection`;

/** The address customers use: WEB_PUBLIC_URL, or the address this request came in on. */
async function publicOrigin() {
  const configured = webConfig().WEB_PUBLIC_URL;
  if (configured) return configured.replace(/\/$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export async function startInspectionAction(localeRaw: string, companyId: string, jobId: string) {
  const locale = resolveLocale(localeRaw);
  const failed = await mutate(locale, {}, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/jobs/{jobId}/full-inspection', {
        params: { path: { companyId, jobId } },
      }),
    );
  });
  if (failed) return failed;
  redirect(reportPath(locale, companyId, jobId));
}

/**
 * Saves the whole recording form (every point's rating, findings, note and reading), then, when the
 * inspector pressed "Save and complete", completes it. Field names: rating_<point>, finding_<point>
 * (one per ticked finding), note_<point>, reading_<point>, section_<section>, general_<kind>.
 */
export async function saveInspectionAction(
  localeRaw: string,
  companyId: string,
  jobId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const points = INSPECTION_SECTIONS.flatMap((s) => s.points).map((p) => ({
    key: p.key,
    rating: blank(form.get(`rating_${p.key}`)),
    findings: form.getAll(`finding_${p.key}`).filter((v): v is string => typeof v === 'string'),
    note: blank(form.get(`note_${p.key}`)),
    reading: p.kind === 'check' ? null : int(form.get(`reading_${p.key}`)),
  }));
  const input = {
    version: Number(values.version),
    odometer: int(form.get('odometer')),
    notes: Object.fromEntries(INSPECTION_NOTE_KINDS.map((k) => [k, blank(form.get(`general_${k}`))])),
    sectionNotes: INSPECTION_SECTIONS.map((s) => ({
      section: s.key,
      note: blank(form.get(`section_${s.key}`)),
    })),
    points: points.filter((p) => p.rating || p.findings.length || p.note || p.reading !== null),
  };
  const v = validate(saveInspectionSchema, input);
  if (!v.ok) {
    // "points.4.note" → that point's field, so the form marks the right input.
    const fieldErrors = Object.fromEntries(
      Object.entries(v.fieldErrors).map(([k, m]) => {
        const hit = /^points\.(\d+)\.(\w+)$/.exec(k);
        if (!hit) return [k, m];
        const key = input.points[Number(hit[1])]!.key;
        const field = hit[2] === 'findings' ? 'finding' : hit[2] === 'rating' ? 'rating' : hit[2];
        return [`${field}_${key}`, `${m}`];
      }),
    );
    return { fieldErrors, values };
  }
  const complete = values.intent === 'complete';
  const failed = await mutate(locale, values, async (api) => {
    const saved = unwrap(
      await api.PUT('/api/v1/companies/{companyId}/jobs/{jobId}/full-inspection', {
        params: { path: { companyId, jobId } },
        body: v.data,
      }),
    );
    if (complete) {
      unwrap(
        await api.POST('/api/v1/companies/{companyId}/jobs/{jobId}/full-inspection/complete', {
          params: { path: { companyId, jobId } },
          body: { version: saved.version },
        }),
      );
    }
  });
  if (failed) return failed;
  redirect(`${reportPath(locale, companyId, jobId)}${complete ? '' : '?saved=1'}`);
}

/** Forwards the chosen files to the API as multipart; the API checks and re-encodes them. */
export async function uploadInspectionPhotosAction(
  localeRaw: string,
  companyId: string,
  jobId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const t = createTranslator(locale);
  const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
  const values = formValues(form);
  const meta = validate(inspectionPhotoMetaSchema, { pointKey: values.pointKey, caption: values.caption });
  if (!meta.ok) return { fieldErrors: meta.fieldErrors, values };
  if (files.length === 0) return { fieldErrors: { files: t('photo.files') }, values };
  if (files.length > PHOTO_LIMITS.maxPerUpload || files.some((f) => f.size > PHOTO_LIMITS.maxBytes)) {
    return { fieldErrors: { files: t('photo.help') }, values };
  }
  const session = await sessionForAction();
  if (!session) return { error: t('error.sessionEnded'), values };
  const body = new FormData();
  body.set('pointKey', meta.data.pointKey);
  if (meta.data.caption) body.set('caption', meta.data.caption);
  for (const f of files) body.append('files', f, f.name);
  let res: Response;
  try {
    res = await fetch(
      `${webConfig().API_INTERNAL_URL}/api/v1/companies/${companyId}/jobs/${jobId}/full-inspection/photos`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${session.accessToken}` },
        body,
        cache: 'no-store',
      },
    );
  } catch {
    return { error: t('error.network'), values };
  }
  if (!res.ok) {
    if (res.status === 403) return { error: t('error.forbidden'), values };
    const problem = (await res.json().catch(() => null)) as { detail?: string; title?: string } | null;
    return { error: problem?.detail ?? problem?.title ?? t('error.title'), values };
  }
  redirect(`${reportPath(locale, companyId, jobId)}#pt-${meta.data.pointKey}`);
}

export async function removeInspectionPhotoAction(
  localeRaw: string,
  companyId: string,
  jobId: string,
  photoId: string,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const failed = await mutate(locale, {}, async (api) => {
    unwrap(
      await api.DELETE('/api/v1/companies/{companyId}/jobs/{jobId}/full-inspection/photos/{photoId}', {
        params: { path: { companyId, jobId, photoId } },
      }),
    );
  });
  if (failed) return failed;
  redirect(`${reportPath(locale, companyId, jobId)}#photos`);
}

/** Creates a share link and returns it once (the server keeps only its hash). */
export async function createShareLinkAction(
  localeRaw: string,
  companyId: string,
  jobId: string,
  _p: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const values = formValues(form);
  const v = validate(createShareLinkSchema, { expiresInDays: Number(values.expiresInDays || 30) });
  if (!v.ok) return { fieldErrors: v.fieldErrors, values };
  let token = '';
  const failed = await mutate(locale, values, async (api) => {
    token = unwrap(
      await api.POST('/api/v1/companies/{companyId}/jobs/{jobId}/full-inspection/shares', {
        params: { path: { companyId, jobId } },
        body: v.data,
      }),
    ).token;
  });
  if (failed) return failed;
  const origin = await publicOrigin();
  return { result: { link: `${origin}/${locale}/r/${token}` } };
}

export async function revokeShareLinkAction(
  localeRaw: string,
  companyId: string,
  jobId: string,
  shareId: string,
): Promise<FormState> {
  const locale = resolveLocale(localeRaw);
  const failed = await mutate(locale, {}, async (api) => {
    unwrap(
      await api.POST('/api/v1/companies/{companyId}/jobs/{jobId}/full-inspection/shares/{shareId}/revoke', {
        params: { path: { companyId, jobId, shareId } },
      }),
    );
  });
  if (failed) return failed;
  redirect(`${reportPath(locale, companyId, jobId)}#share`);
}
