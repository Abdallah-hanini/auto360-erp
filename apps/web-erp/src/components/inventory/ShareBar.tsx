/** A part of a whole as a bar; the number beside it says the same, so the bar is decorative. */
export function ShareBar({ percent }: { percent: string }) {
  const width = Math.min(100, Math.max(0, Number(percent) || 0));
  return (
    <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
      <span className="block h-full rounded-full bg-[var(--color-primary)]" style={{ width: `${width}%` }} />
    </span>
  );
}
