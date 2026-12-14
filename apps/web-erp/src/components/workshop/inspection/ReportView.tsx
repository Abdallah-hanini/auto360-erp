import type { InspectionReport, PublicInspectionReport } from '@erp/api-client';
import {
  createTranslator,
  formatDateTime,
  groupDigits,
  type Locale,
  type MessageKey,
} from '@erp/localization';
import { paintBand } from '@erp/validation';
import type { ReactNode } from 'react';
import { Badge, Ltr } from '../../ui';
import { BodyMap, type PanelState } from './BodyMap';

export type AnyReport = InspectionReport | PublicInspectionReport;
type Section = AnyReport['sections'][number];
type Point = Section['points'][number];
type Summary = AnyReport['summary'];

export const RATING_TONE = {
  very_good: 'success',
  good: 'warning',
  bad: 'danger',
  not_available: 'neutral',
} as const;

export const pick = (locale: Locale, x: { en: string; ar: string }) => (locale === 'ar' ? x.ar : x.en);

export function RatingBadge({ locale, rating }: { locale: Locale; rating: string | null | undefined }) {
  const t = createTranslator(locale);
  return (
    <Badge tone={rating ? (RATING_TONE[rating as keyof typeof RATING_TONE] ?? 'neutral') : 'neutral'}>
      {t(`vir.rating.${rating ?? 'none'}` as MessageKey)}
    </Badge>
  );
}

/** Share of very good / good / needs repair as one bar, with the numbers spelled out for everyone. */
export function RatingBar({ locale, summary }: { locale: Locale; summary: Summary }) {
  const t = createTranslator(locale);
  const parts = [
    { key: 'very_good', pct: summary.percentages.very_good, color: 'var(--color-success-brand)' },
    { key: 'good', pct: summary.percentages.good, color: 'var(--color-warning-brand)' },
    { key: 'bad', pct: summary.percentages.bad, color: 'var(--color-danger-brand)' },
  ];
  return (
    <div className="flex flex-col gap-1.5">
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)] print:border print:border-[var(--color-border)]"
        aria-hidden
      >
        {parts.map((p) =>
          p.pct > 0 ? <span key={p.key} style={{ width: `${p.pct}%`, background: p.color }} /> : null,
        )}
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--color-text-muted)]">
        {parts.map((p) => (
          <span key={p.key}>
            {t(`vir.rating.${p.key}` as MessageKey)}{' '}
            <Ltr>
              {summary.counts[p.key as 'very_good']} · {p.pct}%
            </Ltr>
          </span>
        ))}
        {summary.counts.not_available ? (
          <span>
            {t('vir.rating.not_available')} <Ltr>{summary.counts.not_available}</Ltr>
          </span>
        ) : null}
      </p>
    </div>
  );
}

