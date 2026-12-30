export function defaultSegmentEnd(duration: number): string {
  if (!Number.isFinite(duration) || duration <= 0) return "";
  const full = String(duration);
  if (Number(full) <= duration) return full;
  const truncated = Math.floor(duration * 1000) / 1000;
  return Number.isFinite(truncated) && truncated > 0 && truncated <= duration ? String(truncated) : "";
}