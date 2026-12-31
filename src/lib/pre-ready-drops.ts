"use client";

// Files dropped while a tool is still loading (pre-hydration or while its
// dynamic chunk / upload handlers are not ready yet) are stashed here by the
// inline guard script in src/app/tools/layout.tsx. UploadZone drains the queue
// on mount, partitioned by each zone's accept rules, so no drop is lost to a
// browser navigation and no file is processed twice.
//
// Each batch is tagged with the route it was dropped on: window state survives
// client-side navigation, so batches from other routes are stale and discarded
// rather than claimed by an unrelated tool.
//
// The literal key must match the script — it cannot import this module.
export const PRE_READY_DROP_KEY = "__TQ_PRE_READY_DROPS__";

interface DropBatch {
  path: string;
  files: File[];
}

type DropQueue = DropBatch[];

/** Removes and returns up to `maxFiles` queued files accepted by `match`.
 *  Rejected files — and matched files beyond `maxFiles` — stay queued so a
 *  later-mounting zone with a matching accept can still claim them. Batches
 *  queued on a different route are discarded as stale. */
export function drainPreReadyDrops(
  match: (name: string, type: string) => boolean,
  maxFiles = Number.POSITIVE_INFINITY,
): File[] {
  const w = window as unknown as Record<string, unknown>;
  const q = w[PRE_READY_DROP_KEY] as DropQueue | undefined;
  if (!q?.length) return [];
  const path = window.location.pathname;
  const matched: File[] = [];
  const keep: File[] = [];
  for (const batch of q) {
    if (batch?.path !== path) continue; // dropped on another route — stale
    for (const f of batch.files) {
      if (matched.length < maxFiles && match(f.name, f.type)) matched.push(f);
      else keep.push(f);
    }
  }
  if (keep.length) w[PRE_READY_DROP_KEY] = [{ path, files: keep }];
  else delete w[PRE_READY_DROP_KEY];
  return matched;
}
