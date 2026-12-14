import type { InspectionReport } from '@erp/api-client';
import { createTranslator, type Locale } from '@erp/localization';
import Link from 'next/link';
import { Badge, buttonPrimary, buttonSecondary, Card, Ltr } from '../../ui';
import { RatingBar } from './ReportView';

/** On the job card: the full inspection report's state and score, with the way in. */
export function FullInspectionCard({
  locale,
  href,
  report,
  canStart,
}: {
  locale: Locale;
  href: string;
  report: InspectionReport | null;
  canStart: boolean;
}) {
  const t = createTranslator(locale);
  if (!report) {
    return (
      <Card title={t('vir.title')} id="full-inspection" description={t('vir.cardHelp')}>
        {canStart ? (
          <Link href={href} className={buttonSecondary}>
            {t('vir.start')}
          </Link>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">{t('vir.none')}</p>
        )}
      </Card>
    );
  }
  const rated = report.sections.reduce((n, s) => n + s.points.filter((p) => p.rating).length, 0);
  const total = report.sections.reduce((n, s) => n + s.points.length, 0);
  return (
    <Card title={t('vir.title')} id="full-inspection">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={report.status === 'completed' ? 'success' : 'info'}>
            {t(report.status === 'completed' ? 'vir.status.completed' : 'vir.status.draft')}
          </Badge>
          {report.status === 'completed' ? (
            <span>
              {t('vir.score')} <strong className="tabular">{report.summary.score ?? '—'}</strong> ·{' '}
              {t('vir.grade')} <strong dir="ltr">{report.summary.grade ?? '—'}</strong>
            </span>
          ) : (
            <span className="text-[var(--color-text-muted)]">
              {t('vir.progress')} <Ltr>{rated}</Ltr> {t('vir.of')} <Ltr>{total}</Ltr>
            </span>
          )}
        </span>
        <Link href={href} className={report.canEdit ? buttonPrimary : buttonSecondary}>
          {report.canEdit ? t('vir.continue') : t('vir.open')}
        </Link>
      </div>
      {rated ? (
        <div className="mt-4">
          <RatingBar locale={locale} summary={report.summary} />
        </div>
      ) : null}
    </Card>
  );
}