function ScoreDial({
  locale,
  summary,
  size = 'lg',
}: {
  locale: Locale;
  summary: Summary;
  size?: 'lg' | 'sm';
}) {
  const t = createTranslator(locale);
  const score = summary.score ?? null;
  const tone =
    score === null
      ? 'var(--color-border-strong)'
      : score >= 80
        ? 'var(--color-success-brand)'
        : score >= 60
          ? 'var(--color-warning-brand)'
          : 'var(--color-danger-brand)';
  const r = 42;
  const c = 2 * Math.PI * r;
  const dim = size === 'lg' ? 'h-28 w-28' : 'h-16 w-16';
  return (
    <div
      className={`relative ${dim} shrink-0`}
      role="img"
      aria-label={`${t('vir.score')} ${score ?? '—'} · ${t('vir.grade')} ${summary.grade ?? '—'}`}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-surface-muted)" strokeWidth="9" />
        {score !== null ? (
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={tone}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${(score / 100) * c} ${c}`}
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
        <span
          dir="ltr"
          className={`${size === 'lg' ? 'text-3xl' : 'text-lg'} leading-none font-bold`}
          style={{ color: tone }}
        >
          {summary.grade ?? '—'}
        </span>
        <span className="mt-1 text-xs text-[var(--color-text-muted)] tabular">{score ?? '—'}</span>
      </div>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-[var(--color-text-muted)]">{label}</dt>
      <dd className="truncate text-sm font-medium">{children}</dd>
    </div>
  );
}

const box =
  'mb-4 break-inside-avoid rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6 print:shadow-none';

/** Point row: rating, ticked findings, note, reading and photos. */
function PointRow({
  locale,
  point,
  photoHref,
}: {
  locale: Locale;
  point: Point;
  photoHref: (id: string, thumb: boolean) => string;
}) {
  const t = createTranslator(locale);
  return (
    <li
      id={`pt-${point.key}`}
      data-point={point.key}
      className="grid scroll-mt-36 grid-cols-1 gap-2 py-3 sm:grid-cols-[minmax(12rem,1fr)_auto] sm:items-start"
    >
      <div className="min-w-0">
        <p className="text-sm font-medium">{pick(locale, point)}</p>
        {point.findings.length ? (
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {point.findings.map((f) => (
              <li
                key={f.key}
                className="rounded-full bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs ring-1 ring-[var(--color-border)] ring-inset"
              >
                {pick(locale, f)}
              </li>
            ))}
          </ul>
        ) : null}
        {point.note ? <p className="mt-1 text-sm text-[var(--color-text-muted)]">{point.note}</p> : null}
        {point.reading != null && point.kind === 'panel' ? (
          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
            {t('vir.paint')}: <Ltr>{point.reading}</Ltr> ·{' '}
            {t(`vir.band.${paintBand(point.reading)}` as MessageKey)}
          </p>
        ) : null}
        {point.photos.length ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {point.photos.map((ph) => (
              <li key={ph.id}>
                <a href={photoHref(ph.id, false)} target="_blank" rel="noopener" className="block">
                  {/* Small JPEG thumbnails from our own route. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoHref(ph.id, true)}
                    alt={`${pick(locale, point)}${ph.caption ? `: ${ph.caption}` : ''}`}
                    loading="lazy"
                    className="h-20 w-28 rounded object-cover ring-1 ring-[var(--color-border)]"
                  />
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="flex items-center gap-2 sm:justify-end">
        {point.kind === 'percent' && point.reading != null ? (
          <span className="text-sm font-semibold tabular">
            <Ltr>{point.reading}%</Ltr>
          </span>
        ) : null}
        <RatingBadge locale={locale} rating={point.rating} />
      </div>
    </li>
  );
}

/**
 * The inspection report as people read it (staff page, printout and the customer's link): facts,
 * overall result, section scores, notes, all findings, body diagram, then every section in detail.
 * Everything comes from the API; this only lays it out.
 */
export function ReportView({
  report,
  locale,
  timeZone,
  photoHref,
  customerName,
  header,
}: {
  report: AnyReport;
  locale: Locale;
  timeZone?: string;
  photoHref: (id: string, thumb: boolean) => string;
  customerName?: string;
  header?: ReactNode;
}) {
  const t = createTranslator(locale);
  const when = (iso: string | null | undefined) => (iso ? formatDateTime(locale, iso, timeZone) : '—');
  const company = locale === 'ar' && report.companyNameAr ? report.companyNameAr : report.companyName;
  const branch = locale === 'ar' && report.branchNameAr ? report.branchNameAr : report.branchName;
  const v = report.vehicle;
  const panels: Record<string, PanelState> = Object.fromEntries(
    report.sections
      .flatMap((s) => s.points)
      .filter((p) => p.kind === 'panel')
      .map((p) => [p.key, { rating: p.rating ?? null, reading: p.reading ?? null }]),
  );
  const flagged = report.sections
    .map((s) => ({
      section: s,
      points: s.points.filter(
        (p) => p.rating === 'bad' || p.rating === 'good' || p.findings.length || p.note,
      ),
    }))
    .filter((x) => x.points.length);
  const notes = (['important', 'wear', 'other'] as const).filter((k) => report.notes[k]);

  return (
    <article className="text-[var(--color-text)]" data-report={report.status}>
      {header}
      <section className={box} aria-labelledby="vir-head">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium tracking-wide text-[var(--color-text-muted)] uppercase">
              {company}
            </p>
            <h1 id="vir-head" className="mt-1 text-xl font-semibold">
              {t('vir.title')}
            </h1>
            <p className="mt-1 text-lg font-medium">
              {v.make} {v.model}
              {v.year ? ` · ${v.year}` : ''}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--color-text-muted)]">
              <Badge tone={report.status === 'completed' ? 'success' : 'info'}>
                {t(`vir.status.${report.status}` as MessageKey)}
              </Badge>
              <span>
                {t('vir.job')} <Ltr>{report.jobNumber}</Ltr>
              </span>
            </p>
          </div>
          <ScoreDial locale={locale} summary={report.summary} />
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-[var(--color-border)] pt-4 sm:grid-cols-4">
          <Fact label={t('vir.plate')}>
            <Ltr>{v.plate}</Ltr>
          </Fact>
          <Fact label={t('vir.vin')}>
            <Ltr>{v.vin ?? '—'}</Ltr>
          </Fact>
          <Fact label={t('vir.color')}>{v.color ?? '—'}</Fact>
          <Fact label={t('vir.odometer')}>
            <Ltr>
              {report.odometer !== null && report.odometer !== undefined
                ? groupDigits(String(report.odometer))
                : '—'}
            </Ltr>
          </Fact>
          <Fact label={t('vir.inspector')}>{report.inspectorName}</Fact>
          <Fact label={t('vir.date')}>{when(report.completedAt ?? report.createdAt)}</Fact>
          <Fact label={t('vir.branch')}>{branch}</Fact>
          {customerName ? <Fact label={t('vir.customer')}>{customerName}</Fact> : null}
        </dl>
      </section>

      <section className={box} aria-labelledby="vir-overall">
        <h2 id="vir-overall" className="mb-3 text-[15px] font-semibold">
          {t('vir.overall')}
        </h2>
        <RatingBar locale={locale} summary={report.summary} />
        <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {report.sections.map((s) => (
            <li key={s.key}>
              <a
                href={`#sec-${s.key}`}
                className="flex h-full items-center gap-3 rounded-[var(--radius-control)] border border-[var(--color-border)] p-3 hover:bg-[var(--color-surface-muted)]"
              >
                <ScoreDial locale={locale} summary={s.summary} size="sm" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{pick(locale, s)}</span>
                  <span className="block text-xs text-[var(--color-text-muted)]">
                    {t('vir.rating.bad')}: <Ltr>{s.summary.counts.bad}</Ltr>
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {notes.length ? (
        <section className={box} aria-label={t('vir.notes.important')}>
          <dl className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {notes.map((k) => (
              <div key={k}>
                <dt className="text-sm font-semibold">{t(`vir.notes.${k}` as MessageKey)}</dt>
                <dd className="mt-1 text-sm whitespace-pre-line">{report.notes[k]}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-x-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className={box} aria-labelledby="vir-all">
          <h2 id="vir-all" className="mb-3 text-[15px] font-semibold">
            {t('vir.allFindings')}
          </h2>
          {flagged.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">{t('vir.noFindings')}</p>
          ) : (
            <div className="flex flex-col gap-4">
              {flagged.map(({ section, points }) => (
                <div key={section.key}>
                  <h3 className="mb-1 text-sm font-semibold">{pick(locale, section)}</h3>
                  <ul className="flex flex-col gap-1 text-sm">
                    {points.map((p) => (
                      <li key={p.key} className="flex flex-wrap items-baseline gap-2">
                        <RatingBadge locale={locale} rating={p.rating} />
                        <span className="font-medium">{pick(locale, p)}</span>
                        {p.findings.length ? (
                          <span className="text-[var(--color-text-muted)]">
                            {p.findings.map((f) => pick(locale, f)).join(' · ')}
                          </span>
                        ) : null}
                        {p.note ? <span className="text-[var(--color-text-muted)]">— {p.note}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className={box} aria-labelledby="vir-map">
          <h2 id="vir-map" className="mb-1 text-[15px] font-semibold">
            {t('vir.bodyMap')}
          </h2>
          <p className="mb-3 text-xs text-[var(--color-text-muted)] print:hidden">{t('vir.bodyMapHelp')}</p>
          <BodyMap locale={locale} panels={panels} />
          <p className="mt-3 text-xs text-[var(--color-text-muted)]">{t('vir.paintHelp')}</p>
        </section>
      </div>

      {report.sections.map((s) => (
        <section
          key={s.key}
          id={`sec-${s.key}`}
          className={`${box} scroll-mt-36`}
          aria-labelledby={`sec-${s.key}-h`}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h2 id={`sec-${s.key}-h`} className="text-[15px] font-semibold">
              {pick(locale, s)}
            </h2>
            <span className="flex items-center gap-2 text-sm">
              {t('vir.score')} <strong className="tabular">{s.summary.score ?? '—'}</strong>
              <Badge tone="info">
                <Ltr>{s.summary.grade ?? '—'}</Ltr>
              </Badge>
            </span>
          </div>
          <RatingBar locale={locale} summary={s.summary} />
          {s.note ? (
            <p className="mt-3 rounded-[var(--radius-control)] bg-[var(--color-surface-muted)] p-3 text-sm">
              <span className="font-semibold">{t('vir.sectionNote')}: </span>
              {s.note}
            </p>
          ) : null}
          <ul className="mt-2 divide-y divide-[var(--color-border)]">
            {s.points.map((p) => (
              <PointRow key={p.key} locale={locale} point={p} photoHref={photoHref} />
            ))}
          </ul>
        </section>
      ))}

      <p className="mt-2 text-xs text-[var(--color-text-muted)]">{t('vir.disclaimer')}</p>
    </article>
  );
}
