import { createTranslator, type Locale, type MessageKey } from '@erp/localization';
import { BODY_PANELS } from '@erp/validation';

export interface PanelState {
  rating: string | null;
  reading: number | null;
}

/** Fill and outline per rating; the legend below repeats them in words (colour is never the only cue). */
const FILL: Record<string, string> = {
  very_good: 'var(--color-success-bg)',
  good: 'var(--color-warning-bg)',
  bad: 'var(--color-danger-bg)',
  not_available: 'var(--color-surface-muted)',
};
const STROKE: Record<string, string> = {
  very_good: 'var(--color-success-brand)',
  good: 'var(--color-warning-brand)',
  bad: 'var(--color-danger-brand)',
  not_available: 'var(--color-border-strong)',
};
const MARK: Record<string, string> = { very_good: '✓', good: '!', bad: '✕', not_available: '–' };

/**
 * Body panels seen from above, front at the top. The car's left is on the drawing's left (as
 * when standing behind it), in both languages, so the drawing is never mirrored.
 */
const SHAPES: Record<string, { d: string; label: [number, number] }> = {
  bumper_f: { d: 'M56 14 Q120 2 184 14 L190 40 L50 40 Z', label: [120, 29] },
  hood: { d: 'M52 44 L188 44 L184 146 L56 146 Z', label: [120, 98] },
  roof: { d: 'M62 214 L178 214 L178 330 L62 330 Z', label: [120, 274] },
  trunk: { d: 'M58 382 L182 382 L186 436 L54 436 Z', label: [120, 412] },
  bumper_r: { d: 'M50 440 L190 440 L184 466 Q120 478 56 466 Z', label: [120, 456] },
  fender_fl: { d: 'M14 70 Q18 44 48 44 L52 150 L12 150 Z', label: [31, 104] },
  door_fl: { d: 'M12 154 L56 154 L58 260 L12 260 Z', label: [34, 210] },
  door_rl: { d: 'M12 264 L58 264 L58 364 L12 364 Z', label: [34, 316] },
  fender_rl: { d: 'M12 368 L56 368 L52 440 Q18 440 14 414 Z', label: [32, 402] },
  fender_fr: { d: 'M226 70 Q222 44 192 44 L188 150 L228 150 Z', label: [209, 104] },
  door_fr: { d: 'M228 154 L184 154 L182 260 L228 260 Z', label: [206, 210] },
  door_rr: { d: 'M228 264 L182 264 L182 364 L228 364 Z', label: [206, 316] },
  fender_rr: { d: 'M228 368 L184 368 L188 440 Q222 440 226 414 Z', label: [208, 402] },
};
// Glass and the cabin outline (not rated here; the windshield and rear glass are their own points).
const GLASS = ['M60 150 L180 150 L176 210 L64 210 Z', 'M64 334 L176 334 L180 378 L60 378 Z'];

/**
 * The car body as a diagram: each panel coloured by its rating, with its paint reading. Panels link
 * to their row (`#pt-<key>`) so the diagram doubles as navigation, in the form and in the report.
 */
export function BodyMap({
  locale,
  panels,
  linkPrefix = '#pt-',
}: {
  locale: Locale;
  panels: Record<string, PanelState>;
  linkPrefix?: string | null;
}) {
  const t = createTranslator(locale);
  const ratingLabel = (r: string | null) => t(`vir.rating.${r ?? 'none'}` as MessageKey);
  return (
    <figure className="flex flex-col items-center gap-3">
      <svg
        viewBox="0 -18 240 516"
        role="group"
        aria-label={t('vir.bodyMap')}
        className="h-auto w-full max-w-[260px]"
        direction="ltr"
      >
        <text x="120" y="-5" textAnchor="middle" fontSize="9" fill="var(--color-text-muted)">
          ▲ {t('vir.front')}
        </text>
        <text x="120" y="492" textAnchor="middle" fontSize="9" fill="var(--color-text-muted)">
          {t('vir.rear')}
        </text>
        {GLASS.map((d) => (
          <path key={d} d={d} fill="var(--color-info-bg)" stroke="var(--color-border)" strokeWidth="1" />
        ))}
        {BODY_PANELS.map((p) => {
          const shape = SHAPES[p.key];
          if (!shape) return null;
          const state = panels[p.key] ?? { rating: null, reading: null };
          const name = locale === 'ar' ? p.ar : p.en;
          const title = `${name}: ${ratingLabel(state.rating)}${
            state.reading !== null ? ` · ${state.reading} µm` : ''
          }`;
          const body = (
            <>
              <title>{title}</title>
              <path
                d={shape.d}
                fill={state.rating ? FILL[state.rating] : 'var(--color-surface)'}
                stroke={state.rating ? STROKE[state.rating] : 'var(--color-border-strong)'}
                strokeWidth={state.rating === 'bad' ? 2.5 : 1.5}
                strokeDasharray={state.rating ? undefined : '4 3'}
              />
              <text
                x={shape.label[0]}
                y={shape.label[1]}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill={state.rating ? STROKE[state.rating] : 'var(--color-text-muted)'}
              >
                {state.rating ? MARK[state.rating] : '?'}
              </text>
              {state.reading !== null ? (
                <text
                  x={shape.label[0]}
                  y={shape.label[1] + 13}
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="var(--color-text)"
                >
                  {state.reading}
                </text>
              ) : null}
            </>
          );
          return linkPrefix ? (
            <a
              key={p.key}
              href={`${linkPrefix}${p.key}`}
              aria-label={title}
              data-panel={p.key}
              data-rating={state.rating ?? 'none'}
              className="cursor-pointer focus:outline-none [&:focus-visible>path]:stroke-[var(--color-primary)] [&:hover>path]:opacity-80"
            >
              {body}
            </a>
          ) : (
            <g
              key={p.key}
              data-panel={p.key}
              data-rating={state.rating ?? 'none'}
              aria-label={title}
              role="img"
            >
              {body}
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-[var(--color-text-muted)]">
        {(['very_good', 'good', 'bad', 'not_available'] as const).map((r) => (
          <span key={r} className="inline-flex items-center gap-1">
            <span
              aria-hidden
              className="inline-block h-3 w-3 rounded-sm border"
              style={{ background: FILL[r], borderColor: STROKE[r] }}
            />
            {MARK[r]} {ratingLabel(r)}
          </span>
        ))}
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden
            className="inline-block h-3 w-3 rounded-sm border border-dashed border-[var(--color-border-strong)]"
          />
          ? {ratingLabel(null)}
        </span>
      </figcaption>
    </figure>
  );
}
