'use client';

import { useEffect, useRef, useState } from 'react';
import { axisMonths, longMonth } from '@/lib/chart-months';

export interface TrendMonth {
  month: string;
  /** Bar and line geometry only. */
  revenue: number;
  expenses: number;
  netProfit: number;
  /** Tooltip rows: label and the exact figure, already formatted. */
  details: { key: SeriesKey | null; label: string; value: string }[];
}

type SeriesKey = 'revenue' | 'expenses' | 'netProfit';

const KEYS: SeriesKey[] = ['revenue', 'expenses', 'netProfit'];
const TOKENS: Record<SeriesKey, string> = {
  revenue: '--trend-revenue',
  expenses: '--trend-expenses',
  netProfit: '--trend-profit',
};

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Revenue and expenses as paired bars with net profit as a line, on one axis. The month still in
 * progress is faded so it is not read as a fall. The page offers the same figures as a table.
 */
export function MonthlyTrend({
  months,
  names,
  currency,
  partialMonth,
  partialNote,
  legendLabel,
  label,
  locale,
}: {
  months: TrendMonth[];
  names: Record<SeriesKey, string>;
  currency: string;
  /** `YYYY-MM` of the month that has not ended. */
  partialMonth: string;
  partialNote: string;
  legendLabel: string;
  label: string;
  locale: 'en' | 'ar';
}) {
  const el = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<SeriesKey[]>([]);
  const [theme, setTheme] = useState(0);
  const hasPartial = months.some((m) => m.month === partialMonth);

  // Colours are read from CSS when drawing, so draw again when the theme changes.
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme((n) => n + 1));
    observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let disposed = false;
    let dispose = () => {};
    (async () => {
      const echarts = await import('echarts/core');
      const [{ BarChart, LineChart }, { GridComponent, TooltipComponent }, { SVGRenderer }] =
        await Promise.all([
          import('echarts/charts'),
          import('echarts/components'),
          import('echarts/renderers'),
        ]);
      echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, SVGRenderer]);
      const node = el.current;
      if (disposed || !node) return;
      const css = getComputedStyle(node);
      const v = (name: string) => css.getPropertyValue(name).trim();
      const font = locale === 'ar' ? 'IBM Plex Sans Arabic' : 'Inter Variable';
      const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
      const chart = echarts.init(node, undefined, { renderer: 'svg' });

      const swatch = (key: SeriesKey | null) =>
        `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${key ? v(TOKENS[key]) : 'transparent'}"></span>`;
      const tooltip = (index: number) => {
        const m = months[index];
        if (!m) return '';
        const rows = m.details
          .map(
            (d) =>
              `<div style="display:flex;align-items:center;gap:8px;margin-top:4px">${swatch(d.key)}<span style="color:${v('--color-text-muted')}">${escapeHtml(d.label)}</span><bdi dir="ltr" style="margin-inline-start:auto;padding-inline-start:16px;font-weight:600;font-variant-numeric:tabular-nums">${escapeHtml(d.value)}</bdi></div>`,
          )
          .join('');
        const note =
          m.month === partialMonth
            ? `<div style="margin-top:6px;font-size:11px;color:${v('--color-text-muted')}">${escapeHtml(partialNote)}</div>`
            : '';
        return `<div dir="${locale === 'ar' ? 'rtl' : 'ltr'}" style="min-width:200px"><div style="font-weight:600">${escapeHtml(longMonth(m.month, locale))} · <bdi dir="ltr">${escapeHtml(currency)}</bdi></div>${rows}${note}</div>`;
      };

      const bar = (key: 'revenue' | 'expenses') => ({
        name: names[key],
        type: 'bar' as const,
        barMaxWidth: 20,
        barGap: '15%',
        itemStyle: { color: v(TOKENS[key]), borderRadius: [4, 4, 0, 0] },
        data: months.map((m) => ({
          value: m[key],
          itemStyle: { opacity: m.month === partialMonth ? 0.4 : 1 },
        })),
      });
      const line = {
        name: names.netProfit,
        type: 'line' as const,
        z: 3,
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 2, color: v(TOKENS.netProfit) },
        itemStyle: { color: v(TOKENS.netProfit), borderColor: v('--color-surface'), borderWidth: 2 },
        data: months.map((m) => ({
          value: m.netProfit,
          // Hollow marker: the figure is not final yet.
          ...(m.month === partialMonth
            ? { itemStyle: { color: v('--color-surface'), borderColor: v(TOKENS.netProfit) } }
            : {}),
        })),
      };

      chart.setOption({
        textStyle: { fontFamily: font, color: v('--color-text-muted') },
        grid: { left: 4, right: 8, top: 12, bottom: 4, containLabel: true },
        tooltip: {
          trigger: 'axis',
          confine: true,
          axisPointer: {
            type: 'shadow',
            z: 0,
            shadowStyle: { color: v('--color-surface-muted'), opacity: 0.6 },
          },
          backgroundColor: v('--color-surface'),
          borderColor: v('--color-border-strong'),
          padding: 12,
          textStyle: { color: v('--color-text'), fontFamily: font, fontSize: 12 },
          formatter: (params: unknown) =>
            tooltip((Array.isArray(params) ? params[0] : (params as { dataIndex: number })).dataIndex),
        },
        // Time runs left-to-right in both languages (docs/DECISIONS.md T-28).
        xAxis: {
          type: 'category',
          data: axisMonths(
            months.map((m) => m.month),
            locale,
          ),
          axisTick: { show: false },
          axisLine: { lineStyle: { color: v('--color-border-strong') } },
          axisLabel: { hideOverlap: true, margin: 10, color: v('--color-text-muted') },
        },
        yAxis: {
          type: 'value',
          minInterval: 1,
          splitNumber: 4,
          axisLabel: { formatter: (n: number) => compact.format(n), color: v('--color-text-muted') },
          splitLine: { lineStyle: { color: v('--color-border') } },
        },
        series: [
          ...(['revenue', 'expenses'] as const).filter((k) => !hidden.includes(k)).map(bar),
          ...(hidden.includes('netProfit') ? [] : [line]),
        ],
        animationDuration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400,
      });

      const resize = new ResizeObserver(() => chart.resize());
      resize.observe(node);
      dispose = () => {
        resize.disconnect();
        chart.dispose();
      };
    })().catch((err: unknown) => console.error('chart failed to load', err));
    return () => {
      disposed = true;
      dispose();
    };
  }, [months, names, currency, partialMonth, partialNote, locale, hidden, theme]);

  const toggle = (key: SeriesKey) =>
    setHidden((h) => (h.includes(key) ? h.filter((k) => k !== key) : [...h, key]));

  return (
    <div className="erp-trend">
      <div role="group" aria-label={legendLabel} className="mb-2 flex flex-wrap gap-2 print:hidden">
        {KEYS.map((key) => {
          const shown = !hidden.includes(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={shown}
              // One series always stays on the chart.
              disabled={shown && hidden.length === KEYS.length - 1}
              onClick={() => toggle(key)}
              className="inline-flex min-h-8 items-center gap-2 rounded-full border border-[var(--color-border)] px-3 text-[13px] font-medium hover:bg-[var(--color-surface-muted)] aria-[pressed=false]:text-[var(--color-text-muted)] aria-[pressed=false]:line-through"
            >
              <span
                aria-hidden
                className={key === 'netProfit' ? 'h-0.5 w-3.5 rounded-full' : 'size-2.5 rounded-[3px]'}
                style={{ background: `var(${TOKENS[key]})`, opacity: shown ? 1 : 0.35 }}
              />
              {names[key]}
            </button>
          );
        })}
      </div>
      {/* dir="ltr": SVG text would otherwise inherit RTL and flip every label anchor. */}
      <div ref={el} role="img" aria-label={label} dir="ltr" className="h-[320px] w-full" />
      {hasPartial ? <p className="mt-2 text-xs text-[var(--color-text-muted)]">{partialNote}</p> : null}
    </div>
  );
}
