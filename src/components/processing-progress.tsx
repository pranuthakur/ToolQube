"use client";

interface Props {
  pct: number | null; // null = hidden
  msg?: string;
}

export function ProcessingProgress({ pct, msg }: Props) {
  if (pct === null) return null;
  return (
    <div className="space-y-2">
      <div className="progress-track" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex justify-between font-mono text-xs text-[var(--muted)]">
        <span>{msg ?? "Working…"}</span>
        <span className="font-semibold text-[var(--primary)]">{Math.round(pct)}%</span>
      </div>
    </div>
  );
}
