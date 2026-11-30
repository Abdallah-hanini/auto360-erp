/**
 * A small trend line for a key-figure card. Decorative (aria-hidden): the dashboard shows the same
 * months as a data table. Numbers are used only for the drawing, never for displayed figures.
 */
export function Sparkline({ values, tone = 'primary' }: { values: number[]; tone?: 'primary' | 'danger' }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 32;
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 0);
  const span = max - min || 1;
  const pts = values.map(
    (v, i) => [(i / (values.length - 1)) * w, h - 2 - ((v - min) / span) * (h - 4)] as const,
  );
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${w},${h} L0,${h} Z`;
  const color = tone === 'danger' ? 'var(--color-danger-brand)' : 'var(--color-primary)';
  const last = pts[pts.length - 1]!;
  return (
    // Time runs left to right in both languages (docs/DECISIONS.md T-28): SVG x grows rightwards.
    <svg aria-hidden viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="shrink-0 overflow-visible">
      <path d={area} fill={color} opacity={0.08} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </svg>
  );
}
